import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createAppointment, getAgendaSetup } from "@/features/agenda/server";
import { getClinicalCore, startChronicCare } from "@/features/clinical-core/server";
import type { ChronicProgram } from "@/features/clinical-core/model";
import { createPatient, listProviders } from "@/features/patients/server";
import { addDays, addMonths, todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, encounters, exacerbations, soreThroatScores } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { registerClinic } from "@/server/services/onboarding";
import type { ExacerbationInput } from "@/specialties/general_medicine/schemas/follow-up";
import type { SoreThroatScoreInput } from "@/specialties/general_medicine/schemas/scores";
import { addExacerbation, getPatientFollowUp, markExacerbationInError } from "@/specialties/general_medicine/server/follow-up";
import { addSoreThroatScore, getSoreThroatScores, markSoreThroatScoreInError } from "@/specialties/general_medicine/server/scores";
import { contextFor, expectDbError } from "../support/factories";

const patientInput = {
  firstName: "Salim", lastName: "Gorge", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null as string | null, birthDatePrecision: "exact" as "exact" | "year" | "estimated", phone: null, phoneAlt: null,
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
  const newPatient = async (lastName: string, birth: Partial<typeof patientInput> = {}) => {
    const created = await createPatient(ctx, { ...patientInput, lastName, ...birth }, { confirmNotDuplicate: true });
    if (created.status !== "created") throw new Error("patient fixture failed");
    return created.id;
  };
  const newPlan = async (forPatient: string, program: ChronicProgram) => {
    await startChronicCare(ctx, forPatient, { program, customLabel: null, nextReviewDate: null, goals: null, plan: null, providerId });
    return (await getClinicalCore(ctx, forPatient)).currentCarePlans.find((row) => row.event.program === program)!.event.carePlanId;
  };
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" }, fn);
  const score = (over: Partial<SoreThroatScoreInput> = {}): SoreThroatScoreInput => ({
    appointmentId: null, fever: false, noCough: false, tenderNodes: false, tonsils: false, ageBand: null, providerId, ...over,
  });
  const exacerbation = (carePlanId: string, over: Partial<ExacerbationInput> = {}): ExacerbationInput => ({
    carePlanId, startedOn: today, severity: "moderate", triggers: null, treatment: null, oralCorticosteroids: false, emergencyVisit: false,
    hospitalised: false, providerId, ...over,
  });
  return { ctx, providerId, today, asStaff, newPatient, newPlan, score, exacerbation };
}

