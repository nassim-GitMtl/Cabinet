import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, max, ne, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import { can, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import { db, type Tx } from "@/server/db/client";
import {
  patients,
  questionnaireAssignments,
  questionnaireResponseEvents,
  questionnaireResponses,
  questionnaireSignatures,
  questionnaireTabletSessions,
  questionnaireVersions,
  users,
  type Answers,
  type Question,
} from "@/server/db/schema";
import type { LocalizedText } from "@/server/db/schema/_shared";
import { withDbContext } from "@/server/db/tenant";
import { normalizeAnswers } from "@/features/health/server";
import type { AssignFormInput, FormTemplateDraftInput } from "./schemas";
import { templateDraftToRecord } from "./schemas";

export class FormsError extends Error {
  constructor(public readonly code: string) { super(code); }
}

type CompletionInput = {
  answers: Answers;
  language: "fr" | "en" | "ar";
  patientSignerName?: string | null;
  witnessSignerName?: string | null;
};

const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const tokenHash = (token: string) => hash(token);
const templateKey = () => `form_${randomUUID().replaceAll("-", "")}`;
const localized = (value: LocalizedText, locale: string) => value[locale as keyof LocalizedText] || value.fr || value.en || value.ar || "";

function requireTemplateRead(ctx: ClinicContext) {
  if (can(ctx, "questionnaire.manage")) requirePermission(ctx, "questionnaire.manage");
  else requirePermission(ctx, "questionnaire.approve");
}

export async function listFormTemplates(ctx: ClinicContext) {
  requireTemplateRead(ctx);
  return tenantTx(ctx, async (tx) => {
    const versions = await tx.select().from(questionnaireVersions)
      .where(ne(questionnaireVersions.category, "medical_history"))
      .orderBy(asc(questionnaireVersions.key), desc(questionnaireVersions.versionNo));
    const counts = await tx.execute<{ questionnaire_version_id: string; assigned: number; completed: number }>(sql`
      select questionnaire_version_id,
        count(*) filter (where status = 'assigned')::int as assigned,
        count(*) filter (where status = 'completed')::int as completed
      from questionnaire_assignments
      group by questionnaire_version_id
    `);
    const byVersion = new Map(counts.map((row) => [row.questionnaire_version_id, row]));
    const groups = new Map<string, typeof versions>();
    for (const version of versions) groups.set(version.key, [...(groups.get(version.key) ?? []), version]);
    return [...groups.entries()].map(([key, rows]) => ({
      key,
      current: rows.find((row) => row.isCurrent) ?? null,
      latest: rows[0]!,
      versions: rows.map((row) => ({ ...row, counts: byVersion.get(row.id) ?? { assigned: 0, completed: 0 } })),
    }));
  });
}

export async function listAssignableFormTemplates(ctx: ClinicContext) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, (tx) => tx.select().from(questionnaireVersions).where(and(
    ne(questionnaireVersions.category, "medical_history"),
    eq(questionnaireVersions.isCurrent, true),
    sql`${questionnaireVersions.approvedAt} is not null`,
  )).orderBy(asc(questionnaireVersions.category), asc(questionnaireVersions.createdAt)));
}

export async function getFormTemplateForEditing(ctx: ClinicContext, key: string) {
  requirePermission(ctx, "questionnaire.manage");
  return tenantTx(ctx, async (tx) => {
    const [version] = await tx.select().from(questionnaireVersions).where(and(
      eq(questionnaireVersions.key, key),
      ne(questionnaireVersions.category, "medical_history"),
    )).orderBy(desc(questionnaireVersions.versionNo)).limit(1);
    return version ?? null;
  });
}

