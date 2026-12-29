import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";
import type { ChronicProgram } from "@/features/clinical-core/model";
import { addDays, addMonths, todayInZone } from "@/lib/dates";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import {
  chronicCareEvents, diagnosticResults, diagnosticResultValues, exacerbations, followUpTargets, homeBpReadings, homeBpSeries, inrEntries,
  memberships, patients, vitalObservations,
} from "@/server/db/schema";
import { requireSpecialtyPermission } from "@/specialties/access";
import type { ExacerbationSeverity, HomeBpPeriod, TargetMeasure } from "../codes";
import {
  CHECK_FOR_MEASURE, compareToTarget, EXACERBATION_PROGRAMS, HOME_BP_PROGRAMS, inrAgainstRange, INR_PROGRAMS, parseCheckResult,
  recentExacerbations, seriesMean, TARGET_RULES, USUAL_TARGETS,
  type HomeBpReading, type HomeBpSummary, type MeasuredValue, type TargetBounds, type TargetState,
} from "../follow-up";
import { generalMedicineManifest } from "../manifest";
import { checkState, DUE_SOON_DAYS, type CheckState } from "../monitoring";
import type { ExacerbationInput, HomeBpSeriesInput, InrEntryInput, TargetInput } from "../schemas/follow-up";
import { currentPlan, lockPlan, monitoringPlans, type MonitoringPlanView } from "./monitoring";

export class FollowUpError extends Error {
  constructor(
    public readonly code:
      "patientUnavailable" | "providerUnavailable" | "carePlanUnavailable" | "carePlanClosed" | "targetUnavailable" | "sameTarget"
      | "entryUnavailable" | "futureDate" | "dateOutOfRange" | "notExacerbationPlan" | "appointmentUnavailable" | "ageBandRequired"
      | "scoreNotApplicable" | "notDiabetesPlan" | "ramadanYear",
    /** The form field the error belongs to, when it is one ("readings.2.measuredOn"). */
    public readonly field?: string,
  ) {
    super(code);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** How far back a reading or an INR may be entered, and how far ahead a next INR may be set: beyond is a typing mistake. */
const PAST_RANGE_MONTHS = 24;
const NEXT_INR_RANGE_MONTHS = 6;
const SERIES_SHOWN = 5;
const INR_SHOWN = 8;
const EXACERBATIONS_SHOWN = 8;
const WORKLIST_LIMIT = 500;

const { key, permissions } = generalMedicineManifest;
export const readAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, key, permissions.read);
  requirePermission(ctx, "clinical.read");
};
/** Typing what the patient measured at home: assistants too. */
export const recordAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, key, permissions.record);
  requirePermission(ctx, "clinical.write");
};
/** Targets, INR values with the dose and next date: decisions of a practitioner. */
export const decideAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, key, permissions.sign);
  requirePermission(ctx, "clinical.sign");
};
export const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });
const num = (value: string | null) => (value === null ? null : Number(value));

export async function activeProvider(tx: Tx, providerId: string) {
  const [provider] = await tx.select({ id: memberships.id }).from(memberships)
    .where(and(eq(memberships.id, providerId), eq(memberships.isProvider, true), eq(memberships.status, "active"))).limit(1);
  if (!provider) throw new FollowUpError("providerUnavailable");
}

/** An open plan of this patient, locked against a concurrent close. */
export async function openPlan(tx: Tx, ctx: ClinicContext, patientId: string, carePlanId: string) {
  if (!UUID.test(patientId) || !UUID.test(carePlanId)) throw new FollowUpError("carePlanUnavailable");
  await lockPlan(tx, ctx, carePlanId);
  const plan = await currentPlan(tx, carePlanId);
  if (!plan || plan.patientId !== patientId) throw new FollowUpError("carePlanUnavailable");
  if (plan.status === "completed") throw new FollowUpError("carePlanClosed");
  return plan;
}

