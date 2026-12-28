import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { changeChronicCare, getClinicalCore, startChronicCare } from "@/features/clinical-core/server";
import { createPatient, listProviders } from "@/features/patients/server";
import { addDays, addMonths, todayInZone } from "@/lib/dates";
import type { PracticeSpecialty } from "@/lib/practice-specialties";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, monitoringChecks, monitoringRecords, organizations, roles } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { registerClinic } from "@/server/services/onboarding";
import {
  addMonitoringCheck, changeMonitoringInterval, listDueChecks, listPatientMonitoring, markMonitoringRecordInError,
  recordMonitoringCheck, stopMonitoringCheck,
} from "@/specialties/general_medicine/server/monitoring";
import type { MonitoringCheckInput } from "@/specialties/general_medicine/schemas/monitoring";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Karim", lastName: "Suivi", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

const medical = (ctx: ClinicContext, specialties: PracticeSpecialty[] = ["general_medicine"]): ClinicContext => ({
  ...ctx, practiceSpecialties: specialties, activeSpecialty: specialties[0]!,
  organization: { ...ctx.organization, practiceSpecialties: specialties },
});

async function setup(name: string) {
  const { userId, organizationId } = await registerClinic({
    clinicName: name, kind: "solo", ownerFullName: "Dr Test", email: `owner-${randomUUID()}@example.test`,
    password: "correct-horse-battery", ownerIsDentist: true, locale: "fr", practiceSpecialties: ["general_medicine"],
  });
  const base = medical(contextFor({ userId, organizationId, name }, "owner"));
  // The owner is the clinic's practitioner: a real membership.
  const ctx: ClinicContext = { ...base, membershipId: (await listProviders(base))[0]!.id };
  const newPatient = async (lastName: string) => {
    const created = await createPatient(ctx, { ...patientInput, lastName }, { confirmNotDuplicate: true });
    if (created.status !== "created") throw new Error("patient fixture failed");
    return created.id;
  };
  const patientId = await newPatient("Suivi");
  const newPlan = async (forPatient: string, program: "type2_diabetes" | "hypertension" = "type2_diabetes") => {
    await startChronicCare(ctx, forPatient, { program, customLabel: null, nextReviewDate: null, goals: null, plan: null, providerId: ctx.membershipId });
    const plans = (await getClinicalCore(ctx, forPatient)).currentCarePlans;
    return plans.find((row) => row.event.program === program)!.event.carePlanId;
  };
  const carePlanId = await newPlan(patientId);
  const today = todayInZone(ctx.organization.timezone);
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" }, fn);
  const check = (over: Partial<MonitoringCheckInput> = {}): MonitoringCheckInput => ({
    carePlanId, code: "hba1c", customLabel: null, intervalMonths: 3, startedOn: today, providerId: ctx.membershipId, ...over,
  });
  return { ctx, patientId, carePlanId, providerId: ctx.membershipId, today, asStaff, check, newPatient, newPlan };
}

