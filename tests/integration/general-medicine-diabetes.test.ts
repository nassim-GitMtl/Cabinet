import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getClinicalCore, startChronicCare } from "@/features/clinical-core/server";
import type { ChronicProgram } from "@/features/clinical-core/model";
import { createPatient, listProviders } from "@/features/patients/server";
import { addDays, todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, educationSessions, ramadanPlans } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { registerClinic } from "@/server/services/onboarding";
import { plannableRamadanYears } from "@/specialties/general_medicine/diabetes";
import type { EducationSessionInput, RamadanPlanInput } from "@/specialties/general_medicine/schemas/follow-up";
import {
  addEducationSession, addRamadanPlan, getDiabetesLogs, markEducationSessionInError, markRamadanPlanInError,
} from "@/specialties/general_medicine/server/diabetes";
import { getPatientFollowUp } from "@/specialties/general_medicine/server/follow-up";
import { contextFor, expectDbError } from "../support/factories";

const patientInput = {
  firstName: "Karim", lastName: "Sucre", firstNameAr: null, lastNameAr: null,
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
  const [year, nextYear] = plannableRamadanYears(today) as [number, number];
  const newPatient = async (lastName: string) => {
    const created = await createPatient(ctx, { ...patientInput, lastName }, { confirmNotDuplicate: true });
    if (created.status !== "created") throw new Error("patient fixture failed");
    return created.id;
  };
  const newPlan = async (forPatient: string, program: ChronicProgram) => {
    await startChronicCare(ctx, forPatient, { program, customLabel: null, nextReviewDate: null, goals: null, plan: null, providerId });
    return (await getClinicalCore(ctx, forPatient)).currentCarePlans.find((row) => row.event.program === program)!.event.carePlanId;
  };
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" }, fn);
  const session = (carePlanId: string, over: Partial<EducationSessionInput> = {}): EducationSessionInput => ({
    carePlanId, givenOn: today, topics: ["disease"], otherTopic: null, note: null, providerId, ...over,
  });
  const ramadan = (carePlanId: string, over: Partial<RamadanPlanInput> = {}): RamadanPlanInput => ({
    carePlanId, hijriYear: year, discussedOn: today, riskCategory: "moderate", riskSource: "IDF-DAR 2021", decision: "may_fast_with_changes",
    treatmentChanges: null, monitoring: null, breakFast: null, providerId, ...over,
  });
  const logs = async (context: ClinicContext, patientId: string) =>
    getDiabetesLogs(context, patientId, today, (await getPatientFollowUp(context, patientId, today)).plans);
  return { ctx, providerId, today, year, nextYear, asStaff, newPatient, newPlan, session, ramadan, logs };
}

