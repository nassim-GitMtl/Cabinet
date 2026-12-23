"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { parseDateOnly } from "@/lib/dates";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import {
  correctResult,
  DiagnosticsError,
  markResultInError,
  recordOrderEvent,
  recordResult,
  recordResultEvent,
  type ResultValueInput,
} from "./server";

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof DiagnosticsError) return { error: `diagnostics.errors.${error.code}`, values };
  throw error;
}

const text = (value: string | undefined) => (value?.trim() ? value : null);
/** Empty → null; a typed but invalid date → undefined (reported on the field). */
const optionalDate = (value: string | undefined) => (value?.trim() ? parseDateOnly(value) ?? undefined : null);

const refresh = (patientId: string) => {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath("/results");
};

async function run(patientId: string, values: Record<string, string>, call: () => Promise<unknown>): Promise<ActionState> {
  try {
    await call();
  } catch (error) {
    return fail(error, values);
  }
  refresh(patientId);
  return { ok: true };
}

export async function recordOrderEventAction(patientId: string, prescriptionId: string, kind: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const occurredOn = optionalDate(values.occurredOn);
  if (occurredOn === undefined) return { fieldErrors: { occurredOn: "invalidDate" }, values };
  return run(patientId, values, () => recordOrderEvent(ctx, prescriptionId, { kind, occurredOn, note: text(values.note) }));
}

function parseRows(raw: string | undefined): ResultValueInput[] {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? (parsed as ResultValueInput[]) : [];
  } catch {
    return [];
  }
}

export async function saveResultAction(patientId: string, resultId: string | null, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const reportedOn = optionalDate(values.reportedOn);
  if (reportedOn === undefined) return { fieldErrors: { reportedOn: "invalidDate" }, values };
  const collectedOn = optionalDate(values.collectedOn);
  if (collectedOn === undefined) return { fieldErrors: { collectedOn: "invalidDate" }, values };
  const input = {
    kind: values.kind ?? "",
    prescriptionId: text(values.prescriptionId),
    performerId: values.performerId === "__typed" ? null : text(values.performerId),
    performerName: values.performerId === "__typed" ? text(values.performerName) : null,
    title: values.title ?? "",
    collectedOn,
    reportedOn,
    conclusion: text(values.conclusion),
    fileId: text(values.fileId),
    values: parseRows(values.rows),
  };
  return run(patientId, values, () => (resultId ? correctResult(ctx, resultId, input) : recordResult(ctx, patientId, input)));
}

export async function markResultInErrorAction(patientId: string, resultId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  return run(patientId, values, () => markResultInError(ctx, resultId, values.reason ?? ""));
}

export async function resultEventAction(patientId: string, resultId: string, kind: "reviewed" | "patient_informed", _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  return run(patientId, values, () => recordResultEvent(ctx, resultId, kind, text(values.note)));
}
