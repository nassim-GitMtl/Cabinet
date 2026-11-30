"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/lib/action-state";
import { fieldErrorsOf, formValues } from "@/lib/action-state";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import type { Answers } from "@/server/db/schema";
import {
  assignForm,
  cancelFormAssignment,
  completeAssignedFormAsStaff,
  completeAssignedFormFromTablet,
  createFormTabletSession,
  createFormTemplateDraft,
  FormsError,
  publishFormTemplate,
  signFormAsStaff,
  startFormCorrection,
  withdrawFormResponse,
} from "./server";
import { assignFormSchema, cancelFormAssignmentSchema, formTemplateDraftSchema, signFormSchema, withdrawFormResponseSchema } from "./schemas";

function fail(error: unknown): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden" };
  if (error instanceof FormsError) return { error: `forms.errors.${error.code}` };
  if (error instanceof Error && error.message.includes("questionnaire_signatures_response_role_uq")) return { error: "forms.errors.alreadySigned" };
  if (error instanceof Error && error.message.includes("questionnaire_response_events_kind_uq")) return { error: "forms.errors.eventExists" };
  throw error;
}

function formAnswers(fd: FormData): Answers {
  const answers: Answers = {};
  for (const [key, raw] of fd.entries()) {
    if (typeof raw !== "string") continue;
    const match = /^([qdt])_([a-z0-9_]+)$/.exec(key);
    if (!match) continue;
    const answer = (answers[match[2]!] ??= {});
    if (match[1] === "q") answer.value = raw as never;
    if (match[1] === "d") answer.details = raw;
    if (match[1] === "t") answer.text = raw;
  }
  return answers;
}

export async function createFormTemplateDraftAction(_previous: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(fd);
  let questions: unknown;
  try { questions = JSON.parse(values.questions ?? "[]"); } catch { return { error: "forms.errors.invalid", values }; }
  const parsed = formTemplateDraftSchema.safeParse({ ...values, questions, templateKey: values.templateKey || undefined });
  if (!parsed.success) return { error: "forms.errors.invalid", fieldErrors: fieldErrorsOf(parsed.error), values };
  try { await createFormTemplateDraft(ctx, parsed.data); } catch (error) { return fail(error); }
  revalidatePath("/settings/forms");
  return { ok: true };
}

export async function publishFormTemplateAction(_previous: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const versionId = String(fd.get("versionId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(versionId)) return { error: "forms.errors.invalid" };
  try { await publishFormTemplate(ctx, versionId); } catch (error) { return fail(error); }
  revalidatePath("/settings/forms");
  return { ok: true };
}

export async function assignFormAction(patientId: string, _previous: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const parsed = assignFormSchema.safeParse({ patientId, questionnaireVersionId: fd.get("questionnaireVersionId"), dueDate: fd.get("dueDate") || null, note: fd.get("note") || null, correctsResponseId: null });
  if (!parsed.success) return { error: "forms.errors.invalid", fieldErrors: fieldErrorsOf(parsed.error) };
  try { await assignForm(ctx, parsed.data); } catch (error) { return fail(error); }
  revalidatePath(`/patients/${patientId}/forms`);
  return { ok: true };
}

export async function createFormTabletSessionAction(assignmentId: string, _previous: ActionState): Promise<ActionState> {
  void _previous;
  const ctx = await requireClinicContext();
  try {
    const session = await createFormTabletSession(ctx, assignmentId);
    return { ok: true, data: { url: `/forms/tablet/${session.token}`, expiresAt: session.expiresAt.toISOString() } };
  } catch (error) { return fail(error); }
}

function completionInput(fd: FormData) {
  const language = String(fd.get("language") ?? "fr");
  if (!(["fr", "en", "ar"] as const).includes(language as "fr" | "en" | "ar")) return null;
  if (fd.get("acknowledged") !== "on") return null;
  return {
    answers: formAnswers(fd),
    language: language as "fr" | "en" | "ar",
    patientSignerName: String(fd.get("patientSignerName") ?? "").trim() || null,
    witnessSignerName: String(fd.get("witnessSignerName") ?? "").trim() || null,
  };
}

export async function completeFormAsStaffAction(patientId: string, assignmentId: string, _previous: ActionState, fd: FormData): Promise<ActionState> {
  const input = completionInput(fd);
  if (!input) return { error: "forms.errors.acknowledgementRequired" };
  const ctx = await requireClinicContext();
  try { await completeAssignedFormAsStaff(ctx, assignmentId, input); } catch (error) { return fail(error); }
  revalidatePath(`/patients/${patientId}/forms`);
  redirect(`/patients/${patientId}/forms`);
}

export async function completeFormFromTabletAction(token: string, _previous: ActionState, fd: FormData): Promise<ActionState> {
  const input = completionInput(fd);
  if (!input) return { error: "forms.errors.acknowledgementRequired" };
  try { await completeAssignedFormFromTablet(token, input); } catch (error) { return fail(error); }
  return { ok: true };
}

export async function cancelFormAssignmentAction(patientId: string, _previous: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = cancelFormAssignmentSchema.safeParse({ assignmentId: fd.get("assignmentId"), reason: fd.get("reason") });
  if (!parsed.success) return { error: "forms.errors.invalid", fieldErrors: fieldErrorsOf(parsed.error) };
  const ctx = await requireClinicContext();
  try { await cancelFormAssignment(ctx, parsed.data.assignmentId, parsed.data.reason); } catch (error) { return fail(error); }
  revalidatePath(`/patients/${patientId}/forms`);
  return { ok: true };
}

export async function signFormAction(patientId: string, _previous: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = signFormSchema.safeParse({ responseId: fd.get("responseId"), signerName: fd.get("signerName"), language: fd.get("language") });
  if (!parsed.success) return { error: "forms.errors.invalid", fieldErrors: fieldErrorsOf(parsed.error) };
  const ctx = await requireClinicContext();
  try { await signFormAsStaff(ctx, parsed.data.responseId, parsed.data.signerName, parsed.data.language); } catch (error) { return fail(error); }
  revalidatePath(`/patients/${patientId}/forms`);
  return { ok: true };
}

export async function withdrawFormResponseAction(patientId: string, _previous: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = withdrawFormResponseSchema.safeParse({ responseId: fd.get("responseId"), reason: fd.get("reason") });
  if (!parsed.success) return { error: "forms.errors.invalid", fieldErrors: fieldErrorsOf(parsed.error) };
  const ctx = await requireClinicContext();
  try { await withdrawFormResponse(ctx, parsed.data.responseId, parsed.data.reason); } catch (error) { return fail(error); }
  revalidatePath(`/patients/${patientId}/forms`);
  return { ok: true };
}

export async function startFormCorrectionAction(patientId: string, _previous: ActionState, fd: FormData): Promise<ActionState> {
  const responseId = String(fd.get("responseId") ?? "");
  const note = String(fd.get("note") ?? "").trim() || null;
  if (!/^[0-9a-f-]{36}$/i.test(responseId) || (note?.length ?? 0) > 1_000) return { error: "forms.errors.invalid" };
  const ctx = await requireClinicContext();
  try { await startFormCorrection(ctx, responseId, note); } catch (error) { return fail(error); }
  revalidatePath(`/patients/${patientId}/forms`);
  return { ok: true };
}