const sameBounds = (row: typeof followUpTargets.$inferSelect, input: TargetInput) =>
  num(row.lowValue) === input.low && num(row.highValue) === input.high && row.diastolicHigh === input.diastolicHigh;

/**
 * Sets the target of one measure on an open plan. A target already in force for that measure is ended in the same
 * transaction: the file keeps every target with the dates it applied.
 */
export async function setTarget(ctx: ClinicContext, patientId: string, input: TargetInput) {
  decideAccess(ctx);
  return tenantTx(ctx, async (tx) => {
    await openPlan(tx, ctx, patientId, input.carePlanId);
    await activeProvider(tx, input.providerId);
    const [current] = await tx.select().from(followUpTargets)
      .where(and(eq(followUpTargets.carePlanId, input.carePlanId), eq(followUpTargets.measure, input.measure), eq(followUpTargets.status, "active")))
      .limit(1).for("update");
    if (current && sameBounds(current, input)) throw new FollowUpError("sameTarget");
    if (current) {
      await tx.update(followUpTargets)
        .set({ status: "ended", endedAt: new Date(), endedByUserId: ctx.userId, updatedAt: new Date(), version: sql`${followUpTargets.version} + 1` })
        .where(eq(followUpTargets.id, current.id));
    }
    const [target] = await tx.insert(followUpTargets).values({
      organizationId: ctx.organizationId,
      patientId,
      carePlanId: input.carePlanId,
      measure: input.measure,
      lowValue: input.low === null ? null : String(input.low),
      highValue: input.high === null ? null : String(input.high),
      diastolicHigh: input.diastolicHigh,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: followUpTargets.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.target_set", entityType: "follow_up_target", entityId: target!.id, patientId,
      metadata: { carePlanId: input.carePlanId, measure: input.measure, replaced: Boolean(current) },
    });
    return target!.id;
  });
}

/** Ends a target without replacing it. */
export async function endTarget(ctx: ClinicContext, targetId: string) {
  decideAccess(ctx);
  if (!UUID.test(targetId)) throw new FollowUpError("targetUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [target] = await tx.select().from(followUpTargets).where(eq(followUpTargets.id, targetId)).limit(1).for("update");
    if (!target || target.status !== "active") throw new FollowUpError("targetUnavailable");
    await tx.update(followUpTargets)
      .set({ status: "ended", endedAt: new Date(), endedByUserId: ctx.userId, updatedAt: new Date(), version: sql`${followUpTargets.version} + 1` })
      .where(eq(followUpTargets.id, targetId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.target_ended", entityType: "follow_up_target", entityId: targetId, patientId: target.patientId,
      metadata: { carePlanId: target.carePlanId, measure: target.measure },
    });
    return target.patientId;
  });
}

export function checkPastDate(date: string, today: string, field: string) {
  if (date > today) throw new FollowUpError("futureDate", field);
  if (date < addMonths(today, -PAST_RANGE_MONTHS)) throw new FollowUpError("dateOutOfRange", field);
}

/** Records the readings of a home series as the patient brought them. */
export async function addHomeBpSeries(ctx: ClinicContext, patientId: string, input: HomeBpSeriesInput, today: string) {
  recordAccess(ctx);
  if (!UUID.test(patientId)) throw new FollowUpError("patientUnavailable");
  input.readings.forEach((reading, index) => checkPastDate(reading.measuredOn, today, `readings.${index}.measuredOn`));
  return tenantTx(ctx, async (tx) => {
    const [patient] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!patient) throw new FollowUpError("patientUnavailable");
    await activeProvider(tx, input.providerId);
    const [series] = await tx.insert(homeBpSeries).values({
      organizationId: ctx.organizationId, patientId, providerId: input.providerId, note: input.note, createdByUserId: ctx.userId,
    }).returning({ id: homeBpSeries.id });
    await tx.insert(homeBpReadings).values(input.readings.map((reading, index) => ({
      organizationId: ctx.organizationId,
      seriesId: series!.id,
      position: index + 1,
      measuredOn: reading.measuredOn,
      period: reading.period,
      systolic: reading.systolic,
      diastolic: reading.diastolic,
      pulse: reading.pulse,
    })));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.home_bp_added", entityType: "home_bp_series", entityId: series!.id, patientId,
      metadata: { readings: input.readings.length },
    });
    return series!.id;
  });
}

