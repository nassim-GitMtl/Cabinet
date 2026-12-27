"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrorsOf, formValues, type ActionState } from "@/lib/action-state";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import { endoCanalSchema, endoDetailsSchema, endoSessionSchema, endoTreatmentSchema } from "../schemas/endo";
import {
  abandonEndoTreatment, completeEndoTreatment, createEndoTreatment, EndoError, markEndoSessionInError,
  markEndoTreatmentInError, recordEndoSession, removeEndoCanal, saveEndoCanal, updateEndoDetails,
} from "../server/endo";

const treatmentPath = (patientId: string, treatmentId: string) => `/s/dentistry/patients/${patientId}/endodontic/${treatmentId}`;

const DATE_FIELD: Partial<Record<EndoError["code"], string>> = { futureDate: "date", sessionBeforeStart: "date" };

function fail(error: unknown, values?: Record<string, string>, dateField?: string): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof EndoError) {
    if (dateField && DATE_FIELD[error.code]) {
      const message = error.code === "futureDate" ? "futureDate" : "specialtyModules.dentistry.endo.errors.sessionBeforeStart";
      return { error: "fixErrors", fieldErrors: { [dateField]: message }, values };
    }
    return { error: `specialtyModules.dentistry.endo.errors.${error.code}`, values };
  }
  throw error;
}

function refresh(patientId: string, treatmentId: string) {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(treatmentPath(patientId, treatmentId));
}

export async function createEndoTreatmentAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = endoTreatmentSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  let treatmentId: string;
  try {
    treatmentId = await createEndoTreatment(ctx, patientId, parsed.data);
  } catch (error) { return fail(error, values, "startedOn"); }
  revalidatePath(`/patients/${patientId}`);
  redirect(treatmentPath(patientId, treatmentId));
}

export async function updateEndoDetailsAction(treatmentId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = endoDetailsSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await updateEndoDetails(ctx, treatmentId, parsed.data), treatmentId);
    return { ok: true };
  } catch (error) { return fail(error, values, "startedOn"); }
}

export async function saveEndoCanalAction(treatmentId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = endoCanalSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await saveEndoCanal(ctx, treatmentId, parsed.data), treatmentId);
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function removeEndoCanalAction(treatmentId: string, name: string): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    refresh(await removeEndoCanal(ctx, treatmentId, name), treatmentId);
    return { ok: true };
  } catch (error) { return fail(error); }
}

export async function recordEndoSessionAction(treatmentId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  // Checkbox groups send one entry per ticked box; the echo keeps them comma-joined for the form.
  const steps = formData.getAll("steps").map(String);
  const irrigants = formData.getAll("irrigants").map(String);
  const echo = { ...values, steps: steps.join(","), irrigants: irrigants.join(",") };
  const parsed = endoSessionSchema.safeParse({ ...values, steps, irrigants });
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values: echo };
  try {
    refresh(await recordEndoSession(ctx, treatmentId, parsed.data), treatmentId);
    return { ok: true };
  } catch (error) { return fail(error, echo, "performedOn"); }
}

export async function markEndoSessionInErrorAction(sessionId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  if (!values.reason?.trim()) return { error: "fixErrors", fieldErrors: { reason: "required" }, values };
  try {
    const { patientId, treatmentId } = await markEndoSessionInError(ctx, sessionId, values.reason);
    refresh(patientId, treatmentId);
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function completeEndoTreatmentAction(treatmentId: string, attested: boolean): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    refresh(await completeEndoTreatment(ctx, treatmentId, attested), treatmentId);
    return { ok: true };
  } catch (error) { return fail(error); }
}

export async function abandonEndoTreatmentAction(treatmentId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  if (!values.reason?.trim()) return { error: "fixErrors", fieldErrors: { reason: "required" }, values };
  try {
    refresh(await abandonEndoTreatment(ctx, treatmentId, values.reason), treatmentId);
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function markEndoInErrorAction(treatmentId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  if (!values.reason?.trim()) return { error: "fixErrors", fieldErrors: { reason: "required" }, values };
  try {
    refresh(await markEndoTreatmentInError(ctx, treatmentId, values.reason), treatmentId);
    return { ok: true };
  } catch (error) { return fail(error, values); }
}