/** Creates a complete immutable version; a clinician publishes it separately. */
export async function createFormTemplateDraft(ctx: ClinicContext, input: FormTemplateDraftInput) {
  requirePermission(ctx, "questionnaire.manage");
  const record = templateDraftToRecord(input);
  return tenantTx(ctx, async (tx) => {
    const key = input.templateKey ?? templateKey();
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`form:${ctx.organizationId}:${key}`}, 0))`);
    if (input.templateKey) {
      const [existing] = await tx.select({ category: questionnaireVersions.category }).from(questionnaireVersions)
        .where(eq(questionnaireVersions.key, key)).limit(1);
      if (!existing || existing.category === "medical_history" || existing.category !== input.category) throw new FormsError("templateNotFound");
    }
    const [latest] = await tx.select({ version: max(questionnaireVersions.versionNo) }).from(questionnaireVersions)
      .where(eq(questionnaireVersions.key, key));
    const versionNo = Number(latest?.version ?? 0) + 1;
    const [created] = await tx.insert(questionnaireVersions).values({
      organizationId: ctx.organizationId,
      key,
      versionNo,
      category: input.category,
      title: record.title,
      description: record.description,
      consentText: record.consentText,
      questions: record.questions,
      isCurrent: false,
    }).returning({ id: questionnaireVersions.id });
    await audit(tx, { ...staff(ctx), action: "patient_form.template_drafted", entityType: "questionnaire_version", entityId: created!.id, metadata: { category: input.category, versionNo, fieldCount: record.questions.length } });
    return created!.id;
  });
}

export async function publishFormTemplate(ctx: ClinicContext, versionId: string) {
  requirePermission(ctx, "questionnaire.approve");
  return tenantTx(ctx, async (tx) => {
    const [target] = await tx.select().from(questionnaireVersions).where(eq(questionnaireVersions.id, versionId)).limit(1);
    if (!target || target.category === "medical_history") throw new FormsError("templateNotFound");
    if (target.approvedAt) throw new FormsError("versionNotDraft");
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`form:${ctx.organizationId}:${target.key}`}, 0))`);
    await tx.update(questionnaireVersions).set({ isCurrent: false }).where(and(eq(questionnaireVersions.key, target.key), eq(questionnaireVersions.isCurrent, true)));
    await tx.update(questionnaireVersions).set({ isCurrent: true, approvedAt: new Date(), approvedByUserId: ctx.userId }).where(eq(questionnaireVersions.id, target.id));
    await audit(tx, { ...staff(ctx), action: "patient_form.template_published", entityType: "questionnaire_version", entityId: target.id, metadata: { category: target.category, versionNo: target.versionNo } });
  });
}

export async function assignForm(ctx: ClinicContext, input: AssignFormInput) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const [[patient], [version]] = await Promise.all([
      tx.select({ id: patients.id }).from(patients).where(eq(patients.id, input.patientId)).limit(1),
      tx.select().from(questionnaireVersions).where(eq(questionnaireVersions.id, input.questionnaireVersionId)).limit(1),
    ]);
    if (!patient) throw new FormsError("patientNotFound");
    if (!version || version.category === "medical_history" || !version.approvedAt || (!version.isCurrent && !input.correctsResponseId)) throw new FormsError("templateNotPublished");
    if (input.correctsResponseId) {
      const [original] = await tx.select({ id: questionnaireResponses.id }).from(questionnaireResponses).where(and(
        eq(questionnaireResponses.id, input.correctsResponseId),
        eq(questionnaireResponses.patientId, input.patientId),
        eq(questionnaireResponses.questionnaireVersionId, version.id),
      )).limit(1);
      if (!original) throw new FormsError("responseNotFound");
      const [already] = await tx.select({ id: questionnaireResponses.id }).from(questionnaireResponses).where(eq(questionnaireResponses.correctsResponseId, original.id)).limit(1);
      if (already) throw new FormsError("alreadyCorrected");
    }
    const [assignment] = await tx.insert(questionnaireAssignments).values({
      organizationId: ctx.organizationId,
      patientId: input.patientId,
      questionnaireVersionId: version.id,
      dueDate: input.dueDate ?? null,
      note: input.note?.trim() || null,
      correctsResponseId: input.correctsResponseId ?? null,
      assignedByUserId: ctx.userId,
    }).returning({ id: questionnaireAssignments.id });
    await audit(tx, { ...staff(ctx), action: input.correctsResponseId ? "patient_form.correction_assigned" : "patient_form.assigned", entityType: "questionnaire_assignment", entityId: assignment!.id, patientId: input.patientId, metadata: { templateVersionId: version.id, dueDate: input.dueDate ?? null } });
    return assignment!.id;
  });
}