export async function markHomeBpSeriesInError(ctx: ClinicContext, seriesId: string, reason: string) {
  recordAccess(ctx);
  if (!UUID.test(seriesId)) throw new FollowUpError("entryUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [series] = await tx.select({ id: homeBpSeries.id, patientId: homeBpSeries.patientId, enteredInError: homeBpSeries.enteredInError })
      .from(homeBpSeries).where(eq(homeBpSeries.id, seriesId)).limit(1).for("update");
    if (!series || series.enteredInError) throw new FollowUpError("entryUnavailable");
    await tx.update(homeBpSeries).set({ enteredInError: true, errorReason: reason }).where(eq(homeBpSeries.id, seriesId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.home_bp_entered_in_error", entityType: "home_bp_series", entityId: seriesId,
      patientId: series.patientId,
    });
    return series.patientId;
  });
}

/** Records an INR on an open plan, with the plan's INR range at that moment, the dose decided and the next INR date. */
export async function addInrEntry(ctx: ClinicContext, patientId: string, input: InrEntryInput, today: string) {
  decideAccess(ctx);
  checkPastDate(input.measuredOn, today, "measuredOn");
  if (input.nextInrOn && input.nextInrOn > addMonths(input.measuredOn, NEXT_INR_RANGE_MONTHS)) {
    throw new FollowUpError("dateOutOfRange", "nextInrOn");
  }
  return tenantTx(ctx, async (tx) => {
    await openPlan(tx, ctx, patientId, input.carePlanId);
    await activeProvider(tx, input.providerId);
    const [range] = await tx.select({ low: followUpTargets.lowValue, high: followUpTargets.highValue }).from(followUpTargets)
      .where(and(eq(followUpTargets.carePlanId, input.carePlanId), eq(followUpTargets.measure, "inr"), eq(followUpTargets.status, "active")))
      .limit(1);
    const [entry] = await tx.insert(inrEntries).values({
      organizationId: ctx.organizationId,
      patientId,
      carePlanId: input.carePlanId,
      measuredOn: input.measuredOn,
      inr: String(input.inr),
      targetLow: range?.low ?? null,
      targetHigh: range?.high ?? null,
      dose: input.dose,
      nextInrOn: input.nextInrOn,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: inrEntries.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.inr_recorded", entityType: "inr_entry", entityId: entry!.id, patientId,
      metadata: { carePlanId: input.carePlanId },
    });
    return entry!.id;
  });
}

export async function markInrEntryInError(ctx: ClinicContext, entryId: string, reason: string) {
  decideAccess(ctx);
  if (!UUID.test(entryId)) throw new FollowUpError("entryUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [entry] = await tx.select({ id: inrEntries.id, patientId: inrEntries.patientId, carePlanId: inrEntries.carePlanId, enteredInError: inrEntries.enteredInError })
      .from(inrEntries).where(eq(inrEntries.id, entryId)).limit(1).for("update");
    if (!entry || entry.enteredInError) throw new FollowUpError("entryUnavailable");
    await tx.update(inrEntries).set({ enteredInError: true, errorReason: reason }).where(eq(inrEntries.id, entryId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.inr_entered_in_error", entityType: "inr_entry", entityId: entryId, patientId: entry.patientId,
      metadata: { carePlanId: entry.carePlanId },
    });
    return entry.patientId;
  });
}

/**
 * Records an asthma or COPD exacerbation on an open plan of that programme, as the clinician describes it. Typing what
 * happened is recording: assistants too.
 */