describe("general medicine McIsaac score and exacerbation log", () => {
  it("scores a sore throat from the signs and the age, keeps it with the visit and never changes it", async () => {
    const f = await setup("Cabinet McIsaac A");
    // 30 years old today: 15 to 44, no age point.
    const adult = await f.newPatient("Adulte", { birthDate: addMonths(f.today, -30 * 12), birthDatePrecision: "exact" });
    const child = await f.newPatient("Enfant", { birthDate: addMonths(f.today, -8 * 12), birthDatePrecision: "exact" });
    const toddler = await f.newPatient("Petit", { birthDate: addMonths(f.today, -24), birthDatePrecision: "exact" });
    const unknown = await f.newPatient("Inconnu", { birthDate: null });
    const approximate = await f.newPatient("Approx", { birthDate: addMonths(f.today, -60 * 12), birthDatePrecision: "year" });

    // The birth date decides the band, whatever band the form sends.
    const adultScore = await addSoreThroatScore(f.ctx, adult, f.score({ fever: true, tonsils: true, ageBand: "3_14" }), f.today);
    await addSoreThroatScore(f.ctx, child, f.score({ fever: true, noCough: true, tenderNodes: true, tonsils: true }), f.today);
    await expect(addSoreThroatScore(f.ctx, toddler, f.score({ fever: true }), f.today)).rejects.toMatchObject({ code: "scoreNotApplicable" });
    // Without an exact birth date the clinician chooses the band.
    await expect(addSoreThroatScore(f.ctx, unknown, f.score(), f.today)).rejects.toMatchObject({ code: "ageBandRequired", field: "ageBand" });
    await expect(addSoreThroatScore(f.ctx, approximate, f.score(), f.today)).rejects.toMatchObject({ code: "ageBandRequired" });
    await addSoreThroatScore(f.ctx, approximate, f.score({ ageBand: "45_plus" }), f.today);

    expect((await getSoreThroatScores(f.ctx, adult, f.today))).toMatchObject({
      count: 1, age: { band: "15_44", fromBirthDate: true, underThree: false },
      scores: [{ id: adultScore, total: 2, ageBand: "15_44", ageFromBirthDate: true, fever: true, tonsils: true, noCough: false, encounterId: null }],
    });
    expect((await getSoreThroatScores(f.ctx, child, f.today)).scores[0]).toMatchObject({ total: 5, ageBand: "3_14" });
    expect(await getSoreThroatScores(f.ctx, toddler, f.today)).toMatchObject({ count: 0, age: { band: null, underThree: true } });
    expect((await getSoreThroatScores(f.ctx, approximate, f.today))).toMatchObject({
      age: { band: null, fromBirthDate: false }, scores: [{ total: -1, ageBand: "45_plus", ageFromBirthDate: false }],
    });

    // During a visit, the score joins that appointment's encounter; another patient's appointment is refused.
    const agenda = await getAgendaSetup(f.ctx);
    const appointmentId = await createAppointment(f.ctx, {
      patientId: adult, providerId: agenda.providers[0]!.id, chairId: agenda.chairs[0]!.id, appointmentTypeId: agenda.types[0]!.id,
      date: addDays(f.today, 1), time: "10:00", durationMin: 30, notes: null, outsideHoursOverride: true,
    });
    const visitScore = await addSoreThroatScore(f.ctx, adult, f.score({ noCough: true, appointmentId }), f.today);
    await expect(addSoreThroatScore(f.ctx, child, f.score({ appointmentId }), f.today)).rejects.toMatchObject({ code: "appointmentUnavailable" });
    const [encounter] = await f.asStaff((tx) => tx.select({ id: encounters.id }).from(encounters).where(eq(encounters.appointmentId, appointmentId)));
    expect((await getSoreThroatScores(f.ctx, adult, f.today)).scores.find((row) => row.id === visitScore)).toMatchObject({ encounterId: encounter!.id, total: 1 });

    // The database recomputes the total and keeps the encounter to the patient's own.
    await expectDbError(f.asStaff((tx) => tx.insert(soreThroatScores).values({
      organizationId: f.ctx.organizationId, patientId: adult, scoredOn: f.today, fever: true, noCough: false, tenderNodes: false, tonsils: false,
      ageBand: "15_44", ageFromBirthDate: false, total: 3, providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /general_medicine_sore_throat_scores_total_ck/);
    await expectDbError(f.asStaff((tx) => tx.insert(soreThroatScores).values({
      organizationId: f.ctx.organizationId, patientId: child, encounterId: encounter!.id, scoredOn: f.today, fever: false, noCough: false,
      tenderNodes: false, tonsils: false, ageBand: "3_14", ageFromBirthDate: true, total: 1, providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /follow-up encounter does not belong to the patient/);

    // Never edited or deleted: marked entered in error once, with a reason.
    await markSoreThroatScoreInError(f.ctx, adultScore, "Mauvais patient");
    await expect(markSoreThroatScoreInError(f.ctx, adultScore, "Encore")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expectDbError(f.asStaff((tx) => tx.update(soreThroatScores).set({ fever: false }).where(eq(soreThroatScores.id, visitScore))), /follow-up entry cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(soreThroatScores).where(eq(soreThroatScores.id, visitScore))), /permission denied/);
    expect((await getSoreThroatScores(f.ctx, adult, f.today)).scores.find((row) => row.id === adultScore))
      .toMatchObject({ enteredInError: true, errorReason: "Mauvais patient" });

    const actions = await f.asStaff((tx) => tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents)
      .where(and(eq(auditEvents.organizationId, f.ctx.organizationId), eq(auditEvents.entityType, "sore_throat_score"))));
    expect(actions.map((row) => row.action).sort()).toEqual([
      ...Array(4).fill("general_medicine.sore_throat_scored"), "general_medicine.sore_throat_score_entered_in_error",
    ].sort());
    // No clinical content in the audit trail.
    expect(JSON.stringify(actions)).not.toMatch(/total|fever|Mauvais/);
  });

  it("logs exacerbations on asthma and COPD plans and counts the last twelve months", async () => {
    const f = await setup("Cabinet Exacerbations A");
    const patientId = await f.newPatient("Souffle");
    const asthma = await f.newPlan(patientId, "asthma_copd");
    const hypertension = await f.newPlan(patientId, "hypertension");

    let plans = (await getPatientFollowUp(f.ctx, patientId, f.today)).plans;
    expect(plans.find((plan) => plan.carePlanId === asthma)!.exacerbations).toEqual({
      entries: [], entryCount: 0, last: null, recent: { count: 0, oralCorticosteroids: 0, emergencyOrHospital: 0 },
    });
    expect(plans.find((plan) => plan.carePlanId === hypertension)!.exacerbations).toBeNull();

    const recent = await addExacerbation(f.ctx, patientId, f.exacerbation(asthma, {
      startedOn: addDays(f.today, -10), severity: "severe", triggers: "Infection virale", treatment: "Prednisolone 5 jours",
      oralCorticosteroids: true, emergencyVisit: true,
    }), f.today);
    await addExacerbation(f.ctx, patientId, f.exacerbation(asthma, { startedOn: addMonths(f.today, -13), severity: "mild" }), f.today);
    const wrong = await addExacerbation(f.ctx, patientId, f.exacerbation(asthma, { startedOn: addDays(f.today, -3) }), f.today);
    await markExacerbationInError(f.ctx, wrong, "Doublon");
    await expect(addExacerbation(f.ctx, patientId, f.exacerbation(hypertension), f.today)).rejects.toMatchObject({ code: "notExacerbationPlan" });
    await expect(addExacerbation(f.ctx, patientId, f.exacerbation(asthma, { startedOn: addDays(f.today, 1) }), f.today))
      .rejects.toMatchObject({ code: "futureDate", field: "startedOn" });
    await expect(addExacerbation(f.ctx, patientId, f.exacerbation(asthma, { startedOn: addMonths(f.today, -25) }), f.today))
      .rejects.toMatchObject({ code: "dateOutOfRange", field: "startedOn" });

    plans = (await getPatientFollowUp(f.ctx, patientId, f.today)).plans;
    const log = plans.find((plan) => plan.carePlanId === asthma)!.exacerbations!;
    expect(log).toMatchObject({
      entryCount: 3,
      recent: { count: 1, oralCorticosteroids: 1, emergencyOrHospital: 1 },
      last: { id: recent, severity: "severe", triggers: "Infection virale", oralCorticosteroids: true, emergencyVisit: true, hospitalised: false },
    });
    expect(log.entries.map((entry) => [entry.id === wrong, entry.enteredInError])).toEqual([[true, true], [false, false], [false, false]]);

    await expectDbError(f.asStaff((tx) => tx.update(exacerbations).set({ severity: "mild" }).where(eq(exacerbations.id, recent))), /follow-up entry cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(exacerbations).where(eq(exacerbations.id, recent))), /permission denied/);
    const otherPatient = await f.newPatient("Autre");
    await expectDbError(f.asStaff((tx) => tx.insert(exacerbations).values({
      organizationId: f.ctx.organizationId, patientId: otherPatient, carePlanId: asthma, startedOn: f.today, severity: "mild",
      oralCorticosteroids: false, emergencyVisit: false, hospitalised: false, providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /follow-up care plan does not belong to the patient/);
  });

  it("lets assistants record, follows the clinic's specialty and keeps every clinic apart", async () => {
    const f = await setup("Cabinet McIsaac B");
    const patientId = await f.newPatient("Partage", { birthDate: addMonths(f.today, -50 * 12) });
    const asthma = await f.newPlan(patientId, "asthma_copd");
    const assistant = { ...medical(contextFor(f.ctx, "clinical_assistant")), membershipId: f.providerId };
    const scoreId = await addSoreThroatScore(assistant, patientId, f.score({ fever: true }), f.today);
    const entryId = await addExacerbation(assistant, patientId, f.exacerbation(asthma), f.today);
    expect((await getSoreThroatScores(assistant, patientId, f.today)).scores[0]).toMatchObject({ id: scoreId, total: 0 });
    const receptionist = medical(contextFor(f.ctx, "receptionist"));
    await expect(getSoreThroatScores(receptionist, patientId, f.today)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(addSoreThroatScore(receptionist, patientId, f.score(), f.today)).rejects.toBeInstanceOf(ForbiddenError);
    const dentalOnly = { ...f.ctx, practiceSpecialties: ["dentistry" as const], activeSpecialty: "dentistry" as const,
      organization: { ...f.ctx.organization, practiceSpecialties: ["dentistry" as const] } };
    await expect(getSoreThroatScores(dentalOnly, patientId, f.today)).rejects.toBeInstanceOf(ForbiddenError);

    const other = await setup("Cabinet McIsaac C");
    expect(await getSoreThroatScores(other.ctx, patientId, other.today)).toMatchObject({ count: 0, scores: [] });
    await expect(addSoreThroatScore(other.ctx, patientId, other.score({ ageBand: "15_44" }), other.today)).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(addExacerbation(other.ctx, patientId, other.exacerbation(asthma), other.today)).rejects.toMatchObject({ code: "carePlanUnavailable" });
    await expect(markSoreThroatScoreInError(other.ctx, scoreId, "x")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expect(markExacerbationInError(other.ctx, entryId, "x")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expectDbError(other.asStaff((tx) => tx.insert(soreThroatScores).values({
      organizationId: other.ctx.organizationId, patientId, scoredOn: other.today, fever: false, noCough: false, tenderNodes: false, tonsils: false,
      ageBand: "15_44", ageFromBirthDate: false, total: 0, providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /follow-up patient does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(exacerbations).values({
      organizationId: f.ctx.organizationId, patientId, carePlanId: asthma, startedOn: other.today, severity: "mild",
      oralCorticosteroids: false, emergencyVisit: false, hospitalised: false, providerId: f.providerId, createdByUserId: other.ctx.userId,
    })), /row-level security|does not belong to organization/);
    expect(await other.asStaff((tx) => tx.select({ id: soreThroatScores.id }).from(soreThroatScores).where(eq(soreThroatScores.id, scoreId)))).toEqual([]);
    expect(await other.asStaff((tx) => tx.select({ id: exacerbations.id }).from(exacerbations).where(eq(exacerbations.id, entryId)))).toEqual([]);
  });
});