describe("general medicine scheduled checks", () => {
  it("schedules checks on a plan, dates them from the last record, and never rewrites a record", async () => {
    const f = await setup("Cabinet Médecine A");
    let [plan] = await listPatientMonitoring(f.ctx, f.patientId, f.today);
    expect(plan).toMatchObject({ carePlanId: f.carePlanId, program: "type2_diabetes", status: "active", checks: [] });
    expect(plan!.suggestions).toEqual(["hba1c", "foot_exam", "eye_exam", "creatinine_egfr", "urine_albumin", "lipid_panel"]);

    const hba1c = await addMonitoringCheck(f.ctx, f.patientId, f.check({ startedOn: addMonths(f.today, -6) }), f.today);
    const foot = await addMonitoringCheck(f.ctx, f.patientId, f.check({ code: "foot_exam", intervalMonths: 12, startedOn: addDays(f.today, 10) }), f.today);
    await addMonitoringCheck(f.ctx, f.patientId, f.check({ code: "eye_exam", intervalMonths: 12, startedOn: addMonths(f.today, 3) }), f.today);
    await expect(addMonitoringCheck(f.ctx, f.patientId, f.check(), f.today)).rejects.toMatchObject({ code: "alreadyScheduled" });
    // Checks outside the list can be several, each with its own name.
    await addMonitoringCheck(f.ctx, f.patientId, f.check({ code: "other", customLabel: "Holter", intervalMonths: 24 }), f.today);
    await addMonitoringCheck(f.ctx, f.patientId, f.check({ code: "other", customLabel: "Audiogramme", intervalMonths: 24, startedOn: addMonths(f.today, 2) }), f.today);
    await expect(addMonitoringCheck(f.ctx, f.patientId, f.check({ code: "tsh", startedOn: addMonths(f.today, 61) }), f.today)).rejects.toMatchObject({ code: "dateOutOfRange" });

    [plan] = await listPatientMonitoring(f.ctx, f.patientId, f.today);
    expect(plan!.checks.map((c) => [c.code, c.dueOn, c.state])).toEqual([
      ["hba1c", addMonths(f.today, -6), "late"],
      ["other", f.today, "due_soon"],
      ["foot_exam", addDays(f.today, 10), "due_soon"],
      ["other", addMonths(f.today, 2), "ok"],
      ["eye_exam", addMonths(f.today, 3), "ok"],
    ]);
    expect(plan!.suggestions).toEqual(["creatinine_egfr", "urine_albumin", "lipid_panel"]);

    // Done ten days ago: the next HbA1c is three months later.
    await recordMonitoringCheck(f.ctx, hba1c, { doneOn: addDays(f.today, -10), result: "7,2 %", providerId: f.providerId }, f.today);
    await expect(recordMonitoringCheck(f.ctx, hba1c, { doneOn: addDays(f.today, 1), result: null, providerId: f.providerId }, f.today))
      .rejects.toMatchObject({ code: "futureDate" });
    let checkView = (await listPatientMonitoring(f.ctx, f.patientId, f.today))[0]!.checks.find((c) => c.id === hba1c)!;
    expect(checkView).toMatchObject({ lastDoneOn: addDays(f.today, -10), dueOn: addMonths(addDays(f.today, -10), 3), state: "ok", recordCount: 1 });
    expect(checkView.records[0]).toMatchObject({ result: "7,2 %", enteredInError: false });

    // A wrong record is marked, keeps its trace and stops counting.
    const recordId = checkView.records[0]!.id;
    await markMonitoringRecordInError(f.ctx, recordId, "Autre patient");
    await expect(markMonitoringRecordInError(f.ctx, recordId, "encore")).rejects.toMatchObject({ code: "recordUnavailable" });
    checkView = (await listPatientMonitoring(f.ctx, f.patientId, f.today))[0]!.checks.find((c) => c.id === hba1c)!;
    expect(checkView).toMatchObject({ lastDoneOn: null, state: "late", recordCount: 1 });
    expect(checkView.records[0]).toMatchObject({ enteredInError: true, errorReason: "Autre patient" });
    await expectDbError(f.asStaff((tx) => tx.update(monitoringRecords).set({ result: "6,5 %" }).where(eq(monitoringRecords.id, recordId))), /monitoring record cannot change/);
    await expectDbError(f.asStaff((tx) => tx.update(monitoringRecords).set({ enteredInError: false, errorReason: null }).where(eq(monitoringRecords.id, recordId))), /monitoring record cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(monitoringRecords).where(eq(monitoringRecords.id, recordId))), /permission denied/);
    await expectDbError(f.asStaff((tx) => tx.delete(monitoringChecks).where(eq(monitoringChecks.id, hba1c))), /permission denied/);
    await expectDbError(f.asStaff((tx) => tx.update(monitoringChecks).set({ patientId: randomUUID() }).where(eq(monitoringChecks.id, hba1c))), /monitoring check owner cannot change/);

    await changeMonitoringInterval(f.ctx, hba1c, 6);
    await expect(changeMonitoringInterval(f.ctx, hba1c, 6)).rejects.toMatchObject({ code: "sameInterval" });

    // The worklist: late and due within 30 days, soonest first.
    const due = await listDueChecks(f.ctx, { today: f.today });
    expect(due.rows.map((row) => [row.code, row.state])).toEqual([["hba1c", "late"], ["other", "due_soon"], ["foot_exam", "due_soon"]]);
    expect(due.rows[0]).toMatchObject({ patientId: f.patientId, program: "type2_diabetes", intervalMonths: 6, lastDoneOn: null });
    expect((await listDueChecks(f.ctx, { today: f.today, lateOnly: true })).rows.map((row) => row.checkId)).toEqual([hba1c]);
    expect((await listDueChecks(f.ctx, { today: f.today, providerId: randomUUID() })).rows).toEqual([]);

    // Stopped: out of the plan and the worklist, records kept; scheduling it again starts a new check.
    await stopMonitoringCheck(f.ctx, foot);
    await expect(recordMonitoringCheck(f.ctx, foot, { doneOn: f.today, result: null, providerId: f.providerId }, f.today)).rejects.toMatchObject({ code: "checkStopped" });
    await expect(stopMonitoringCheck(f.ctx, foot)).rejects.toMatchObject({ code: "checkStopped" });
    await expectDbError(f.asStaff((tx) => tx.insert(monitoringRecords).values({
      organizationId: f.ctx.organizationId, checkId: foot, doneOn: f.today, providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /monitoring check is stopped/);
    await expectDbError(f.asStaff((tx) => tx.update(monitoringChecks).set({ intervalMonths: 6 }).where(eq(monitoringChecks.id, foot))), /stopped monitoring check cannot change/);
    [plan] = await listPatientMonitoring(f.ctx, f.patientId, f.today);
    expect(plan!.checks.map((c) => c.id)).not.toContain(foot);
    expect(plan!.suggestions).toContain("foot_exam");
    await addMonitoringCheck(f.ctx, f.patientId, f.check({ code: "foot_exam", intervalMonths: 12 }), f.today);

    // A paused plan stays in the file but leaves the worklist; a completed plan takes no more checks.
    await changeChronicCare(f.ctx, f.carePlanId, { status: "paused", nextReviewDate: null, goals: null, plan: null, providerId: f.providerId });
    expect((await listDueChecks(f.ctx, { today: f.today })).rows).toEqual([]);
    expect((await listPatientMonitoring(f.ctx, f.patientId, f.today))[0]!.status).toBe("paused");
    await recordMonitoringCheck(f.ctx, hba1c, { doneOn: f.today, result: null, providerId: f.providerId }, f.today);
    await changeChronicCare(f.ctx, f.carePlanId, { status: "completed", nextReviewDate: null, goals: null, plan: null, providerId: f.providerId });
    expect(await listPatientMonitoring(f.ctx, f.patientId, f.today)).toEqual([]);
    await expect(addMonitoringCheck(f.ctx, f.patientId, f.check({ code: "lipid_panel" }), f.today)).rejects.toMatchObject({ code: "carePlanClosed" });
    await expect(recordMonitoringCheck(f.ctx, hba1c, { doneOn: f.today, result: null, providerId: f.providerId }, f.today)).rejects.toMatchObject({ code: "carePlanClosed" });

    const audits = await f.asStaff((tx) => tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents)
      .where(and(eq(auditEvents.organizationId, f.ctx.organizationId), eq(auditEvents.patientId, f.patientId))));
    for (const action of ["general_medicine.check_added", "general_medicine.check_interval_changed", "general_medicine.check_stopped",
      "general_medicine.check_recorded", "general_medicine.record_entered_in_error"]) {
      expect(audits.map((a) => a.action)).toContain(action);
    }
    // No result or reason in the audit trail.
    expect(JSON.stringify(audits.map((a) => a.metadata))).not.toMatch(/7,2|Autre patient/);
  });

  it("follows the medical roles and the clinic's specialty, and keeps every clinic's checks apart", async () => {
    const f = await setup("Cabinet Médecine B");
    const [practitionerRole] = await f.asStaff((tx) => tx.select({ permissions: roles.permissions }).from(roles).where(eq(roles.key, "practitioner")));
    expect(practitionerRole!.permissions).toEqual(expect.arrayContaining(["general_medicine.read", "general_medicine.record", "general_medicine.sign"]));

    const assistant = { ...medical(contextFor(f.ctx, "clinical_assistant")), membershipId: f.providerId };
    const id = await addMonitoringCheck(assistant, f.patientId, f.check(), f.today);
    await recordMonitoringCheck(assistant, id, { doneOn: f.today, result: null, providerId: f.providerId }, f.today);
    await expect(listPatientMonitoring(medical(contextFor(f.ctx, "receptionist")), f.patientId, f.today)).rejects.toBeInstanceOf(ForbiddenError);
    // A clinic without general medicine has no access to the module, whatever the role.
    const dentalOnly = { ...f.ctx, practiceSpecialties: ["dentistry" as const], organization: { ...f.ctx.organization, practiceSpecialties: ["dentistry" as const] } };
    await expect(listDueChecks(dentalOnly, { today: f.today })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPatientMonitoring(await makeClinic("Cabinet Dentaire Seul"), f.patientId, f.today)).rejects.toBeInstanceOf(ForbiddenError);

    // Another patient's plan, even in the same clinic, is refused by the service and the database.
    const otherPatient = await f.newPatient("Autre");
    await expect(addMonitoringCheck(f.ctx, otherPatient, f.check(), f.today)).rejects.toMatchObject({ code: "carePlanUnavailable" });
    await expectDbError(f.asStaff((tx) => tx.insert(monitoringChecks).values({
      organizationId: f.ctx.organizationId, patientId: otherPatient, carePlanId: f.carePlanId, code: "tsh", intervalMonths: 12,
      startedOn: f.today, providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /monitoring check care plan does not belong to the patient/);
    await expectDbError(f.asStaff((tx) => tx.insert(monitoringChecks).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, carePlanId: f.carePlanId, code: "tsh", intervalMonths: 12,
      startedOn: f.today, providerId: f.providerId, createdByUserId: f.ctx.userId, status: "stopped", stoppedAt: new Date(), stoppedByUserId: f.ctx.userId,
    })), /monitoring check starts active/);
    await expectDbError(f.asStaff((tx) => tx.insert(monitoringChecks).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, carePlanId: f.carePlanId, code: "other", intervalMonths: 12,
      startedOn: f.today, providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /general_medicine_monitoring_checks_label_ck/);

    const other = await setup("Cabinet Médecine C");
    expect(await listPatientMonitoring(other.ctx, f.patientId, other.today)).toEqual([]);
    expect((await listDueChecks(other.ctx, { today: other.today })).rows).toEqual([]);
    await expect(addMonitoringCheck(other.ctx, f.patientId, f.check({ providerId: other.providerId }), other.today)).rejects.toMatchObject({ code: "carePlanUnavailable" });
    await expect(recordMonitoringCheck(other.ctx, id, { doneOn: other.today, result: null, providerId: other.providerId }, other.today)).rejects.toMatchObject({ code: "checkUnavailable" });
    await expect(stopMonitoringCheck(other.ctx, id)).rejects.toMatchObject({ code: "checkUnavailable" });
    await expectDbError(other.asStaff((tx) => tx.insert(monitoringChecks).values({
      organizationId: other.ctx.organizationId, patientId: f.patientId, carePlanId: f.carePlanId, code: "tsh", intervalMonths: 12,
      startedOn: other.today, providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /monitoring check patient does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(monitoringChecks).values({
      organizationId: other.ctx.organizationId, patientId: other.patientId, carePlanId: f.carePlanId, code: "tsh", intervalMonths: 12,
      startedOn: other.today, providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /monitoring check care plan does not belong to the patient/);
    await expectDbError(f.asStaff((tx) => tx.insert(monitoringChecks).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, carePlanId: f.carePlanId, code: "tsh", intervalMonths: 12,
      startedOn: f.today, providerId: other.providerId, createdByUserId: f.ctx.userId,
    })), /monitoring check practitioner does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(monitoringRecords).values({
      organizationId: other.ctx.organizationId, checkId: id, doneOn: other.today, providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /monitoring check does not belong to organization/);
    await expectDbError(f.asStaff((tx) => tx.insert(monitoringRecords).values({
      organizationId: f.ctx.organizationId, checkId: id, doneOn: f.today, providerId: other.providerId, createdByUserId: f.ctx.userId,
    })), /monitoring record practitioner does not belong to organization/);

    // Without general medicine the database hides the module's rows.
    await f.asStaff((tx) => tx.update(organizations).set({ practiceSpecialties: ["dentistry"] }).where(eq(organizations.id, f.ctx.organizationId)));
    expect(await f.asStaff((tx) => tx.select().from(monitoringChecks))).toEqual([]);
    expect(await f.asStaff((tx) => tx.select().from(monitoringRecords))).toEqual([]);
  });
});