export async function addExacerbation(ctx: ClinicContext, patientId: string, input: ExacerbationInput, today: string) {
  recordAccess(ctx);
  checkPastDate(input.startedOn, today, "startedOn");
  return tenantTx(ctx, async (tx) => {
    const plan = await openPlan(tx, ctx, patientId, input.carePlanId);
    if (!EXACERBATION_PROGRAMS.includes(plan.program)) throw new FollowUpError("notExacerbationPlan");
    await activeProvider(tx, input.providerId);
    const [entry] = await tx.insert(exacerbations).values({
      organizationId: ctx.organizationId,
      patientId,
      carePlanId: input.carePlanId,
      startedOn: input.startedOn,
      severity: input.severity,
      triggers: input.triggers,
      treatment: input.treatment,
      oralCorticosteroids: input.oralCorticosteroids,
      emergencyVisit: input.emergencyVisit,
      hospitalised: input.hospitalised,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: exacerbations.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.exacerbation_recorded", entityType: "exacerbation", entityId: entry!.id, patientId,
      metadata: { carePlanId: input.carePlanId },
    });
    return entry!.id;
  });
}

export async function markExacerbationInError(ctx: ClinicContext, entryId: string, reason: string) {
  recordAccess(ctx);
  if (!UUID.test(entryId)) throw new FollowUpError("entryUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [entry] = await tx.select({ patientId: exacerbations.patientId, carePlanId: exacerbations.carePlanId, enteredInError: exacerbations.enteredInError })
      .from(exacerbations).where(eq(exacerbations.id, entryId)).limit(1).for("update");
    if (!entry || entry.enteredInError) throw new FollowUpError("entryUnavailable");
    await tx.update(exacerbations).set({ enteredInError: true, errorReason: reason }).where(eq(exacerbations.id, entryId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.exacerbation_entered_in_error", entityType: "exacerbation", entityId: entryId,
      patientId: entry.patientId, metadata: { carePlanId: entry.carePlanId },
    });
    return entry.patientId;
  });
}

export type TargetView = {
  id: string;
  measure: TargetMeasure;
  bounds: TargetBounds;
  since: string;
  providerName: string;
  providerTitle: string | null;
  last: MeasuredValue | null;
  state: TargetState | null;
};

export type InrEntryView = {
  id: string;
  measuredOn: string;
  inr: number;
  targetLow: number | null;
  targetHigh: number | null;
  against: TargetState | null;
  dose: string | null;
  nextInrOn: string | null;
  providerName: string;
  providerTitle: string | null;
  enteredInError: boolean;
  errorReason: string | null;
};

export type InrView = {
  entries: InrEntryView[];
  entryCount: number;
  /** The latest valid entry: its next INR date is the one in force. */
  last: InrEntryView | null;
  nextState: CheckState | null;
};

export type ExacerbationView = {
  id: string;
  startedOn: string;
  severity: ExacerbationSeverity;
  triggers: string | null;
  treatment: string | null;
  oralCorticosteroids: boolean;
  emergencyVisit: boolean;
  hospitalised: boolean;
  providerName: string;
  providerTitle: string | null;
  enteredInError: boolean;
  errorReason: string | null;
};

export type ExacerbationLogView = {
  entries: ExacerbationView[];
  entryCount: number;
  /** The latest valid exacerbation. */
  last: ExacerbationView | null;
  /** Valid exacerbations of the last twelve months. */
  recent: ReturnType<typeof recentExacerbations>;
};

export type FollowUpPlanView = MonitoringPlanView & {
  targets: TargetView[];
  /** Usual targets of the programme not set yet, offered first. */
  targetSuggestions: TargetMeasure[];
  /** The INR log, on anticoagulation plans and on any plan with an INR target or entry. */
  inr: InrView | null;
  /** The exacerbation log, on asthma and COPD plans and on any plan with an exacerbation recorded. */
  exacerbations: ExacerbationLogView | null;
};

export type HomeBpSeriesView = {
  id: string;
  summary: HomeBpSummary;
  readings: HomeBpReading[];
  note: string | null;
  providerName: string;
  providerTitle: string | null;
  enteredInError: boolean;
  errorReason: string | null;
};