export async function cancelFormAssignment(ctx: ClinicContext, assignmentId: string, reason: string) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const [assignment] = await tx.select().from(questionnaireAssignments).where(eq(questionnaireAssignments.id, assignmentId)).for("update").limit(1);
    if (!assignment) throw new FormsError("assignmentNotFound");
    if (assignment.status !== "assigned") throw new FormsError("assignmentClosed");
    await tx.update(questionnaireAssignments).set({ status: "cancelled", cancelledAt: new Date(), cancelledByUserId: ctx.userId, cancellationReason: reason.trim() }).where(eq(questionnaireAssignments.id, assignment.id));
    await audit(tx, { ...staff(ctx), action: "patient_form.assignment_cancelled", entityType: "questionnaire_assignment", entityId: assignment.id, patientId: assignment.patientId });
  });
}

export async function listPatientForms(ctx: ClinicContext, patientId: string) {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const [assignments, responses] = await Promise.all([
      tx.select({ assignment: questionnaireAssignments, version: questionnaireVersions, assignedBy: users.fullName })
        .from(questionnaireAssignments)
        .innerJoin(questionnaireVersions, eq(questionnaireVersions.id, questionnaireAssignments.questionnaireVersionId))
        .innerJoin(users, eq(users.id, questionnaireAssignments.assignedByUserId))
        .where(eq(questionnaireAssignments.patientId, patientId)).orderBy(desc(questionnaireAssignments.createdAt)),
      tx.select({ response: questionnaireResponses, version: questionnaireVersions })
        .from(questionnaireResponses)
        .innerJoin(questionnaireVersions, eq(questionnaireVersions.id, questionnaireResponses.questionnaireVersionId))
        .where(and(eq(questionnaireResponses.patientId, patientId), ne(questionnaireVersions.category, "medical_history")))
        .orderBy(desc(questionnaireResponses.recordedAt)),
    ]);
    const responseIds = responses.map((row) => row.response.id);
    const [signatures, events] = responseIds.length ? await Promise.all([
      tx.select().from(questionnaireSignatures).where(inArray(questionnaireSignatures.responseId, responseIds)).orderBy(asc(questionnaireSignatures.signedAt)),
      tx.select().from(questionnaireResponseEvents).where(inArray(questionnaireResponseEvents.responseId, responseIds)).orderBy(asc(questionnaireResponseEvents.occurredAt)),
    ]) : [[], []];
    return {
      assignments: assignments.map((row) => ({ ...row, response: responses.find((response) => response.response.assignmentId === row.assignment.id)?.response ?? null })),
      responses: responses.map((row) => ({ ...row, signatures: signatures.filter((signature) => signature.responseId === row.response.id), events: events.filter((event) => event.responseId === row.response.id) })),
    };
  });
}

export async function createFormTabletSession(ctx: ClinicContext, assignmentId: string) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const [assignment] = await tx.select().from(questionnaireAssignments).where(eq(questionnaireAssignments.id, assignmentId)).limit(1);
    if (!assignment) throw new FormsError("assignmentNotFound");
    if (assignment.status !== "assigned") throw new FormsError("assignmentClosed");
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 30 * 60_000);
    await tx.insert(questionnaireTabletSessions).values({ organizationId: ctx.organizationId, patientId: assignment.patientId, questionnaireVersionId: assignment.questionnaireVersionId, assignmentId: assignment.id, tokenHash: tokenHash(token), expiresAt, createdByUserId: ctx.userId });
    await audit(tx, { ...staff(ctx), action: "patient_form.tablet_session_created", entityType: "questionnaire_assignment", entityId: assignment.id, patientId: assignment.patientId });
    return { token, expiresAt };
  });
}

