"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrorsOf, formValues, type ActionState } from "@/lib/action-state";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import { perioChartSchema, perioToothSchema } from "../schemas/perio";
import {
  createPerioChart, discardPerioDraft, markPerioChartInError, PerioError, savePerioTooth, signPerioChart, updatePerioDraft,
} from "../server/perio";

const chartPath = (patientId: string, chartId: string) => `/s/dentistry/patients/${patientId}/periodontal/${chartId}`;

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof PerioError) {
    if (error.code === "futureDate") return { error: "fixErrors", fieldErrors: { examinedOn: "futureDate" }, values };
    return { error: `specialtyModules.dentistry.perio.errors.${error.code}`, values };
  }
  throw error;
}

function refresh(patientId: string, chartId: string) {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(chartPath(patientId, chartId));
}

export async function createPerioChartAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = perioChartSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  let chartId: string;
  try {
    chartId = await createPerioChart(ctx, patientId, parsed.data);
  } catch (error) { return fail(error, values); }
  revalidatePath(`/patients/${patientId}`);
  redirect(chartPath(patientId, chartId));
}

export async function updatePerioDraftAction(chartId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = perioChartSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await updatePerioDraft(ctx, chartId, parsed.data), chartId);
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

/** Autosave of one tooth: the chart sends the tooth as typed, the schema decides what is valid. */
export async function savePerioToothAction(chartId: string, tooth: unknown): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const parsed = perioToothSchema.safeParse(tooth);
  if (!parsed.success) return { error: "specialtyModules.dentistry.perio.errors.invalidValue" };
  try {
    refresh(await savePerioTooth(ctx, chartId, parsed.data), chartId);
    return { ok: true };
  } catch (error) { return fail(error); }
}

export async function signPerioChartAction(chartId: string, attested: boolean): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    refresh(await signPerioChart(ctx, chartId, attested), chartId);
    return { ok: true };
  } catch (error) { return fail(error); }
}

export async function discardPerioDraftAction(chartId: string): Promise<ActionState> {
  const ctx = await requireClinicContext();
  let patientId: string;
  try {
    patientId = await discardPerioDraft(ctx, chartId);
  } catch (error) { return fail(error); }
  revalidatePath(`/patients/${patientId}`);
  redirect(`/patients/${patientId}?tab=clinical`);
}

export async function markPerioInErrorAction(chartId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  if (!values.reason?.trim()) return { error: "fixErrors", fieldErrors: { reason: "required" }, values };
  try {
    refresh(await markPerioChartInError(ctx, chartId, values.reason), chartId);
    return { ok: true };
  } catch (error) { return fail(error, values); }
}
