"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { parseDateOnly, zonedToUtc } from "@/lib/dates";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import {
  changeChronicCare,
  changeProblemStatus,
  CHRONIC_PROGRAMS,
  ClinicalCoreError,
  recordProblem,
  recordVital,
  startChronicCare,
  VITAL_KINDS,
} from "./server";

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof ClinicalCoreError) return { error: `clinicalCore.errors.${error.code}`, values };
  throw error;
}

const numberValue = (value: string | undefined) => value?.trim() ? Number(value.replace(",", ".")) : Number.NaN;
const nullableDate = (value: string | undefined) => value?.trim() ? parseDateOnly(value) : null;

export async function recordVitalAction(patientId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const kind = VITAL_KINDS.find((item) => item === values.kind);
  const date = parseDateOnly(values.observedDate ?? "");
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(values.observedTime ?? "") ? values.observedTime : null;
  if (!kind || !date || !time) return { error: "fixErrors", values };
  try {
    await recordVital(ctx, patientId, {
      kind,
      value: numberValue(values.value),
      secondaryValue: values.secondaryValue?.trim() ? numberValue(values.secondaryValue) : null,
      unit: values.unit ?? "",
      method: values.method ?? null,
      observedAt: zonedToUtc(date, time, ctx.organization.timezone),
      providerId: values.providerId ?? "",
      appointmentId: values.appointmentId || null,
    });
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
  return { ok: true };
}

export async function recordProblemAction(patientId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const role = values.diagnosisRole === "primary" || values.diagnosisRole === "secondary" ? values.diagnosisRole : "problem";
  const onsetDate = nullableDate(values.onsetDate);
  if (values.onsetDate?.trim() && !onsetDate) return { fieldErrors: { onsetDate: "invalidDate" }, values };
  try {
    await recordProblem(ctx, patientId, {
      label: values.label ?? "",
      diagnosisRole: role,
      onsetDate,
      note: values.note ?? null,
      providerId: values.providerId ?? "",
      appointmentId: values.appointmentId || null,
    });
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
  return { ok: true };
}

export async function changeProblemStatusAction(problemId: string, patientId: string, status: "active" | "resolved", providerId: string) {
  const ctx = await requireClinicContext();
  try {
    await changeProblemStatus(ctx, problemId, status, providerId);
  } catch (error) {
    // A double click or a colleague acting first leaves the problem already in that state: the refresh shows it.
    if (!(error instanceof ClinicalCoreError && error.code === "problemState")) throw error;
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
}

export async function startChronicCareAction(patientId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const program = CHRONIC_PROGRAMS.find((item) => item === values.program);
  const nextReviewDate = nullableDate(values.nextReviewDate);
  if (!program) return { error: "clinicalCore.errors.program", values };
  if (values.nextReviewDate?.trim() && !nextReviewDate) return { fieldErrors: { nextReviewDate: "invalidDate" }, values };
  try {
    await startChronicCare(ctx, patientId, {
      program,
      customLabel: values.customLabel ?? null,
      nextReviewDate,
      goals: values.goals ?? null,
      plan: values.plan ?? null,
      providerId: values.providerId ?? "",
    });
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
  return { ok: true };
}

export async function changeChronicCareAction(carePlanId: string, patientId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const status = values.status === "paused" || values.status === "completed" ? values.status : "active";
  const nextReviewDate = nullableDate(values.nextReviewDate);
  if (values.nextReviewDate?.trim() && !nextReviewDate) return { fieldErrors: { nextReviewDate: "invalidDate" }, values };
  try {
    await changeChronicCare(ctx, carePlanId, {
      status,
      nextReviewDate,
      goals: values.goals ?? null,
      plan: values.plan ?? null,
      providerId: values.providerId ?? "",
    });
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
  return { ok: true };
}
