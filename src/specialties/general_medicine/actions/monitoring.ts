"use server";

import { revalidatePath } from "next/cache";
import { fieldErrorsOf, formValues, type ActionState } from "@/lib/action-state";
import { todayInZone } from "@/lib/dates";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import { monitoringCheckSchema, monitoringErrorSchema, monitoringIntervalSchema, monitoringRecordSchema } from "../schemas/monitoring";
import {
  addMonitoringCheck, changeMonitoringInterval, markMonitoringRecordInError, MonitoringError, recordMonitoringCheck,
  stopMonitoringCheck,
} from "../server/monitoring";

const E = "specialtyModules.general_medicine.monitoring.errors";
/** Errors that belong to the date the clinician typed, shown under that field. */
const DATE_ERRORS: Partial<Record<MonitoringError["code"], string>> = { futureDate: "futureDate", dateOutOfRange: `${E}.dateOutOfRange` };

function fail(error: unknown, values?: Record<string, string>, dateField?: string): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof MonitoringError) {
    const dateError = DATE_ERRORS[error.code];
    if (dateField && dateError) return { error: "fixErrors", fieldErrors: { [dateField]: dateError }, values };
    if (error.code === "sameInterval") return { error: "fixErrors", fieldErrors: { intervalMonths: `${E}.sameInterval` }, values };
    return { error: `${E}.${error.code}`, values };
  }
  throw error;
}

function refresh(patientId: string) {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
  revalidatePath("/s/general_medicine/monitoring");
}

export async function addMonitoringCheckAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringCheckSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await addMonitoringCheck(ctx, patientId, parsed.data, todayInZone(ctx.organization.timezone));
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values, "startedOn"); }
}

export async function changeMonitoringIntervalAction(checkId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringIntervalSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await changeMonitoringInterval(ctx, checkId, parsed.data.intervalMonths));
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function stopMonitoringCheckAction(checkId: string): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    refresh(await stopMonitoringCheck(ctx, checkId));
    return { ok: true };
  } catch (error) { return fail(error); }
}

export async function recordMonitoringCheckAction(checkId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringRecordSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await recordMonitoringCheck(ctx, checkId, parsed.data, todayInZone(ctx.organization.timezone)));
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values, "doneOn"); }
}

export async function markMonitoringRecordInErrorAction(recordId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringErrorSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await markMonitoringRecordInError(ctx, recordId, parsed.data.reason));
    return { ok: true };
  } catch (error) { return fail(error, values); }
}