export async function getAssignedFormForStaff(ctx: ClinicContext, patientId: string, assignmentId: string) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx.select({ assignment: questionnaireAssignments, version: questionnaireVersions })
      .from(questionnaireAssignments)
      .innerJoin(questionnaireVersions, eq(questionnaireVersions.id, questionnaireAssignments.questionnaireVersionId))
      .where(and(eq(questionnaireAssignments.id, assignmentId), eq(questionnaireAssignments.patientId, patientId)))
      .limit(1);
    return row?.assignment.status === "assigned" ? row : null;
  });
}

export type PublicAssignedForm = {
  organizationId: string; patientId: string; assignmentId: string; questionnaireVersionId: string; patientNumber: string;
  firstName: string; lastName: string; title: LocalizedText; description: LocalizedText; questions: Question[];
  category: "intake" | "clinical" | "consent"; consentText: LocalizedText | null; dueDate: string | null;
  correctsResponseId: string | null; expiresAt: Date;
};

export async function getAssignedTabletForm(token: string): Promise<PublicAssignedForm | null> {
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return null;
  const rows = await db.execute<{
    organization_id: string; patient_id: string; assignment_id: string; questionnaire_version_id: string; patient_number: string;
    first_name: string; last_name: string; title: LocalizedText; description: LocalizedText; questions: Question[];
    category: PublicAssignedForm["category"]; consent_text: LocalizedText | null; due_date: string | null;
    corrects_response_id: string | null; expires_at: Date;
  }>(sql`select * from app_private.questionnaire_form_tablet_lookup(${tokenHash(token)})`);
  const row = rows[0];
  return row ? {
    organizationId: row.organization_id, patientId: row.patient_id, assignmentId: row.assignment_id,
    questionnaireVersionId: row.questionnaire_version_id, patientNumber: row.patient_number, firstName: row.first_name,
    lastName: row.last_name, title: row.title, description: row.description, questions: row.questions, category: row.category,
    consentText: row.consent_text, dueDate: row.due_date, correctsResponseId: row.corrects_response_id, expiresAt: row.expires_at,
  } : null;
}

const PATIENT_STATEMENT: LocalizedText = {
  fr: "Je confirme que les informations saisies sont exactes et, lorsqu’un consentement est présenté, que je l’ai lu et l’accepte.",
  en: "I confirm that the information entered is accurate and, when a consent is presented, that I have read and accept it.",
  ar: "أؤكد أن المعلومات المدخلة صحيحة، وعند عرض موافقة، أنني قرأتها وأوافق عليها.",
};
const WITNESS_STATEMENT: LocalizedText = {
  fr: "Je confirme avoir été témoin de la signature du patient.",
  en: "I confirm that I witnessed the patient’s signature.",
  ar: "أؤكد أنني شهدت توقيع المريض.",
};
const STAFF_STATEMENT: LocalizedText = {
  fr: "Je confirme avoir vérifié ce document avec le patient.",
  en: "I confirm that I reviewed this document with the patient.",
  ar: "أؤكد أنني راجعت هذه الوثيقة مع المريض.",
};

function responseHash(assignment: typeof questionnaireAssignments.$inferSelect, version: typeof questionnaireVersions.$inferSelect, answers: Answers, language: string) {
  const ordered = Object.fromEntries(version.questions.map((question) => [question.id, answers[question.id] ?? null]));
  return hash(JSON.stringify({ assignmentId: assignment.id, patientId: assignment.patientId, versionId: version.id, versionNo: version.versionNo, category: version.category, title: version.title, description: version.description, consentText: version.consentText, questions: version.questions, answers: ordered, language, correctsResponseId: assignment.correctsResponseId }));
}

async function addSignature(tx: Tx, organizationId: string, responseId: string, role: "patient" | "staff" | "witness", signerName: string, language: "fr" | "en" | "ar", statement: LocalizedText, signerUserId: string | null, signedAt: Date) {
  const evidenceHash = hash(JSON.stringify({ responseId, role, signerName: signerName.trim(), signerUserId, statement, language, signedAt: signedAt.toISOString() }));
  await tx.insert(questionnaireSignatures).values({ organizationId, responseId, role, signerName: signerName.trim(), signerUserId, statement, language, evidenceHash, signedAt });
}

