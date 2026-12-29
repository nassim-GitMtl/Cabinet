"use server";

import { revalidatePath } from "next/cache";
import { fieldErrorsOf, formValues, type ActionState } from "@/lib/action-state";
import { todayInZone } from "@/lib/dates";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import {
  educationSessionSchema, exacerbationSchema, homeBpSeriesSchema, inrEntrySchema, medicationReviewSchema, ramadanPlanSchema,
  screeningRecordSchema, targetSchema,
} from "../schemas/follow-up";
import { monitoringErrorSchema } from "../schemas/monitoring";
import { soreThroatScoreSchema } from "../schemas/scores";
import {
  addExacerbation, addHomeBpSeries, addInrEntry, endTarget, FollowUpError, markExacerbationInError, markHomeBpSeriesInError,
  markInrEntryInError, setTarget,
} from "../server/follow-up";
import { addSoreThroatScore, markSoreThroatScoreInError } from "../server/scores";
import { addEducationSession, addRamadanPlan, markEducationSessionInError, markRamadanPlanInError } from "../server/diabetes";
import {
  addMedicationReview, addScreeningRecord, markMedicationReviewInError, markScreeningRecordInError,
} from "../server/prevention";

const E = "specialtyModules.general_medicine.followUp.errors";

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof FollowUpError) {
    const message = error.code === "futureDate" ? "futureDate" : `${E}.${error.code}`;
    if (error.field) return { error: "fixErrors", fieldErrors: { [error.field]: message }, values };
    return { error: message, values };
  }
  throw error;
}

function refresh(patientId: string) {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
  revalidatePath("/s/general_medicine/monitoring");
}

export async function setTargetAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = targetSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await setTarget(ctx, patientId, parsed.data);
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function endTargetAction(targetId: string): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    refresh(await endTarget(ctx, targetId));
    return { ok: true };
  } catch (error) { return fail(error); }
}

export async function addHomeBpSeriesAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = homeBpSeriesSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await addHomeBpSeries(ctx, patientId, parsed.data, todayInZone(ctx.organization.timezone));
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function markHomeBpSeriesInErrorAction(seriesId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringErrorSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await markHomeBpSeriesInError(ctx, seriesId, parsed.data.reason));
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function addInrEntryAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = inrEntrySchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await addInrEntry(ctx, patientId, parsed.data, todayInZone(ctx.organization.timezone));
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function markInrEntryInErrorAction(entryId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringErrorSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await markInrEntryInError(ctx, entryId, parsed.data.reason));
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function addExacerbationAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = exacerbationSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await addExacerbation(ctx, patientId, parsed.data, todayInZone(ctx.organization.timezone));
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function markExacerbationInErrorAction(entryId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringErrorSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await markExacerbationInError(ctx, entryId, parsed.data.reason));
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function addSoreThroatScoreAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = soreThroatScoreSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await addSoreThroatScore(ctx, patientId, parsed.data, todayInZone(ctx.organization.timezone));
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function markSoreThroatScoreInErrorAction(scoreId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringErrorSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await markSoreThroatScoreInError(ctx, scoreId, parsed.data.reason));
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function addEducationSessionAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = educationSessionSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await addEducationSession(ctx, patientId, parsed.data, todayInZone(ctx.organization.timezone));
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function markEducationSessionInErrorAction(id: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringErrorSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await markEducationSessionInError(ctx, id, parsed.data.reason));
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function addRamadanPlanAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = ramadanPlanSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await addRamadanPlan(ctx, patientId, parsed.data, todayInZone(ctx.organization.timezone));
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function markRamadanPlanInErrorAction(id: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringErrorSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await markRamadanPlanInError(ctx, id, parsed.data.reason));
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function addScreeningRecordAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = screeningRecordSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await addScreeningRecord(ctx, patientId, parsed.data, todayInZone(ctx.organization.timezone));
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function markScreeningRecordInErrorAction(id: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringErrorSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await markScreeningRecordInError(ctx, id, parsed.data.reason));
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function addMedicationReviewAction(patientId: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = medicationReviewSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    await addMedicationReview(ctx, patientId, parsed.data, todayInZone(ctx.organization.timezone));
    refresh(patientId);
    return { ok: true, data: Date.now() };
  } catch (error) { return fail(error, values); }
}

export async function markMedicationReviewInErrorAction(id: string, _state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = monitoringErrorSchema.safeParse(values);
  if (!parsed.success) return { error: "fixErrors", fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    refresh(await markMedicationReviewInError(ctx, id, parsed.data.reason));
    return { ok: true };
  } catch (error) { return fail(error, values); }
}
