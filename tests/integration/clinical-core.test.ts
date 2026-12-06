import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  changeChronicCare,
  changeProblemStatus,
  getClinicalCore,
  recordProblem,
  recordVital,
  startChronicCare,
} from "@/features/clinical-core/server";
import { createAppointment, getAgendaSetup } from "@/features/agenda/server";
import { createNote } from "@/features/notes/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { createPatient } from "@/features/patients/server";
import { addDays, todayInZone, zonedToUtc } from "@/lib/dates";
import { ForbiddenError } from "@/server/auth/context";
import { auditEvents, chronicCareEvents, clinicalNotes, encounters, patientProblemEvents, vitalObservations } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Amina", lastName: "Suivi", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string) {
  const ctx = await makeClinic(name);
  const created = await createPatient(ctx, patientInput, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("patient fixture failed");
  const support = await getProcedureEntrySupport(ctx);
  return { ctx, patientId: created.id, providerId: support.providers[0]!.id, today: todayInZone(ctx.organization.timezone) };
}

describe("shared clinical core", () => {
  it("records immutable vitals, derives BMI and keeps the measurement author", async () => {
    const f = await setup("Cabinet constantes");
    // Yesterday morning: "today 09:15" is still in the future when the suite runs before 09:15 in Algiers.
    const observedAt = zonedToUtc(addDays(f.today, -1), "09:15", f.ctx.organization.timezone);
    await recordVital(f.ctx, f.patientId, { kind: "height", value: 170, secondaryValue: null, unit: "cm", method: "Toise", observedAt, providerId: f.providerId });
    await recordVital(f.ctx, f.patientId, { kind: "weight", value: 68, secondaryValue: null, unit: "kg", method: "Balance", observedAt, providerId: f.providerId });
    await recordVital(f.ctx, f.patientId, { kind: "blood_pressure", value: 125, secondaryValue: 78, unit: "mmHg", method: "Bras droit", observedAt, providerId: f.providerId });

    const record = await getClinicalCore(f.ctx, f.patientId);
    expect(record.vitals).toHaveLength(3);
    expect(record.bmi).toBe(23.5);
    expect(record.vitals[0]).toMatchObject({ providerName: "Dr Test", enteredBy: null });
    const dbContext = { organizationId: f.ctx.organizationId, userId: f.ctx.userId, actorType: "staff" as const };
    await expectDbError(withDbContext(dbContext, (tx) => tx.update(vitalObservations).set({ value: "70" }).where(eq(vitalObservations.patientId, f.patientId))), /permission denied/);
    await expectDbError(withDbContext(dbContext, (tx) => tx.delete(vitalObservations).where(eq(vitalObservations.patientId, f.patientId))), /permission denied/);
  });

  it("resolves and reopens a problem through append-only events", async () => {
    const f = await setup("Cabinet problèmes");
    await recordProblem(f.ctx, f.patientId, { label: "Hypertension connue", diagnosisRole: "problem", onsetDate: f.today, note: null, providerId: f.providerId });
    let record = await getClinicalCore(f.ctx, f.patientId);
    const problemId = record.currentProblems[0]!.event.problemId;
    expect(record.currentProblems[0]!.event).toMatchObject({ clinicalStatus: "active", eventKind: "recorded" });

    await changeProblemStatus(f.ctx, problemId, "resolved", f.providerId);
    record = await getClinicalCore(f.ctx, f.patientId);
    expect(record.currentProblems[0]!.event).toMatchObject({ clinicalStatus: "resolved", eventKind: "resolved", resolvedDate: f.today });
    await expect(changeProblemStatus(f.ctx, problemId, "resolved", f.providerId)).rejects.toMatchObject({ code: "problemState" });
    await changeProblemStatus(f.ctx, problemId, "active", f.providerId);
    record = await getClinicalCore(f.ctx, f.patientId);
    expect(record.currentProblems[0]!.event).toMatchObject({ clinicalStatus: "active", eventKind: "reopened" });

    const dbContext = { organizationId: f.ctx.organizationId, userId: f.ctx.userId, actorType: "staff" as const };
    await expectDbError(withDbContext(dbContext, (tx) => tx.update(patientProblemEvents).set({ label: "Réécrit" }).where(eq(patientProblemEvents.problemId, problemId))), /permission denied/);
  });

  it("tracks chronic follow-up states and clinician-entered review dates", async () => {
    const f = await setup("Cabinet suivi chronique");
    await startChronicCare(f.ctx, f.patientId, { program: "type2_diabetes", customLabel: null, nextReviewDate: "2027-02-10", goals: "Objectif convenu", plan: "Contrôle biologique", providerId: f.providerId });
    let record = await getClinicalCore(f.ctx, f.patientId);
    const carePlanId = record.currentCarePlans[0]!.event.carePlanId;
    expect(record.currentCarePlans[0]!.event).toMatchObject({ status: "active", nextReviewDate: "2027-02-10" });
    await changeChronicCare(f.ctx, carePlanId, { status: "paused", nextReviewDate: null, goals: "Objectif convenu", plan: "Pause décidée", providerId: f.providerId });
    record = await getClinicalCore(f.ctx, f.patientId);
    expect(record.currentCarePlans[0]!.event).toMatchObject({ status: "paused", eventKind: "paused" });
    const dbContext = { organizationId: f.ctx.organizationId, userId: f.ctx.userId, actorType: "staff" as const };
    await expectDbError(withDbContext(dbContext, (tx) => tx.delete(chronicCareEvents).where(eq(chronicCareEvents.carePlanId, carePlanId))), /permission denied/);

    await changeChronicCare(f.ctx, carePlanId, { status: "active", nextReviewDate: "2027-03-01", goals: null, plan: null, providerId: f.providerId });
    expect((await getClinicalCore(f.ctx, f.patientId)).currentCarePlans[0]!.event).toMatchObject({ status: "active", eventKind: "resumed" });
    await changeChronicCare(f.ctx, carePlanId, { status: "completed", nextReviewDate: null, goals: null, plan: null, providerId: f.providerId });
    await expect(changeChronicCare(f.ctx, carePlanId, { status: "active", nextReviewDate: null, goals: null, plan: null, providerId: f.providerId }))
      .rejects.toMatchObject({ code: "carePlanClosed" });
  });

  it("joins what is recorded during a visit to that appointment's single encounter", async () => {
    const f = await setup("Cabinet consultation du jour");
    const agenda = await getAgendaSetup(f.ctx);
    const date = addDays(f.today, 1);
    const book = (time: string) => createAppointment(f.ctx, {
      patientId: f.patientId, providerId: agenda.providers[0]!.id, chairId: agenda.chairs[0]!.id, appointmentTypeId: agenda.types[0]!.id,
      date, time, durationMin: 30, notes: null, outsideHoursOverride: true,
    });
    const appointmentId = await book("10:00");
    await recordVital(f.ctx, f.patientId, { kind: "heart_rate", value: 72, secondaryValue: null, unit: "bpm", method: null, observedAt: new Date(), providerId: f.providerId, appointmentId });
    await recordProblem(f.ctx, f.patientId, { label: "Céphalées", diagnosisRole: "primary", onsetDate: null, note: null, providerId: f.providerId, appointmentId });
    const noteId = await createNote(f.ctx, f.patientId, { kind: "consultation", serviceDate: f.today, providerId: f.providerId, templateId: null, appointmentId });
    // Entered from the patient file, outside a visit: no encounter.
    await recordVital(f.ctx, f.patientId, { kind: "weight", value: 61, secondaryValue: null, unit: "kg", method: null, observedAt: new Date(), providerId: f.providerId });

    const system = { organizationId: f.ctx.organizationId, actorType: "system" as const };
    const visit = await withDbContext(system, (tx) => tx.select().from(encounters).where(eq(encounters.appointmentId, appointmentId)));
    expect(visit).toHaveLength(1);
    expect(visit[0]).toMatchObject({ patientId: f.patientId, status: "open", serviceDate: date, primaryProviderId: agenda.providers[0]!.id });
    const linked = await withDbContext(system, async (tx) => ({
      vitals: await tx.select({ kind: vitalObservations.kind, encounterId: vitalObservations.encounterId }).from(vitalObservations).where(eq(vitalObservations.patientId, f.patientId)),
      problems: await tx.select({ encounterId: patientProblemEvents.encounterId }).from(patientProblemEvents).where(eq(patientProblemEvents.patientId, f.patientId)),
      notes: await tx.select({ encounterId: clinicalNotes.encounterId }).from(clinicalNotes).where(eq(clinicalNotes.id, noteId)),
      opened: await tx.select({ id: auditEvents.id }).from(auditEvents).where(and(eq(auditEvents.action, "encounter.opened"), eq(auditEvents.entityId, visit[0]!.id))),
    }));
    expect(linked.vitals.find((v) => v.kind === "heart_rate")?.encounterId).toBe(visit[0]!.id);
    expect(linked.vitals.find((v) => v.kind === "weight")?.encounterId).toBeNull();
    expect(linked.problems.map((p) => p.encounterId)).toEqual([visit[0]!.id]);
    expect(linked.notes.map((n) => n.encounterId)).toEqual([visit[0]!.id]);
    expect(linked.opened).toHaveLength(1);

    // Another patient's appointment is refused by the services and by the database.
    const other = await createPatient(f.ctx, { ...patientInput, firstName: "Yacine" }, { confirmNotDuplicate: true });
    if (other.status !== "created") throw new Error("patient fixture failed");
    await expect(recordVital(f.ctx, other.id, { kind: "heart_rate", value: 80, secondaryValue: null, unit: "bpm", method: null, observedAt: new Date(), providerId: f.providerId, appointmentId }))
      .rejects.toMatchObject({ code: "appointmentUnavailable" });
    await expect(createNote(f.ctx, other.id, { kind: "consultation", serviceDate: f.today, providerId: f.providerId, templateId: null, appointmentId }))
      .rejects.toMatchObject({ code: "appointmentUnavailable" });
    const second = await book("11:00");
    await expectDbError(withDbContext(system, (tx) => tx.insert(encounters).values({
      organizationId: f.ctx.organizationId, patientId: other.id, appointmentId: second, branchId: visit[0]!.branchId,
      primaryProviderId: f.providerId, serviceDate: date, status: "open", createdByUserId: f.ctx.userId,
    })), /encounter appointment does not match patient/);
  });

  it("denies cross-tenant records and roles without clinical permission", async () => {
    const first = await setup("Cabinet clinique A");
    const second = await setup("Cabinet clinique B");
    await expect(recordVital(second.ctx, first.patientId, { kind: "heart_rate", value: 70, secondaryValue: null, unit: "bpm", method: null, observedAt: new Date(), providerId: second.providerId })).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(getClinicalCore(second.ctx, first.patientId)).resolves.toMatchObject({ vitals: [], currentProblems: [], currentCarePlans: [] });
    await expect(getClinicalCore(contextFor(first.ctx, "accountant"), first.patientId)).rejects.toBeInstanceOf(ForbiddenError);
    await expectDbError(withDbContext({ organizationId: second.ctx.organizationId, userId: second.ctx.userId, actorType: "staff" }, (tx) => tx.insert(vitalObservations).values({
      organizationId: first.ctx.organizationId, patientId: first.patientId, kind: "heart_rate", value: "70", unit: "bpm", observedAt: new Date(), providerId: first.providerId, createdByUserId: second.ctx.userId,
    })), /row-level security|clinical patient does not belong/);
  });
});