describe("general medicine diabetes education and Ramadan fasting plans", () => {
  it("records education sessions and lists the topics covered", async () => {
    const f = await setup("Cabinet Diabète A");
    const patientId = await f.newPatient("Education");
    const diabetes = await f.newPlan(patientId, "type2_diabetes");
    const asthma = await f.newPlan(patientId, "asthma_copd");

    let view = await f.logs(f.ctx, patientId);
    expect(view.byPlan[diabetes]!.education).toEqual({ sessions: [], sessionCount: 0, last: null, covered: [] });
    expect(view.byPlan[asthma]).toBeUndefined();

    const first = await addEducationSession(f.ctx, patientId, f.session(diabetes, {
      givenOn: addDays(f.today, -30), topics: ["nutrition", "disease"], note: "À revoir avec l’épouse",
    }), f.today);
    const wrong = await addEducationSession(f.ctx, patientId, f.session(diabetes, { givenOn: addDays(f.today, -2), topics: ["insulin"] }), f.today);
    await addEducationSession(f.ctx, patientId, f.session(diabetes, { topics: ["foot_care", "other"], otherTopic: "Voyage" }), f.today);
    await markEducationSessionInError(f.ctx, wrong, "Mauvais dossier");
    await expect(markEducationSessionInError(f.ctx, wrong, "Encore")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expect(addEducationSession(f.ctx, patientId, f.session(asthma), f.today)).rejects.toMatchObject({ code: "notDiabetesPlan" });
    await expect(addEducationSession(f.ctx, patientId, f.session(diabetes, { givenOn: addDays(f.today, 1) }), f.today))
      .rejects.toMatchObject({ code: "futureDate", field: "givenOn" });

    view = await f.logs(f.ctx, patientId);
    expect(view.byPlan[diabetes]!.education).toMatchObject({
      sessionCount: 3,
      covered: ["disease", "nutrition", "foot_care"],
      last: { givenOn: f.today, topics: ["foot_care", "other"], otherTopic: "Voyage" },
    });
    // Topics are stored in the order of the list.
    expect(view.byPlan[diabetes]!.education.sessions.find((row) => row.id === first)!.topics).toEqual(["disease", "nutrition"]);

    await expectDbError(f.asStaff((tx) => tx.update(educationSessions).set({ note: "x" }).where(eq(educationSessions.id, first))), /follow-up entry cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(educationSessions).where(eq(educationSessions.id, first))), /permission denied/);
    const row = { organizationId: f.ctx.organizationId, patientId, carePlanId: diabetes, givenOn: f.today, providerId: f.providerId, createdByUserId: f.ctx.userId };
    await expectDbError(f.asStaff((tx) => tx.insert(educationSessions).values({ ...row, topics: ["astrology"] })), /general_medicine_education_sessions_topics_ck/);
    await expectDbError(f.asStaff((tx) => tx.insert(educationSessions).values({ ...row, topics: ["other"] })), /general_medicine_education_sessions_other_ck/);
    const otherPatient = await f.newPatient("Autre");
    await expectDbError(f.asStaff((tx) => tx.insert(educationSessions).values({ ...row, patientId: otherPatient, topics: ["disease"] })),
      /follow-up care plan does not belong to the patient/);

    const audits = await f.asStaff((tx) => tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents)
      .where(and(eq(auditEvents.organizationId, f.ctx.organizationId), eq(auditEvents.entityType, "education_session"))));
    expect(audits.map((item) => item.action).sort()).toEqual([
      "general_medicine.education_entered_in_error", ...Array(3).fill("general_medicine.education_recorded"),
    ]);
    expect(JSON.stringify(audits)).not.toMatch(/nutrition|Voyage|épouse|Mauvais/);
  });

  it("keeps the fasting plan the practitioner decided for each Ramadan", async () => {
    const f = await setup("Cabinet Diabète B");
    const patientId = await f.newPatient("Ramadan");
    const diabetes = await f.newPlan(patientId, "type2_diabetes");
    const hypertension = await f.newPlan(patientId, "hypertension");

    let ramadan = (await f.logs(f.ctx, patientId)).byPlan[diabetes]!.ramadan;
    expect(ramadan).toMatchObject({ current: null, plans: [], years: [f.year, f.nextYear], period: { year: f.year } });

    const first = await addRamadanPlan(f.ctx, patientId, f.ramadan(diabetes, { riskCategory: "low", decision: "may_fast" }), f.today);
    const second = await addRamadanPlan(f.ctx, patientId, f.ramadan(diabetes, {
      treatmentChanges: "Metformine : 1 cp à l’iftar, 1 cp au shour", monitoring: "Glycémie capillaire avant l’iftar", breakFast: "Malaise",
    }), f.today);
    const next = await addRamadanPlan(f.ctx, patientId, f.ramadan(diabetes, { hijriYear: f.nextYear, riskCategory: "high", decision: "advised_not_to_fast" }), f.today);
    await expect(addRamadanPlan(f.ctx, patientId, f.ramadan(diabetes, { hijriYear: f.year - 1 }), f.today))
      .rejects.toMatchObject({ code: "ramadanYear", field: "hijriYear" });
    await expect(addRamadanPlan(f.ctx, patientId, f.ramadan(diabetes, { hijriYear: f.nextYear + 1 }), f.today))
      .rejects.toMatchObject({ code: "ramadanYear" });
    await expect(addRamadanPlan(f.ctx, patientId, f.ramadan(hypertension), f.today)).rejects.toMatchObject({ code: "notDiabetesPlan" });

    ramadan = (await f.logs(f.ctx, patientId)).byPlan[diabetes]!.ramadan;
    expect(ramadan.current).toMatchObject({
      id: second, riskCategory: "moderate", riskSource: "IDF-DAR 2021", decision: "may_fast_with_changes", breakFast: "Malaise", replaced: false,
    });
    expect(ramadan.plans.map((plan) => [plan.id, plan.hijriYear, plan.replaced])).toEqual([
      [next, f.nextYear, false], [second, f.year, false], [first, f.year, true],
    ]);

    // The plan in force marked entered in error: the previous one of that Ramadan applies again.
    await markRamadanPlanInError(f.ctx, second, "Mauvais patient");
    expect((await f.logs(f.ctx, patientId)).byPlan[diabetes]!.ramadan.current).toMatchObject({ id: first, replaced: false });

    await expectDbError(f.asStaff((tx) => tx.update(ramadanPlans).set({ decision: "may_fast" }).where(eq(ramadanPlans.id, first))), /follow-up entry cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(ramadanPlans).where(eq(ramadanPlans.id, first))), /permission denied/);
    await expectDbError(f.asStaff((tx) => tx.insert(ramadanPlans).values({
      organizationId: f.ctx.organizationId, patientId, carePlanId: diabetes, hijriYear: f.year, discussedOn: f.today, riskCategory: "moderate",
      riskSource: " ", decision: "may_fast", providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /general_medicine_ramadan_plans_risk_ck/);

    const audits = await f.asStaff((tx) => tx.select({ metadata: auditEvents.metadata }).from(auditEvents)
      .where(and(eq(auditEvents.organizationId, f.ctx.organizationId), eq(auditEvents.entityType, "ramadan_plan"))));
    expect(JSON.stringify(audits)).not.toMatch(/moderate|IDF|Metformine|Malaise|may_fast/);
  });

  it("lets assistants record education only, follows the clinic's specialty and keeps every clinic apart", async () => {
    const f = await setup("Cabinet Diabète C");
    const patientId = await f.newPatient("Partage");
    const diabetes = await f.newPlan(patientId, "type2_diabetes");
    const assistant = { ...medical(contextFor(f.ctx, "clinical_assistant")), membershipId: f.providerId };
    const sessionId = await addEducationSession(assistant, patientId, f.session(diabetes), f.today);
    await expect(addRamadanPlan(assistant, patientId, f.ramadan(diabetes), f.today)).rejects.toBeInstanceOf(ForbiddenError);
    const planId = await addRamadanPlan(f.ctx, patientId, f.ramadan(diabetes), f.today);
    expect((await f.logs(assistant, patientId)).byPlan[diabetes]!.ramadan.current!.id).toBe(planId);
    await expect(markRamadanPlanInError(assistant, planId, "x")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getDiabetesLogs(medical(contextFor(f.ctx, "receptionist")), patientId, f.today, [{ carePlanId: diabetes, program: "type2_diabetes" }]))
      .rejects.toBeInstanceOf(ForbiddenError);
    const dentalOnly = { ...f.ctx, practiceSpecialties: ["dentistry" as const], activeSpecialty: "dentistry" as const,
      organization: { ...f.ctx.organization, practiceSpecialties: ["dentistry" as const] } };
    await expect(addEducationSession(dentalOnly, patientId, f.session(diabetes), f.today)).rejects.toBeInstanceOf(ForbiddenError);

    const other = await setup("Cabinet Diabète D");
    const foreign = await getDiabetesLogs(other.ctx, patientId, other.today, [{ carePlanId: diabetes, program: "type2_diabetes" }]);
    expect(foreign.byPlan[diabetes]).toMatchObject({ education: { sessionCount: 0 }, ramadan: { plans: [] } });
    await expect(addEducationSession(other.ctx, patientId, other.session(diabetes), other.today)).rejects.toMatchObject({ code: "carePlanUnavailable" });
    await expect(addRamadanPlan(other.ctx, patientId, other.ramadan(diabetes), other.today)).rejects.toMatchObject({ code: "carePlanUnavailable" });
    await expect(markEducationSessionInError(other.ctx, sessionId, "x")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expect(markRamadanPlanInError(other.ctx, planId, "x")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expectDbError(other.asStaff((tx) => tx.insert(educationSessions).values({
      organizationId: other.ctx.organizationId, patientId, carePlanId: diabetes, givenOn: other.today, topics: ["disease"],
      providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /follow-up patient does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(ramadanPlans).values({
      organizationId: f.ctx.organizationId, patientId, carePlanId: diabetes, hijriYear: f.year, discussedOn: f.today, riskCategory: "low",
      riskSource: "x", decision: "may_fast", providerId: f.providerId, createdByUserId: other.ctx.userId,
    })), /row-level security|does not belong to organization/);
    expect(await other.asStaff((tx) => tx.select({ id: educationSessions.id }).from(educationSessions).where(eq(educationSessions.id, sessionId)))).toEqual([]);
    expect(await other.asStaff((tx) => tx.select({ id: ramadanPlans.id }).from(ramadanPlans).where(eq(ramadanPlans.id, planId)))).toEqual([]);
  });
});