export type HomeBpView = {
  series: HomeBpSeriesView[];
  seriesCount: number;
  /** The latest valid series. */
  last: HomeBpSeriesView | null;
  target: { carePlanId: string; program: ChronicProgram; planLabel: string | null; bounds: TargetBounds } | null;
  state: TargetState | null;
};

export type PatientFollowUp = { plans: FollowUpPlanView[]; homeBp: HomeBpView | null };

/** Latest office blood pressure and weight, and the latest laboratory value of each analysis a target can read. */
async function lastMeasured(tx: Tx, patientId: string, timeZone: string) {
  const vitals = await tx
    .selectDistinctOn([vitalObservations.kind], {
      kind: vitalObservations.kind, value: vitalObservations.value, secondary: vitalObservations.secondaryValue,
      unit: vitalObservations.unit, observedAt: vitalObservations.observedAt,
    })
    .from(vitalObservations)
    .where(and(eq(vitalObservations.patientId, patientId), inArray(vitalObservations.kind, ["blood_pressure", "weight"])))
    .orderBy(vitalObservations.kind, desc(vitalObservations.observedAt));
  const analytes = Object.values(TARGET_RULES).flatMap((rule) => (rule.kind === "range" && rule.analyte ? [rule.analyte] : []));
  const takenOn = sql<string>`coalesce(${diagnosticResults.collectedOn}, ${diagnosticResults.reportedOn})::text`;
  const labs = await tx
    .selectDistinctOn([diagnosticResultValues.analyteCode], {
      analyte: diagnosticResultValues.analyteCode, value: diagnosticResultValues.valueNumeric, unit: diagnosticResultValues.unit, on: takenOn,
    })
    .from(diagnosticResultValues)
    .innerJoin(diagnosticResults, eq(diagnosticResults.id, diagnosticResultValues.resultVersionId))
    .where(and(
      eq(diagnosticResults.patientId, patientId),
      eq(diagnosticResults.status, "final"),
      sql`not exists (select 1 from diagnostic_results s where s.supersedes_id = ${diagnosticResults.id})`,
      inArray(diagnosticResultValues.analyteCode, analytes),
      isNotNull(diagnosticResultValues.valueNumeric),
    ))
    .orderBy(diagnosticResultValues.analyteCode, desc(takenOn), desc(diagnosticResults.recordedAt));
  const byVital = new Map(vitals.map((row) => [row.kind, {
    value: Number(row.value), secondary: num(row.secondary), unit: row.unit, on: todayInZone(timeZone, row.observedAt), source: "vital" as const,
  }]));
  const byAnalyte = new Map(labs.map((row) => [row.analyte, {
    value: Number(row.value), secondary: null, unit: row.unit, on: row.on, source: "lab" as const,
  }]));
  return { byVital, byAnalyte };
}

const latest = (...values: Array<MeasuredValue | null | undefined>) =>
  values.filter((value): value is MeasuredValue => !!value).sort((a, b) => b.on.localeCompare(a.on))[0] ?? null;

/**
 * Everything the follow-up panel shows for a patient: open plans with their checks, targets against the last values,
 * INR logs, and the home blood-pressure series.
 */
