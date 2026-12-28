import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { changeChronicCare, getClinicalCore, recordVital, startChronicCare } from "@/features/clinical-core/server";
import type { ChronicProgram } from "@/features/clinical-core/model";
import { recordResult } from "@/features/diagnostics/server";
import { createPatient, listProviders } from "@/features/patients/server";
import { addDays, addMonths, todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, followUpTargets, homeBpReadings, homeBpSeries, inrEntries, organizations } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { registerClinic } from "@/server/services/onboarding";
import type { HomeBpSeriesInput, InrEntryInput, TargetInput } from "@/specialties/general_medicine/schemas/follow-up";
import { addMonitoringCheck, recordMonitoringCheck } from "@/specialties/general_medicine/server/monitoring";
import {
  addHomeBpSeries, addInrEntry, endTarget, getPatientFollowUp, listDueInr, markHomeBpSeriesInError, markInrEntryInError, setTarget,
} from "@/specialties/general_medicine/server/follow-up";
import { contextFor, expectDbError } from "../support/factories";

const patientInput = {
  firstName: "Nadia", lastName: "Cible", firstNameAr: null, lastNameAr: null,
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
  const newPatient = async (lastName: string) => {
    const created = await createPatient(ctx, { ...patientInput, lastName }, { confirmNotDuplicate: true });
    if (created.status !== "created") throw new Error("patient fixture failed");
    return created.id;
  };
  const patientId = await newPatient("Cible");
  const newPlan = async (forPatient: string, program: ChronicProgram) => {
    await startChronicCare(ctx, forPatient, { program, customLabel: null, nextReviewDate: null, goals: null, plan: null, providerId });
    return (await getClinicalCore(ctx, forPatient)).currentCarePlans.find((row) => row.event.program === program)!.event.carePlanId;
  };
  const today = todayInZone(ctx.organization.timezone);
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" }, fn);
  const target = (carePlanId: string, measure: TargetInput["measure"], bounds: Partial<TargetInput>): TargetInput => ({
    carePlanId, measure, low: null, high: null, diastolicHigh: null, providerId, ...bounds,
  });
  const series = (readings: Array<[string, number, number, number | null]>): HomeBpSeriesInput => ({
    readings: readings.map(([measuredOn, systolic, diastolic, pulse]) => ({ measuredOn, period: "morning" as const, systolic, diastolic, pulse })),
    note: null,
    providerId,
  });
  const inr = (carePlanId: string, over: Partial<InrEntryInput>): InrEntryInput => ({
    carePlanId, measuredOn: today, inr: 2.5, dose: null, nextInrOn: null, providerId, ...over,
  });
  return { ctx, patientId, providerId, today, asStaff, newPatient, newPlan, target, series, inr };
}