async function completeAssignment(tx: Tx, assignmentId: string, input: CompletionInput, source: "staff_entered" | "patient_tablet", staffUserId: string | null) {
  const [assignment] = await tx.select().from(questionnaireAssignments).where(eq(questionnaireAssignments.id, assignmentId)).for("update").limit(1);
  if (!assignment || assignment.status !== "assigned") throw new FormsError("assignmentClosed");
  const [version] = await tx.select().from(questionnaireVersions).where(eq(questionnaireVersions.id, assignment.questionnaireVersionId)).limit(1);
  if (!version?.approvedAt || version.category === "medical_history") throw new FormsError("templateNotPublished");
  const answers = normalizeAnswers(version.questions, input.answers);
  if (!Object.keys(answers).length) throw new FormsError("empty");
  const patientName = input.patientSignerName?.trim() || null;
  if (version.category === "consent" && !patientName) throw new FormsError("patientSignatureRequired");
  const contentHash = responseHash(assignment, version, answers, input.language);
  const [response] = await tx.insert(questionnaireResponses).values({
    organizationId: assignment.organizationId,
    patientId: assignment.patientId,
    questionnaireVersionId: version.id,
    assignmentId: assignment.id,
    correctsResponseId: assignment.correctsResponseId,
    answers,
    source,
    recordedByUserId: staffUserId,
    patientAcknowledged: !!patientName,
    language: input.language,
    contentHash,
  }).returning({ id: questionnaireResponses.id });
  const signedAt = new Date();
  if (patientName) await addSignature(tx, assignment.organizationId, response!.id, "patient", patientName, input.language, PATIENT_STATEMENT, null, signedAt);
  if (input.witnessSignerName?.trim()) await addSignature(tx, assignment.organizationId, response!.id, "witness", input.witnessSignerName, input.language, WITNESS_STATEMENT, null, signedAt);
  await tx.update(questionnaireAssignments).set({ status: "completed", completedAt: signedAt }).where(eq(questionnaireAssignments.id, assignment.id));
  if (assignment.correctsResponseId) {
    await tx.insert(questionnaireResponseEvents).values({ organizationId: assignment.organizationId, responseId: assignment.correctsResponseId, kind: "corrected", reason: "Replaced by a signed correction", linkedResponseId: response!.id, actorUserId: staffUserId });
  }
  return { responseId: response!.id, assignment, version, answered: Object.keys(answers).length };
}

export async function completeAssignedFormAsStaff(ctx: ClinicContext, assignmentId: string, input: CompletionInput) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const result = await completeAssignment(tx, assignmentId, input, "staff_entered", ctx.userId);
    await audit(tx, { ...staff(ctx), action: "patient_form.completed", entityType: "questionnaire_response", entityId: result.responseId, patientId: result.assignment.patientId, metadata: { templateVersionId: result.version.id, category: result.version.category, answered: result.answered, source: "staff_entered" } });
    return result.responseId;
  });
}

export async function completeAssignedFormFromTablet(token: string, input: CompletionInput) {
  const info = await getAssignedTabletForm(token);
  if (!info) throw new FormsError("tabletExpired");
  return withDbContext({ organizationId: info.organizationId, actorType: "system" }, async (tx) => {
    const [session] = await tx.select().from(questionnaireTabletSessions).where(and(eq(questionnaireTabletSessions.tokenHash, tokenHash(token)), eq(questionnaireTabletSessions.assignmentId, info.assignmentId))).for("update").limit(1);
    if (!session || session.usedAt || session.expiresAt <= new Date()) throw new FormsError("tabletExpired");
    const result = await completeAssignment(tx, info.assignmentId, input, "patient_tablet", null);
    await tx.update(questionnaireTabletSessions).set({ usedAt: new Date() }).where(eq(questionnaireTabletSessions.id, session.id));
    await audit(tx, { organizationId: info.organizationId, actorType: "system", action: "patient_form.completed", entityType: "questionnaire_response", entityId: result.responseId, patientId: info.patientId, metadata: { templateVersionId: result.version.id, category: result.version.category, answered: result.answered, source: "patient_tablet" } });
    return result.responseId;
  });
}