export async function getPatientFollowUp(ctx: ClinicContext, patientId: string, today: string): Promise<PatientFollowUp> {
  readAccess(ctx);
  if (!UUID.test(patientId)) return { plans: [], homeBp: null };
  const timeZone = ctx.organization.timezone;
  return tenantTx(ctx, async (tx) => {
    const plans = await monitoringPlans(tx, patientId, today);
    const planIds = plans.map((plan) => plan.carePlanId);
    const [targets, inrRows, seriesRows, measured, exacerbationRows] = await Promise.all([
      planIds.length ? tx
        .select({ target: followUpTargets, providerName: memberships.displayName, providerTitle: memberships.title })
        .from(followUpTargets)
        .innerJoin(memberships, eq(memberships.id, followUpTargets.providerId))
        .where(and(eq(followUpTargets.patientId, patientId), eq(followUpTargets.status, "active"), inArray(followUpTargets.carePlanId, planIds)))
        .orderBy(asc(followUpTargets.createdAt)) : [],
      tx
        .select({ entry: inrEntries, providerName: memberships.displayName, providerTitle: memberships.title })
        .from(inrEntries)
        .innerJoin(memberships, eq(memberships.id, inrEntries.providerId))
        .where(eq(inrEntries.patientId, patientId))
        .orderBy(desc(inrEntries.measuredOn), desc(inrEntries.createdAt)),
      tx
        .select({ series: homeBpSeries, providerName: memberships.displayName, providerTitle: memberships.title })
        .from(homeBpSeries)
        .innerJoin(memberships, eq(memberships.id, homeBpSeries.providerId))
        .where(eq(homeBpSeries.patientId, patientId))
        .orderBy(desc(homeBpSeries.createdAt)),
      lastMeasured(tx, patientId, timeZone),
      tx
        .select({ entry: exacerbations, providerName: memberships.displayName, providerTitle: memberships.title })
        .from(exacerbations)
        .innerJoin(memberships, eq(memberships.id, exacerbations.providerId))
        .where(eq(exacerbations.patientId, patientId))
        .orderBy(desc(exacerbations.startedOn), desc(exacerbations.createdAt)),
    ]);
    const readings = seriesRows.length ? await tx.select().from(homeBpReadings)
      .where(inArray(homeBpReadings.seriesId, seriesRows.map(({ series }) => series.id)))
      .orderBy(asc(homeBpReadings.position)) : [];

    const seriesViews: HomeBpSeriesView[] = seriesRows.map(({ series, providerName, providerTitle }) => {
      const own: HomeBpReading[] = readings.filter((reading) => reading.seriesId === series.id).map((reading) => ({
        measuredOn: reading.measuredOn, period: reading.period as HomeBpPeriod, systolic: reading.systolic, diastolic: reading.diastolic,
        pulse: reading.pulse,
      }));
      return {
        id: series.id, summary: seriesMean(own)!, readings: own, note: series.note, providerName, providerTitle,
        enteredInError: series.enteredInError, errorReason: series.errorReason,
      };
    }).filter((series) => series.summary)
      // Newest readings first, whatever order the series were typed in.
      .sort((a, b) => b.summary.to.localeCompare(a.summary.to));
    const lastSeries = seriesViews.find((series) => !series.enteredInError) ?? null;
    const homeMeasured: MeasuredValue | null = lastSeries
      ? { value: lastSeries.summary.systolic, secondary: lastSeries.summary.diastolic, unit: "mmHg", on: lastSeries.summary.to, source: "home_series" }
      : null;

    const inrViews = inrRows.map(({ entry, providerName, providerTitle }) => {
      const inr = Number(entry.inr);
      const targetLow = num(entry.targetLow);
      const targetHigh = num(entry.targetHigh);
      return {
        carePlanId: entry.carePlanId,
        view: {
          id: entry.id, measuredOn: entry.measuredOn, inr, targetLow, targetHigh, against: inrAgainstRange(inr, targetLow, targetHigh),
          dose: entry.dose, nextInrOn: entry.nextInrOn, providerName, providerTitle, enteredInError: entry.enteredInError,
          errorReason: entry.errorReason,
        } satisfies InrEntryView,
      };
    });
    const lastInrLog = inrViews.find(({ view }) => !view.enteredInError)?.view;
    const inrMeasured = latest(
      lastInrLog ? { value: lastInrLog.inr, secondary: null, unit: "", on: lastInrLog.measuredOn, source: "inr_log" } : null,
      measured.byAnalyte.get("inr"),
    );

    // A check noted done with a plain number as result ("7,2 %") counts as a value of its measure.
    const fromChecks = (measure: TargetMeasure): MeasuredValue | null => {
      const code = CHECK_FOR_MEASURE[measure];
      const rule = TARGET_RULES[measure];
      if (!code || rule.kind !== "range") return null;
      const values = plans.flatMap((plan) => plan.checks.filter((check) => check.code === code)).flatMap((check) => check.records)
        .filter((record) => !record.enteredInError)
        .flatMap((record) => {
          const value = parseCheckResult(record.result, rule.unit);
          return value === null ? [] : [{ value, secondary: null, unit: rule.unit, on: record.doneOn, source: "check" as const }];
        });
      return latest(...values);
    };
    const lastFor = (measure: TargetMeasure): MeasuredValue | null => {
      if (measure === "office_bp") return measured.byVital.get("blood_pressure") ?? null;
      if (measure === "home_bp") return homeMeasured;
      if (measure === "weight") return measured.byVital.get("weight") ?? null;
      if (measure === "inr") return latest(inrMeasured, fromChecks("inr"));
      const rule = TARGET_RULES[measure];
      return latest(rule.kind === "range" && rule.analyte ? measured.byAnalyte.get(rule.analyte) : null, fromChecks(measure));
    };
    const targetViews = targets.map(({ target, providerName, providerTitle }) => {
      const measure = target.measure as TargetMeasure;
      const bounds = { low: num(target.lowValue), high: num(target.highValue), diastolicHigh: target.diastolicHigh };
      const last = lastFor(measure);
      return {
        carePlanId: target.carePlanId,
        view: {
          id: target.id, measure, bounds, since: todayInZone(timeZone, target.createdAt), providerName, providerTitle, last,
          state: compareToTarget(measure, bounds, last),
        } satisfies TargetView,
      };
    });

    const followUpPlans: FollowUpPlanView[] = plans.map((plan) => {
      const own = targetViews.filter((target) => target.carePlanId === plan.carePlanId).map((target) => target.view);
      const set = new Set(own.map((target) => target.measure));
      const planEntries = inrViews.filter((entry) => entry.carePlanId === plan.carePlanId).map((entry) => entry.view);
      const showInr = INR_PROGRAMS.includes(plan.program) || set.has("inr") || planEntries.length > 0;
      const lastEntry = planEntries.find((entry) => !entry.enteredInError) ?? null;
      const planExacerbations: ExacerbationView[] = exacerbationRows.filter(({ entry }) => entry.carePlanId === plan.carePlanId)
        .map(({ entry, providerName, providerTitle }) => ({
          id: entry.id, startedOn: entry.startedOn, severity: entry.severity as ExacerbationSeverity, triggers: entry.triggers,
          treatment: entry.treatment, oralCorticosteroids: entry.oralCorticosteroids, emergencyVisit: entry.emergencyVisit,
          hospitalised: entry.hospitalised, providerName, providerTitle, enteredInError: entry.enteredInError, errorReason: entry.errorReason,
        }));
      const showExacerbations = EXACERBATION_PROGRAMS.includes(plan.program) || planExacerbations.length > 0;
      return {
        ...plan,
        targets: own,
        targetSuggestions: USUAL_TARGETS[plan.program].filter((measure) => !set.has(measure)),
        inr: showInr ? {
          entries: planEntries.slice(0, INR_SHOWN),
          entryCount: planEntries.length,
          last: lastEntry,
          nextState: lastEntry?.nextInrOn ? checkState(lastEntry.nextInrOn, today) : null,
        } : null,
        exacerbations: showExacerbations ? {
          entries: planExacerbations.slice(0, EXACERBATIONS_SHOWN),
          entryCount: planExacerbations.length,
          last: planExacerbations.find((entry) => !entry.enteredInError) ?? null,
          recent: recentExacerbations(planExacerbations, today),
        } : null,
      };
    });

    const homeTarget = targetViews.find(({ view }) => view.measure === "home_bp");
    const homePlan = homeTarget ? plans.find((plan) => plan.carePlanId === homeTarget.carePlanId) : undefined;
    const showHome = seriesViews.length > 0 || !!homeTarget || plans.some((plan) => HOME_BP_PROGRAMS.includes(plan.program));
    const homeBp: HomeBpView | null = showHome ? {
      series: seriesViews.slice(0, SERIES_SHOWN),
      seriesCount: seriesViews.length,
      last: lastSeries,
      target: homeTarget && homePlan
        ? { carePlanId: homePlan.carePlanId, program: homePlan.program, planLabel: homePlan.customLabel, bounds: homeTarget.view.bounds }
        : null,
      state: homeTarget ? homeTarget.view.state : null,
    } : null;
    return { plans: followUpPlans, homeBp };
  });
}

