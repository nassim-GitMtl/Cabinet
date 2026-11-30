import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  assignForm,
  completeAssignedFormAsStaff,
  completeAssignedFormFromTablet,
  createFormTabletSession,
  createFormTemplateDraft,
  getAssignedTabletForm,
  getFormEvidence,
  listPatientForms,
  publishFormTemplate,
  signFormAsStaff,
  startFormCorrection,
  withdrawFormResponse,
} from "@/features/forms/server";
import { createPatient } from "@/features/patients/server";
import { ForbiddenError } from "@/server/auth/context";
import { questionnaireAssignments, questionnaireResponses, questionnaireSignatures } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const blank = {
  firstNameAr: null, lastNameAr: null, sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const, emergencyName: null, emergencyRelationship: null,
  emergencyPhone: null, referralSource: null, referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

const draft = {
  category: "consent" as const,
  titleFr: "Consentement aux photographies cliniques", titleEn: "Clinical photography consent", titleAr: "الموافقة على الصور السريرية",
  descriptionFr: "Choix documenté avant toute photographie", descriptionEn: "Recorded choice before photography", descriptionAr: "اختيار موثق قبل التصوير",
  consentFr: "J’autorise les photographies nécessaires au suivi de mes soins.", consentEn: "I authorize photographs needed for my care follow-up.", consentAr: "أوافق على الصور اللازمة لمتابعة علاجي.",
  questions: [{ id: "usage", kind: "yes_no" as const, labelFr: "Autorisez-vous cet usage ?", labelEn: "Do you authorize this use?", labelAr: "هل توافق على هذا الاستخدام؟", detailFr: undefined, detailEn: undefined, detailAr: undefined }],
};

async function setup(name: string) {
  const ctx = await makeClinic(name);
  const created = await createPatient(ctx, { ...blank, firstName: "Formulaire", lastName: "Patient" }, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("fixture");
  const versionId = await createFormTemplateDraft(ctx, draft);
  await publishFormTemplate(ctx, versionId);
  return { ctx, patientId: created.id, versionId };
}

describe("patient forms and digital consent", () => {
  it("assigns a published multilingual consent, completes it once on tablet and preserves three independent signatures", async () => {
    const f = await setup("Cabinet Formulaires A");
    const assignmentId = await assignForm(f.ctx, { patientId: f.patientId, questionnaireVersionId: f.versionId, dueDate: "2026-12-15", note: "Avant la séance" });
    const handoff = await createFormTabletSession(f.ctx, assignmentId);
    expect(await getAssignedTabletForm(handoff.token)).toMatchObject({ assignmentId, patientId: f.patientId, category: "consent", dueDate: "2026-12-15" });

    const responseId = await completeAssignedFormFromTablet(handoff.token, { answers: { usage: { value: "yes" } }, language: "fr", patientSignerName: "Formulaire Patient", witnessSignerName: "Témoin Test" });
    expect(await getAssignedTabletForm(handoff.token)).toBeNull();
    await expect(completeAssignedFormFromTablet(handoff.token, { answers: { usage: { value: "no" } }, language: "fr", patientSignerName: "Formulaire Patient" })).rejects.toMatchObject({ code: "tabletExpired" });

    await signFormAsStaff(f.ctx, responseId, "Dr Test", "fr");
    const evidence = await getFormEvidence(f.ctx, responseId);
    expect(evidence.response).toMatchObject({ assignmentId, contentHash: expect.stringMatching(/^[0-9a-f]{64}$/), language: "fr", patientAcknowledged: true });
    expect(evidence.signatures.map((signature) => signature.role)).toEqual(["patient", "witness", "staff"]);
    expect(evidence.signatures.every((signature) => /^[0-9a-f]{64}$/.test(signature.evidenceHash))).toBe(true);
    const patientForms = await listPatientForms(f.ctx, f.patientId);
    expect(patientForms.assignments[0]!.assignment.status).toBe("completed");

    const dbCtx = { organizationId: f.ctx.organizationId, userId: f.ctx.userId, actorType: "staff" as const };
    await expectDbError(withDbContext(dbCtx, (tx) => tx.update(questionnaireResponses).set({ answers: { usage: { value: "no" } } }).where(eq(questionnaireResponses.id, responseId))), /permission denied/);
    await expectDbError(withDbContext(dbCtx, (tx) => tx.update(questionnaireSignatures).set({ signerName: "Changed" }).where(eq(questionnaireSignatures.responseId, responseId))), /permission denied/);
  });

  it("requires patient signature for consent and records corrections and withdrawals without rewriting the signed response", async () => {
    const f = await setup("Cabinet Formulaires B");
    const assignmentId = await assignForm(f.ctx, { patientId: f.patientId, questionnaireVersionId: f.versionId });
    await expect(completeAssignedFormAsStaff(f.ctx, assignmentId, { answers: { usage: { value: "yes" } }, language: "fr" })).rejects.toMatchObject({ code: "patientSignatureRequired" });
    const original = await completeAssignedFormAsStaff(f.ctx, assignmentId, { answers: { usage: { value: "yes" } }, language: "fr", patientSignerName: "Formulaire Patient" });

    const correctionAssignmentId = await startFormCorrection(f.ctx, original, "Le patient corrige son choix");
    const corrected = await completeAssignedFormAsStaff(f.ctx, correctionAssignmentId, { answers: { usage: { value: "no" } }, language: "fr", patientSignerName: "Formulaire Patient" });
    const originalEvidence = await getFormEvidence(f.ctx, original);
    expect(originalEvidence.events).toMatchObject([{ kind: "corrected", linkedResponseId: corrected }]);
    await expect(startFormCorrection(f.ctx, original, null)).rejects.toMatchObject({ code: "alreadyCorrected" });

    await withdrawFormResponse(f.ctx, corrected, "Consentement retiré par le patient");
    const correctedEvidence = await getFormEvidence(f.ctx, corrected);
    expect(correctedEvidence.events).toMatchObject([{ kind: "withdrawn", reason: "Consentement retiré par le patient" }]);
    await expect(withdrawFormResponse(f.ctx, corrected, "Encore")).rejects.toThrow();
  });

  it("enforces permissions and rejects cross-clinic patient references in the database", async () => {
    const a = await setup("Cabinet Formulaires C");
    const b = await setup("Cabinet Formulaires D");
    await expect(createFormTemplateDraft(contextFor(a.ctx, "dentist"), draft)).rejects.toBeInstanceOf(ForbiddenError);
    const assignmentId = await assignForm(contextFor(a.ctx, "assistant"), { patientId: a.patientId, questionnaireVersionId: a.versionId });
    const responseId = await completeAssignedFormAsStaff(contextFor(a.ctx, "assistant"), assignmentId, { answers: { usage: { value: "yes" } }, language: "fr", patientSignerName: "Formulaire Patient" });
    await expect(signFormAsStaff(contextFor(a.ctx, "assistant"), responseId, a.ctx.user.fullName, "fr")).rejects.toBeInstanceOf(ForbiddenError);

    await expectDbError(withDbContext({ organizationId: a.ctx.organizationId, userId: a.ctx.userId, actorType: "staff" }, (tx) => tx.insert(questionnaireAssignments).values({ organizationId: a.ctx.organizationId, patientId: b.patientId, questionnaireVersionId: a.versionId, assignedByUserId: a.ctx.userId })), /patient must belong to the same clinic/);
    expect((await listPatientForms(b.ctx, a.patientId)).assignments).toEqual([]);
  });
});