export async function signFormAsStaff(ctx: ClinicContext, responseId: string, signerName: string, language: "fr" | "en" | "ar") {
  requirePermission(ctx, "clinical.sign");
  return tenantTx(ctx, async (tx) => {
    const [response] = await tx.select().from(questionnaireResponses).where(eq(questionnaireResponses.id, responseId)).limit(1);
    if (!response?.assignmentId) throw new FormsError("responseNotFound");
    const [user] = await tx.select({ name: users.fullName }).from(users).where(eq(users.id, ctx.userId)).limit(1);
    if (!user || signerName.trim() !== user.name.trim()) throw new FormsError("staffNameMismatch");
    await addSignature(tx, ctx.organizationId, response.id, "staff", user.name, language, STAFF_STATEMENT, ctx.userId, new Date());
    await audit(tx, { ...staff(ctx), action: "patient_form.staff_signed", entityType: "questionnaire_response", entityId: response.id, patientId: response.patientId });
  });
}

export async function withdrawFormResponse(ctx: ClinicContext, responseId: string, reason: string) {
  requirePermission(ctx, "clinical.sign");
  return tenantTx(ctx, async (tx) => {
    const [response] = await tx.select().from(questionnaireResponses).where(eq(questionnaireResponses.id, responseId)).limit(1);
    if (!response?.assignmentId) throw new FormsError("responseNotFound");
    await tx.insert(questionnaireResponseEvents).values({ organizationId: ctx.organizationId, responseId: response.id, kind: "withdrawn", reason: reason.trim(), actorUserId: ctx.userId });
    await audit(tx, { ...staff(ctx), action: "patient_form.withdrawn", entityType: "questionnaire_response_event", entityId: response.id, patientId: response.patientId });
  });
}

export async function startFormCorrection(ctx: ClinicContext, responseId: string, note: string | null) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const [response] = await tx.select().from(questionnaireResponses).where(eq(questionnaireResponses.id, responseId)).limit(1);
    if (!response?.assignmentId) throw new FormsError("responseNotFound");
    const [existing] = await tx.select({ id: questionnaireResponses.id }).from(questionnaireResponses).where(eq(questionnaireResponses.correctsResponseId, response.id)).limit(1);
    if (existing) throw new FormsError("alreadyCorrected");
    const [assignment] = await tx.insert(questionnaireAssignments).values({ organizationId: ctx.organizationId, patientId: response.patientId, questionnaireVersionId: response.questionnaireVersionId, correctsResponseId: response.id, note: note?.trim() || null, assignedByUserId: ctx.userId }).returning({ id: questionnaireAssignments.id });
    await audit(tx, { ...staff(ctx), action: "patient_form.correction_assigned", entityType: "questionnaire_assignment", entityId: assignment!.id, patientId: response.patientId, metadata: { responseId } });
    return assignment!.id;
  });
}

export async function getFormEvidence(ctx: ClinicContext, responseId: string) {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx.select({ response: questionnaireResponses, version: questionnaireVersions, patient: patients })
      .from(questionnaireResponses)
      .innerJoin(questionnaireVersions, eq(questionnaireVersions.id, questionnaireResponses.questionnaireVersionId))
      .innerJoin(patients, eq(patients.id, questionnaireResponses.patientId))
      .where(and(eq(questionnaireResponses.id, responseId), ne(questionnaireVersions.category, "medical_history"))).limit(1);
    if (!row) throw new FormsError("responseNotFound");
    const [signatures, events] = await Promise.all([
      tx.select().from(questionnaireSignatures).where(eq(questionnaireSignatures.responseId, responseId)).orderBy(asc(questionnaireSignatures.signedAt)),
      tx.select().from(questionnaireResponseEvents).where(eq(questionnaireResponseEvents.responseId, responseId)).orderBy(asc(questionnaireResponseEvents.occurredAt)),
    ]);
    await audit(tx, { ...staff(ctx), action: "patient_form.evidence_viewed", entityType: "questionnaire_response", entityId: responseId, patientId: row.patient.id });
    return { ...row, signatures, events, displayTitle: localized(row.version.title, row.response.language ?? "fr") };
  });
}