export type DueInrRow = {
  entryId: string;
  patientId: string;
  firstName: string;
  lastName: string;
  patientNumber: string;
  phone: string | null;
  program: ChronicProgram;
  planLabel: string | null;
  lastInr: number;
  measuredOn: string;
  dueOn: string;
  state: CheckState;
  providerId: string;
  providerName: string;
  providerTitle: string | null;
};

/**
 * Next INR dates of active plans that are late or within DUE_SOON_DAYS, from each plan's latest valid entry. Paused and
 * closed plans and archived or deceased patients are left out.
 */
export async function listDueInr(ctx: ClinicContext, options: { today: string; lateOnly?: boolean; providerId?: string | null }) {
  readAccess(ctx);
  const horizon = options.lateOnly ? addDays(options.today, -1) : addDays(options.today, DUE_SOON_DAYS);
  const planSql = (column: typeof chronicCareEvents.status | typeof chronicCareEvents.program | typeof chronicCareEvents.customLabel) =>
    sql`(select ${column} from ${chronicCareEvents} where ${chronicCareEvents.carePlanId} = ${inrEntries.carePlanId}
      order by ${chronicCareEvents.recordedAt} desc, ${chronicCareEvents.createdAt} desc, ${chronicCareEvents.id} desc limit 1)`;
  return tenantTx(ctx, async (tx) => {
    const latestEntries = await tx
      .selectDistinctOn([inrEntries.carePlanId], {
        entryId: inrEntries.id, patientId: patients.id, firstName: patients.firstName, lastName: patients.lastName,
        patientNumber: patients.patientNumber, phone: patients.phone,
        program: sql<ChronicProgram>`${planSql(chronicCareEvents.program)}::text`,
        planLabel: sql<string | null>`${planSql(chronicCareEvents.customLabel)}`,
        planStatus: sql<string>`${planSql(chronicCareEvents.status)}::text`,
        inr: inrEntries.inr, measuredOn: inrEntries.measuredOn, nextInrOn: inrEntries.nextInrOn,
        providerId: inrEntries.providerId, providerName: memberships.displayName, providerTitle: memberships.title,
      })
      .from(inrEntries)
      .innerJoin(patients, eq(patients.id, inrEntries.patientId))
      .innerJoin(memberships, eq(memberships.id, inrEntries.providerId))
      .where(and(eq(inrEntries.enteredInError, false), notInArray(patients.status, ["archived", "deceased"])))
      .orderBy(inrEntries.carePlanId, desc(inrEntries.measuredOn), desc(inrEntries.createdAt));
    const providerId = options.providerId && UUID.test(options.providerId) ? options.providerId : null;
    const due: DueInrRow[] = latestEntries
      .filter((row) => row.planStatus === "active" && row.nextInrOn && row.nextInrOn <= horizon && (!providerId || row.providerId === providerId))
      .map((row) => ({
        entryId: row.entryId, patientId: row.patientId, firstName: row.firstName, lastName: row.lastName, patientNumber: row.patientNumber,
        phone: row.phone, program: row.program, planLabel: row.planLabel, lastInr: Number(row.inr), measuredOn: row.measuredOn,
        dueOn: row.nextInrOn!, state: checkState(row.nextInrOn!, options.today), providerId: row.providerId, providerName: row.providerName,
        providerTitle: row.providerTitle,
      }))
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
    return { rows: due.slice(0, WORKLIST_LIMIT), truncated: due.length > WORKLIST_LIMIT };
  });
}