describe("general medicine targets, home blood pressure and INR log", () => {
  it("compares the last values with targets set by the clinician and keeps every target, series and INR", async () => {
    const f = await setup("Cabinet Cibles A");
    const hypertension = await f.newPlan(f.patientId, "hypertension");
    const diabetes = await f.newPlan(f.patientId, "type2_diabetes");
    const anticoagulation = await f.newPlan(f.patientId, "anticoagulation");

    let followUp = await getPatientFollowUp(f.ctx, f.patientId, f.today);
    const byPlan = (id: string) => followUp.plans.find((plan) => plan.carePlanId === id)!;
    expect(byPlan(hypertension)).toMatchObject({ targets: [], targetSuggestions: ["office_bp", "home_bp"], inr: null });
    expect(byPlan(diabetes).targetSuggestions).toEqual(["hba1c", "office_bp", "ldl"]);
    expect(byPlan(anticoagulation).inr).toEqual({ entries: [], entryCount: 0, last: null, nextState: null });
    // A hypertension plan shows the home card before any series.
    expect(followUp.homeBp).toMatchObject({ series: [], last: null, target: null, state: null });

    await setTarget(f.ctx, f.patientId, f.target(hypertension, "office_bp", { high: 140, diastolicHigh: 90 }));
    await setTarget(f.ctx, f.patientId, f.target(hypertension, "home_bp", { high: 135, diastolicHigh: 85 }));
    const hba1cTarget = await setTarget(f.ctx, f.patientId, f.target(diabetes, "hba1c", { high: 7 }));
    await setTarget(f.ctx, f.patientId, f.target(diabetes, "ldl", { high: 1 }));
    await setTarget(f.ctx, f.patientId, f.target(anticoagulation, "inr", { low: 2, high: 3 }));
    await expect(setTarget(f.ctx, f.patientId, f.target(diabetes, "hba1c", { high: 7 }))).rejects.toMatchObject({ code: "sameTarget" });

    // Values from the core: office pressure, laboratory reports (one in another unit).
    await recordVital(f.ctx, f.patientId, {
      kind: "blood_pressure", value: 152, secondaryValue: 94, unit: "mmHg", method: null, observedAt: new Date(), providerId: f.providerId,
    });
    await recordResult(f.ctx, f.patientId, {
      kind: "laboratory", title: "Bilan", reportedOn: addDays(f.today, -3), collectedOn: addDays(f.today, -4),
      values: [{ analyteCode: "hba1c", analyte: "HbA1c", value: "7,2", unit: "%" }, { analyteCode: "ldl", analyte: "LDL", value: "2,6", unit: "mmol/L" }],
    });
    await recordResult(f.ctx, f.patientId, {
      kind: "laboratory", title: "Ancien bilan", reportedOn: addDays(f.today, -40), values: [{ analyteCode: "hba1c", analyte: "HbA1c", value: "6,4", unit: "%" }],
    });

    // Home series: means rounded, the newest readings win whatever the order they were typed in.
    await addHomeBpSeries(f.ctx, f.patientId, f.series([[addDays(f.today, -2), 134, 84, 70], [addDays(f.today, -1), 133, 83, null]]), f.today);
    await addHomeBpSeries(f.ctx, f.patientId, f.series([[addDays(f.today, -20), 150, 95, 80]]), f.today);
    await expect(addHomeBpSeries(f.ctx, f.patientId, f.series([[f.today, 130, 80, null], [addDays(f.today, 1), 130, 80, null]]), f.today))
      .rejects.toMatchObject({ code: "futureDate", field: "readings.1.measuredOn" });
    await expect(addHomeBpSeries(f.ctx, f.patientId, f.series([[addMonths(f.today, -25), 130, 80, null]]), f.today))
      .rejects.toMatchObject({ code: "dateOutOfRange", field: "readings.0.measuredOn" });

    // INR: the range in force is kept on each entry; the next date comes from the latest valid entry.
    const firstInr = await addInrEntry(f.ctx, f.patientId, f.inr(anticoagulation, { measuredOn: addDays(f.today, -14), inr: 1.8, nextInrOn: addDays(f.today, -7) }), f.today);
    const secondInr = await addInrEntry(f.ctx, f.patientId, f.inr(anticoagulation, {
      measuredOn: addDays(f.today, -2), inr: 2.4, dose: "1 cp le soir", nextInrOn: addDays(f.today, 12),
    }), f.today);
    await expect(addInrEntry(f.ctx, f.patientId, f.inr(anticoagulation, { measuredOn: addDays(f.today, 1) }), f.today))
      .rejects.toMatchObject({ code: "futureDate", field: "measuredOn" });
    await expect(addInrEntry(f.ctx, f.patientId, f.inr(anticoagulation, { nextInrOn: addMonths(f.today, 7) }), f.today))
      .rejects.toMatchObject({ code: "dateOutOfRange", field: "nextInrOn" });

    followUp = await getPatientFollowUp(f.ctx, f.patientId, f.today);
    const state = (planId: string, measure: string) => byPlan(planId).targets.find((t) => t.measure === measure)!;
    expect(state(hypertension, "office_bp")).toMatchObject({ bounds: { low: null, high: 140, diastolicHigh: 90 }, last: { value: 152, secondary: 94, source: "vital" }, state: "above" });
    expect(state(hypertension, "home_bp")).toMatchObject({ last: { value: 134, secondary: 84, on: addDays(f.today, -1), source: "home_series" }, state: "in_target" });
    expect(state(diabetes, "hba1c")).toMatchObject({ last: { value: 7.2, unit: "%", on: addDays(f.today, -4), source: "lab" }, state: "above" });
    expect(state(diabetes, "ldl")).toMatchObject({ last: { value: 2.6, unit: "mmol/L" }, state: "not_comparable" });
    expect(state(anticoagulation, "inr")).toMatchObject({ last: { value: 2.4, source: "inr_log" }, state: "in_target" });
    expect(byPlan(hypertension).targetSuggestions).toEqual([]);
    expect(byPlan(diabetes).targetSuggestions).toEqual(["office_bp"]);
    expect(followUp.homeBp).toMatchObject({
      seriesCount: 2, last: { summary: { systolic: 134, diastolic: 84, pulse: 70, count: 2, from: addDays(f.today, -2), to: addDays(f.today, -1) } },
      target: { carePlanId: hypertension, program: "hypertension", bounds: { high: 135, diastolicHigh: 85 } }, state: "in_target",
    });
    expect(followUp.homeBp!.series.map((s) => s.summary.count)).toEqual([2, 1]);
    const inrView = byPlan(anticoagulation).inr!;
    expect(inrView).toMatchObject({ entryCount: 2, nextState: "due_soon", last: { id: secondInr, inr: 2.4, dose: "1 cp le soir", targetLow: 2, targetHigh: 3, against: "in_target" } });
    expect(inrView.entries.find((e) => e.id === firstInr)).toMatchObject({ inr: 1.8, against: "below" });

    // The worklist takes the latest entry's next date.
    let due = await listDueInr(f.ctx, { today: f.today });
    expect(due.rows).toEqual([expect.objectContaining({ entryId: secondInr, patientId: f.patientId, program: "anticoagulation", lastInr: 2.4, dueOn: addDays(f.today, 12), state: "due_soon" })]);
    expect((await listDueInr(f.ctx, { today: f.today, lateOnly: true })).rows).toEqual([]);
    // Marked in error, the previous entry is the one in force again: its next date is late.
    await markInrEntryInError(f.ctx, secondInr, "Valeur d’un autre patient");
    await expect(markInrEntryInError(f.ctx, secondInr, "encore")).rejects.toMatchObject({ code: "entryUnavailable" });
    due = await listDueInr(f.ctx, { today: f.today, lateOnly: true });
    expect(due.rows.map((row) => [row.entryId, row.state])).toEqual([[firstInr, "late"]]);
    expect((await listDueInr(f.ctx, { today: f.today, providerId: randomUUID() })).rows).toEqual([]);

    // A target is changed by a new one; the old one is ended and kept.
    const newHba1c = await setTarget(f.ctx, f.patientId, f.target(diabetes, "hba1c", { high: 7.5 }));
    const hba1cRows = await f.asStaff((tx) => tx.select().from(followUpTargets).where(and(eq(followUpTargets.carePlanId, diabetes), eq(followUpTargets.measure, "hba1c"))));
    expect(hba1cRows.map((row) => [row.id, row.status, row.highValue])).toEqual(expect.arrayContaining([[hba1cTarget, "ended", "7.00"], [newHba1c, "active", "7.50"]]));
    expect(state(diabetes, "hba1c").id).toBe(hba1cTarget);
    expect((await getPatientFollowUp(f.ctx, f.patientId, f.today)).plans.find((p) => p.carePlanId === diabetes)!.targets.find((t) => t.measure === "hba1c"))
      .toMatchObject({ id: newHba1c, state: "in_target" });
    // A check noted done with a plain number counts when it is newer than the laboratory value; text does not.
    const check = await addMonitoringCheck(f.ctx, f.patientId, {
      carePlanId: diabetes, code: "hba1c", customLabel: null, intervalMonths: 3, startedOn: f.today, providerId: f.providerId,
    }, f.today);
    await recordMonitoringCheck(f.ctx, check, { doneOn: addDays(f.today, -1), result: "8,1 %", providerId: f.providerId }, f.today);
    await recordMonitoringCheck(f.ctx, check, { doneOn: f.today, result: "faite en ville", providerId: f.providerId }, f.today);
    expect((await getPatientFollowUp(f.ctx, f.patientId, f.today)).plans.find((p) => p.carePlanId === diabetes)!.targets.find((t) => t.measure === "hba1c"))
      .toMatchObject({ last: { value: 8.1, unit: "%", on: addDays(f.today, -1), source: "check" }, state: "above" });
    await endTarget(f.ctx, newHba1c);
    await expect(endTarget(f.ctx, newHba1c)).rejects.toMatchObject({ code: "targetUnavailable" });

    // Home series marked in error stop counting.
    const [latestSeries] = followUp.homeBp!.series;
    await markHomeBpSeriesInError(f.ctx, latestSeries!.id, "Appareil défectueux");
    followUp = await getPatientFollowUp(f.ctx, f.patientId, f.today);
    expect(followUp.homeBp).toMatchObject({ last: { summary: { systolic: 150 } }, state: "above" });
    expect(followUp.homeBp!.series[0]).toMatchObject({ enteredInError: true, errorReason: "Appareil défectueux" });

    // Nothing is rewritten or deleted, and readings only come with their series.
    await expectDbError(f.asStaff((tx) => tx.update(followUpTargets).set({ highValue: "8" }).where(eq(followUpTargets.id, hba1cTarget))), /follow-up target cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(followUpTargets).where(eq(followUpTargets.id, hba1cTarget))), /permission denied/);
    await expectDbError(f.asStaff((tx) => tx.update(inrEntries).set({ inr: "2.0" }).where(eq(inrEntries.id, firstInr))), /follow-up entry cannot change/);
    await expectDbError(f.asStaff((tx) => tx.update(inrEntries).set({ enteredInError: false, errorReason: null }).where(eq(inrEntries.id, secondInr))), /follow-up entry cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(inrEntries).where(eq(inrEntries.id, firstInr))), /permission denied/);
    await expectDbError(f.asStaff((tx) => tx.update(homeBpSeries).set({ note: "x" }).where(eq(homeBpSeries.id, latestSeries!.id))), /follow-up entry cannot change/);
    await expectDbError(f.asStaff((tx) => tx.update(homeBpReadings).set({ systolic: 120 }).where(eq(homeBpReadings.seriesId, latestSeries!.id))), /permission denied/);
    await expectDbError(f.asStaff((tx) => tx.delete(homeBpReadings).where(eq(homeBpReadings.seriesId, latestSeries!.id))), /permission denied/);
    const older = followUp.homeBp!.series[1]!.id;
    await expectDbError(f.asStaff((tx) => tx.insert(homeBpReadings).values({
      organizationId: f.ctx.organizationId, seriesId: older, position: 9, measuredOn: f.today, period: "evening", systolic: 120, diastolic: 80,
    })), /home blood-pressure readings are added with their series/);
    await expectDbError(f.asStaff((tx) => tx.insert(followUpTargets).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, carePlanId: diabetes, measure: "tsh", lowValue: "3", highValue: "1",
      providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /general_medicine_targets_bounds_ck/);

    // A paused plan leaves the INR worklist; a completed plan takes no more targets or INR.
    await changeChronicCare(f.ctx, anticoagulation, { status: "paused", nextReviewDate: null, goals: null, plan: null, providerId: f.providerId });
    expect((await listDueInr(f.ctx, { today: f.today })).rows).toEqual([]);
    await changeChronicCare(f.ctx, anticoagulation, { status: "completed", nextReviewDate: null, goals: null, plan: null, providerId: f.providerId });
    await expect(addInrEntry(f.ctx, f.patientId, f.inr(anticoagulation, {}), f.today)).rejects.toMatchObject({ code: "carePlanClosed" });
    await expect(setTarget(f.ctx, f.patientId, f.target(anticoagulation, "inr", { low: 2.5, high: 3.5 }))).rejects.toMatchObject({ code: "carePlanClosed" });

    const audits = await f.asStaff((tx) => tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents)
      .where(and(eq(auditEvents.organizationId, f.ctx.organizationId), eq(auditEvents.patientId, f.patientId))));
    for (const action of ["general_medicine.target_set", "general_medicine.target_ended", "general_medicine.home_bp_added",
      "general_medicine.home_bp_entered_in_error", "general_medicine.inr_recorded", "general_medicine.inr_entered_in_error"]) {
      expect(audits.map((a) => a.action)).toContain(action);
    }
    // No value, dose or reason in the audit trail.
    expect(JSON.stringify(audits.filter((a) => a.action.startsWith("general_medicine.")).map((a) => a.metadata)))
      .not.toMatch(/7\.5|2\.4|1 cp|Appareil|autre patient|"high"|"low"/i);
  });

  it("leaves decisions to practitioners, follows the clinic's specialty and keeps every clinic apart", async () => {
    const f = await setup("Cabinet Cibles B");
    const plan = await f.newPlan(f.patientId, "anticoagulation");
    const assistant = { ...medical(contextFor(f.ctx, "clinical_assistant")), membershipId: f.providerId };
    // An assistant types the readings a patient brought, but sets no target and records no INR (it carries a dose).
    await addHomeBpSeries(assistant, f.patientId, f.series([[f.today, 128, 82, null]]), f.today);
    await expect(setTarget(assistant, f.patientId, f.target(plan, "inr", { low: 2, high: 3 }))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(addInrEntry(assistant, f.patientId, f.inr(plan, {}), f.today)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getPatientFollowUp(assistant, f.patientId, f.today)).homeBp!.seriesCount).toBe(1);
    await expect(getPatientFollowUp(medical(contextFor(f.ctx, "receptionist")), f.patientId, f.today)).rejects.toBeInstanceOf(ForbiddenError);
    const dentalOnly = { ...f.ctx, practiceSpecialties: ["dentistry" as const], organization: { ...f.ctx.organization, practiceSpecialties: ["dentistry" as const] } };
    await expect(listDueInr(dentalOnly, { today: f.today })).rejects.toBeInstanceOf(ForbiddenError);

    // Another patient's plan is refused by the service and the database.
    const otherPatient = await f.newPatient("Autre");
    await expect(addInrEntry(f.ctx, otherPatient, f.inr(plan, {}), f.today)).rejects.toMatchObject({ code: "carePlanUnavailable" });
    await expectDbError(f.asStaff((tx) => tx.insert(followUpTargets).values({
      organizationId: f.ctx.organizationId, patientId: otherPatient, carePlanId: plan, measure: "inr", lowValue: "2", highValue: "3",
      providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /follow-up care plan does not belong to the patient/);

    const entry = await addInrEntry(f.ctx, f.patientId, f.inr(plan, { nextInrOn: f.today }), f.today);
    const target = await setTarget(f.ctx, f.patientId, f.target(plan, "inr", { low: 2, high: 3 }));
    const seriesId = (await getPatientFollowUp(f.ctx, f.patientId, f.today)).homeBp!.series[0]!.id;

    const other = await setup("Cabinet Cibles C");
    expect(await getPatientFollowUp(other.ctx, f.patientId, other.today)).toEqual({ plans: [], homeBp: null });
    expect((await listDueInr(other.ctx, { today: other.today })).rows).toEqual([]);
    await expect(addInrEntry(other.ctx, f.patientId, f.inr(plan, { providerId: other.providerId }), other.today)).rejects.toMatchObject({ code: "carePlanUnavailable" });
    await expect(addHomeBpSeries(other.ctx, f.patientId, { ...f.series([[other.today, 130, 80, null]]), providerId: other.providerId }, other.today))
      .rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(endTarget(other.ctx, target)).rejects.toMatchObject({ code: "targetUnavailable" });
    await expect(markInrEntryInError(other.ctx, entry, "x")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expect(markHomeBpSeriesInError(other.ctx, seriesId, "x")).rejects.toMatchObject({ code: "entryUnavailable" });
    await expectDbError(other.asStaff((tx) => tx.insert(inrEntries).values({
      organizationId: other.ctx.organizationId, patientId: f.patientId, carePlanId: plan, measuredOn: other.today, inr: "2.5",
      providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /follow-up patient does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(homeBpSeries).values({
      organizationId: other.ctx.organizationId, patientId: other.patientId, providerId: f.providerId, createdByUserId: other.ctx.userId,
    })), /follow-up practitioner does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(homeBpReadings).values({
      organizationId: other.ctx.organizationId, seriesId, position: 1, measuredOn: other.today, period: "morning", systolic: 120, diastolic: 80,
    })), /home blood-pressure series does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(followUpTargets).values({
      organizationId: other.ctx.organizationId, patientId: other.patientId, carePlanId: plan, measure: "inr", lowValue: "2", highValue: "3",
      providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /follow-up care plan does not belong to the patient/);

    // Without general medicine the database hides the module's rows.
    await f.asStaff((tx) => tx.update(organizations).set({ practiceSpecialties: ["dentistry"] }).where(eq(organizations.id, f.ctx.organizationId)));
    for (const table of [followUpTargets, homeBpSeries, homeBpReadings, inrEntries]) {
      expect(await f.asStaff((tx) => tx.select().from(table))).toEqual([]);
    }
  });
});
