import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { changeMedicationStatus, recordMedication } from "@/features/medical-record/server";
import { createPatient, listProviders } from "@/features/patients/server";
import { addDays, addMonths, todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, medicationReviews, screeningRecords } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { registerClinic } from "@/server/services/onboarding";
import type { MedicationReviewInput, ScreeningRecordInput } from "@/specialties/general_medicine/schemas/follow-up";
import {
  addMedicationReview, addScreeningRecord, getPrevention, markMedicationReviewInError, markScreeningRecordInError,
} from "@/specialties/general_medicine/server/prevention";
import { contextFor, expectDbError } from "../support/factories";

const patientInput = {
  firstName: "Nadia", lastName: "Prévention", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

const medical = (ctx: ClinicContext): ClinicContext => ({
  ...ctx, practiceSpecialties: ["general_medicine"], activeSpecialty: "general_medicine",
  organization: { ...ctx.organization, practiceSpecialties: ["general_medicine"] },
});

async function setup(name: string) {
  const { userId, organizationId } = await registerClinic({
    clinicName: name, kind: "solo", ownerFullName: "Dr Test", email: `owner-${randomUUID()}@example.test`,
    password: "correct-horse-battery", ownerIsDentist: true, locale: "fr", practiceSpecialties: ["general_medicine"],
  });
  const base = medical(contextFor({ userId, organizationId, name }, "owner"));
  const ctx: ClinicContext = { ...base, membershipId: (await listProviders(base))[0]!.id };
  const providerId = ctx.membershipId;
  const today = todayInZone(ctx.organization.timezone);
  const newPatient = async (lastName: string) => {
    const created = await createPatient(ctx, { ...patientInput, lastName }, { confirmNotDuplicate: true });
    if (created.status !== "created") throw new Error("patient fixture failed");
    return created.id;
  };
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" }, fn);
  const screening = (over: Partial<ScreeningRecordInput> = {}): ScreeningRecordInput => ({
    code: "mammography", customLabel: null, doneOn: addDays(today, -100), approximate: false, result: null, providerId, ...over,
  });
  const review = (over: Partial<MedicationReviewInput> = {}): MedicationReviewInput => ({
    reviewedOn: today, changes: null, nextReviewOn: null, providerId, ...over,
  });
  const medicine = (patientId: string, name: string) => recordMedication(ctx, patientId, {
    name, dosage: null, indication: null, origin: "other_doctor", prescriber: null, startDate: null, note: null,
  });
  return { ctx, providerId, today, newPatient, asStaff, screening, review, medicine };
}

describe("general medicine screenings and medication reviews", () => {
  it("keeps the screenings already done, the last one of each test first", async () => {
    const f = await setup("Cabinet Prévention A");
    const patientId = await f.newPatient("Dépistage");
    expect(await getPrevention(f.ctx, patientId, f.today)).toMatchObject({ screenings: [], records: [], recordCount: 0 });

    await addScreeningRecord(f.ctx, patientId, f.screening({ doneOn: addMonths(f.today, -30), result: "ACR 1" }), f.today);
    const last = await addScreeningRecord(f.ctx, patientId, f.screening({ doneOn: addMonths(f.today, -6), approximate: true, result: "ACR 2" }), f.today);
    const wrong = await addScreeningRecord(f.ctx, patientId, f.screening({ code: "colonoscopy", doneOn: addDays(f.today, -3) }), f.today);
    await addScreeningRecord(f.ctx, patientId, f.screening({ code: "other", customLabel: "Spirométrie", doneOn: addDays(f.today, -10) }), f.today);
    await markScreeningRecordInError(f.ctx, wrong, "Autre patient");
    await expect(markScreeningRecordInError(f.ctx, wrong, "Encore")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expect(addScreeningRecord(f.ctx, patientId, f.screening({ doneOn: addDays(f.today, 1) }), f.today))
      .rejects.toMatchObject({ code: "futureDate", field: "doneOn" });
    await expect(addScreeningRecord(f.ctx, patientId, f.screening({ doneOn: addMonths(f.today, -12 * 41) }), f.today))
      .rejects.toMatchObject({ code: "dateOutOfRange", field: "doneOn" });

    const view = await getPrevention(f.ctx, patientId, f.today);
    expect(view.recordCount).toBe(4);
    expect(view.screenings.map((line) => [line.key, line.last.doneOn, line.count])).toEqual([
      ["other:spirométrie", addDays(f.today, -10), 1],
      ["mammography", addMonths(f.today, -6), 2],
    ]);
    expect(view.screenings[1]!.last).toMatchObject({ id: last, approximate: true, result: "ACR 2" });
    expect(view.records.find((row) => row.id === wrong)).toMatchObject({ enteredInError: true, errorReason: "Autre patient" });

    await expectDbError(f.asStaff((tx) => tx.update(screeningRecords).set({ result: "x" }).where(eq(screeningRecords.id, last))), /follow-up entry cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(screeningRecords).where(eq(screeningRecords.id, last))), /permission denied/);
    const row = { organizationId: f.ctx.organizationId, patientId, doneOn: f.today, providerId: f.providerId, createdByUserId: f.ctx.userId };
    await expectDbError(f.asStaff((tx) => tx.insert(screeningRecords).values({ ...row, code: "astrology" })), /general_medicine_screening_records_code_ck/);
    await expectDbError(f.asStaff((tx) => tx.insert(screeningRecords).values({ ...row, code: "other" })), /general_medicine_screening_records_label_ck/);
    await expectDbError(f.asStaff((tx) => tx.insert(screeningRecords).values({ ...row, code: "psa", customLabel: "x" })), /general_medicine_screening_records_label_ck/);

    const audits = await f.asStaff((tx) => tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents)
      .where(and(eq(auditEvents.organizationId, f.ctx.organizationId), eq(auditEvents.entityType, "screening_record"))));
    expect(audits.map((item) => item.action).sort()).toEqual([
      "general_medicine.screening_entered_in_error", ...Array(4).fill("general_medicine.screening_recorded"),
    ]);
    expect(JSON.stringify(audits)).not.toMatch(/mammography|colonoscopy|Spirométrie|ACR|Autre patient/);
  });

  it("counts the current treatments at each review and follows the next review date", async () => {
    const f = await setup("Cabinet Prévention B");
    const patientId = await f.newPatient("Traitements");
    const ids = [];
    for (const name of ["Metformine 1000 mg", "Amlodipine 5 mg", "Atorvastatine 20 mg", "Aspirine 100 mg", "Ramipril 5 mg"]) {
      ids.push(await f.medicine(patientId, name));
    }
    let view = await getPrevention(f.ctx, patientId, f.today);
    expect(view.medicines).toEqual({ count: 5, polypharmacy: true });
    expect(view.reviews).toMatchObject({ entries: [], entryCount: 0, last: null, nextState: null });

    // A stopped treatment and one entered in error leave the list; a resumed one comes back.
    await changeMedicationStatus(f.ctx, ids[0]!, { status: "stopped", stopDate: f.today, reason: null });
    await changeMedicationStatus(f.ctx, ids[1]!, { status: "entered_in_error", reason: "Doublon" });
    expect((await getPrevention(f.ctx, patientId, f.today)).medicines).toEqual({ count: 3, polypharmacy: false });
    await changeMedicationStatus(f.ctx, ids[0]!, { status: "active" });

    const first = await addMedicationReview(f.ctx, patientId, f.review({
      reviewedOn: addDays(f.today, -200), nextReviewOn: addDays(f.today, -20), changes: "Arrêt de l’aspirine discuté",
    }), f.today);
    view = await getPrevention(f.ctx, patientId, f.today);
    expect(view.reviews).toMatchObject({ entryCount: 1, last: { id: first, medicineCount: 4 }, nextState: "late" });

    const second = await addMedicationReview(f.ctx, patientId, f.review({ nextReviewOn: addMonths(f.today, 6) }), f.today);
    view = await getPrevention(f.ctx, patientId, f.today);
    expect(view.reviews).toMatchObject({ entryCount: 2, last: { id: second, reviewedOn: f.today }, nextState: "ok" });
    await markMedicationReviewInError(f.ctx, second, "Mauvais patient");
    expect((await getPrevention(f.ctx, patientId, f.today)).reviews).toMatchObject({ last: { id: first }, nextState: "late" });

    await expect(addMedicationReview(f.ctx, patientId, f.review({ reviewedOn: addDays(f.today, 1) }), f.today))
      .rejects.toMatchObject({ code: "futureDate", field: "reviewedOn" });
    await expect(addMedicationReview(f.ctx, patientId, f.review({ nextReviewOn: addDays(addMonths(f.today, 24), 1) }), f.today))
      .rejects.toMatchObject({ code: "dateOutOfRange", field: "nextReviewOn" });

    await expectDbError(f.asStaff((tx) => tx.update(medicationReviews).set({ medicineCount: 9 }).where(eq(medicationReviews.id, first))), /follow-up entry cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(medicationReviews).where(eq(medicationReviews.id, first))), /permission denied/);
    const row = { organizationId: f.ctx.organizationId, patientId, reviewedOn: f.today, providerId: f.providerId, createdByUserId: f.ctx.userId };
    await expectDbError(f.asStaff((tx) => tx.insert(medicationReviews).values({ ...row, medicineCount: -1 })), /general_medicine_medication_reviews_count_ck/);
    await expectDbError(f.asStaff((tx) => tx.insert(medicationReviews).values({ ...row, medicineCount: 2, nextReviewOn: f.today })),
      /general_medicine_medication_reviews_next_ck/);

    const audits = await f.asStaff((tx) => tx.select({ metadata: auditEvents.metadata }).from(auditEvents)
      .where(and(eq(auditEvents.organizationId, f.ctx.organizationId), eq(auditEvents.entityType, "medication_review"))));
    expect(audits).toHaveLength(3);
    expect(JSON.stringify(audits)).not.toMatch(/aspirine|Mauvais/i);
  });

  it("lets assistants record screenings only, follows the clinic's specialty and keeps every clinic apart", async () => {
    const f = await setup("Cabinet Prévention C");
    const patientId = await f.newPatient("Partage");
    const assistant = { ...medical(contextFor(f.ctx, "clinical_assistant")), membershipId: f.providerId };
    const recordId = await addScreeningRecord(assistant, patientId, f.screening(), f.today);
    await expect(addMedicationReview(assistant, patientId, f.review(), f.today)).rejects.toBeInstanceOf(ForbiddenError);
    const reviewId = await addMedicationReview(f.ctx, patientId, f.review(), f.today);
    expect((await getPrevention(assistant, patientId, f.today)).reviews.last!.id).toBe(reviewId);
    await expect(markMedicationReviewInError(assistant, reviewId, "x")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getPrevention(medical(contextFor(f.ctx, "receptionist")), patientId, f.today)).rejects.toBeInstanceOf(ForbiddenError);
    const dentalOnly = { ...f.ctx, practiceSpecialties: ["dentistry" as const], activeSpecialty: "dentistry" as const,
      organization: { ...f.ctx.organization, practiceSpecialties: ["dentistry" as const] } };
    await expect(addScreeningRecord(dentalOnly, patientId, f.screening(), f.today)).rejects.toBeInstanceOf(ForbiddenError);

    const other = await setup("Cabinet Prévention D");
    expect(await getPrevention(other.ctx, patientId, other.today)).toMatchObject({ recordCount: 0, medicines: { count: 0 }, reviews: { entryCount: 0 } });
    await expect(addScreeningRecord(other.ctx, patientId, other.screening(), other.today)).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(addMedicationReview(other.ctx, patientId, other.review(), other.today)).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(markScreeningRecordInError(other.ctx, recordId, "x")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expect(markMedicationReviewInError(other.ctx, reviewId, "x")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expectDbError(other.asStaff((tx) => tx.insert(screeningRecords).values({
      organizationId: other.ctx.organizationId, patientId, code: "psa", doneOn: other.today, providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /follow-up patient does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(medicationReviews).values({
      organizationId: f.ctx.organizationId, patientId, reviewedOn: f.today, medicineCount: 0, providerId: f.providerId, createdByUserId: other.ctx.userId,
    })), /row-level security|does not belong to organization/);
    expect(await other.asStaff((tx) => tx.select({ id: screeningRecords.id }).from(screeningRecords).where(eq(screeningRecords.id, recordId)))).toEqual([]);
    expect(await other.asStaff((tx) => tx.select({ id: medicationReviews.id }).from(medicationReviews).where(eq(medicationReviews.id, reviewId)))).toEqual([]);
  });
});
