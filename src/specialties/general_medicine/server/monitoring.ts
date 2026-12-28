import "server-only";

import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { addDays, addMonths } from "@/lib/dates";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import { chronicCareEvents, memberships, monitoringChecks, monitoringRecords, patients } from "@/server/db/schema";
import { requireSpecialtyPermission } from "@/specialties/access";
import type { ChronicProgram } from "@/features/clinical-core/model";
import type { CheckCode } from "../codes";
import { generalMedicineManifest } from "../manifest";
import { checkState, DUE_SOON_DAYS, lastDone, nextDueDate, USUAL_CHECKS, type CheckState } from "../monitoring";
import type { MonitoringCheckInput, MonitoringRecordInput } from "../schemas/monitoring";

export class MonitoringError extends Error {
  constructor(public readonly code:
    "patientUnavailable" | "providerUnavailable" | "carePlanUnavailable" | "carePlanClosed" | "checkUnavailable"
    | "checkStopped" | "recordUnavailable" | "alreadyScheduled" | "futureDate" | "dateOutOfRange" | "sameInterval") {
    super(code);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** How far back or ahead a first date may be set: beyond that it is a typing mistake. */
const START_RANGE_MONTHS = 60;
const RECORDS_SHOWN = 5;
const WORKLIST_LIMIT = 500;

const readAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, generalMedicineManifest.key, generalMedicineManifest.permissions.read);
  requirePermission(ctx, "clinical.read");
};
const recordAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, generalMedicineManifest.key, generalMedicineManifest.permissions.record);
  requirePermission(ctx, "clinical.write");
};
const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });

/** The plan as it stands now: the latest event of its series (same order as the clinical core). */
export async function currentPlan(tx: Tx, carePlanId: string) {
  const [plan] = await tx
    .select({ patientId: chronicCareEvents.patientId, program: chronicCareEvents.program, status: chronicCareEvents.status })
    .from(chronicCareEvents)
    .where(eq(chronicCareEvents.carePlanId, carePlanId))
    .orderBy(desc(chronicCareEvents.recordedAt), desc(chronicCareEvents.createdAt), desc(chronicCareEvents.id))
    .limit(1);
  return plan ?? null;
}

/** Same lock as the clinical core's plan changes: a check is never added to a plan being closed at that moment. */
export const lockPlan = (tx: Tx, ctx: ClinicContext, carePlanId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`chronic:${ctx.organizationId}:${carePlanId}`}, 0))`);

async function activeProvider(tx: Tx, providerId: string) {
  const [provider] = await tx.select({ id: memberships.id }).from(memberships)
    .where(and(eq(memberships.id, providerId), eq(memberships.isProvider, true), eq(memberships.status, "active"))).limit(1);
  if (!provider) throw new MonitoringError("providerUnavailable");
}

async function lockCheck(tx: Tx, checkId: string) {
  if (!UUID.test(checkId)) throw new MonitoringError("checkUnavailable");
  const [check] = await tx.select().from(monitoringChecks).where(eq(monitoringChecks.id, checkId)).limit(1).for("update");
  if (!check) throw new MonitoringError("checkUnavailable");
  return check;
}

async function lockActiveCheck(tx: Tx, checkId: string) {
  const check = await lockCheck(tx, checkId);
  if (check.status !== "active") throw new MonitoringError("checkStopped");
  return check;
}

export type MonitoringCheckView = {
  id: string;
  code: CheckCode;
  customLabel: string | null;
  intervalMonths: number;
  startedOn: string;
  providerName: string;
  providerTitle: string | null;
  lastDoneOn: string | null;
  dueOn: string;
  state: CheckState;
  records: Array<{
    id: string; doneOn: string; result: string | null; providerName: string; providerTitle: string | null;
    enteredInError: boolean; errorReason: string | null;
  }>;
  recordCount: number;
};

export type MonitoringPlanView = {
  carePlanId: string;
  program: ChronicProgram;
  customLabel: string | null;
  status: "active" | "paused";
  checks: MonitoringCheckView[];
  /** Usual checks of the programme not scheduled yet, offered first when adding one. */
  suggestions: CheckCode[];
};

/** The patient's open follow-up plans (active or paused) with their scheduled checks and when each is next due. */
export async function listPatientMonitoring(ctx: ClinicContext, patientId: string, today: string): Promise<MonitoringPlanView[]> {
  readAccess(ctx);
  if (!UUID.test(patientId)) return [];
  return tenantTx(ctx, (tx) => monitoringPlans(tx, patientId, today));
}

/** Open plans and their checks, inside a transaction the caller opened after checking access. */
export async function monitoringPlans(tx: Tx, patientId: string, today: string): Promise<MonitoringPlanView[]> {
  const events = await tx
    .select({ carePlanId: chronicCareEvents.carePlanId, program: chronicCareEvents.program, customLabel: chronicCareEvents.customLabel, status: chronicCareEvents.status })
    .from(chronicCareEvents)
    .where(eq(chronicCareEvents.patientId, patientId))
    .orderBy(desc(chronicCareEvents.recordedAt), desc(chronicCareEvents.createdAt), desc(chronicCareEvents.id))
    .limit(500);
  const plans = new Map<string, (typeof events)[number]>();
  for (const event of events) if (!plans.has(event.carePlanId)) plans.set(event.carePlanId, event);
  const open = [...plans.values()].filter((plan) => plan.status !== "completed");
  if (!open.length) return [];

  const checks = await tx
    .select({ check: monitoringChecks, providerName: memberships.displayName, providerTitle: memberships.title })
    .from(monitoringChecks)
    .innerJoin(memberships, eq(memberships.id, monitoringChecks.providerId))
    .where(and(eq(monitoringChecks.patientId, patientId), eq(monitoringChecks.status, "active"),
      inArray(monitoringChecks.carePlanId, open.map((plan) => plan.carePlanId))))
    .orderBy(asc(monitoringChecks.createdAt));
  const records = checks.length ? await tx
    .select({
      id: monitoringRecords.id, checkId: monitoringRecords.checkId, doneOn: monitoringRecords.doneOn, result: monitoringRecords.result,
      enteredInError: monitoringRecords.enteredInError, errorReason: monitoringRecords.errorReason,
      providerName: memberships.displayName, providerTitle: memberships.title,
    })
    .from(monitoringRecords)
    .innerJoin(memberships, eq(memberships.id, monitoringRecords.providerId))
    .where(inArray(monitoringRecords.checkId, checks.map(({ check }) => check.id)))
    .orderBy(desc(monitoringRecords.doneOn), desc(monitoringRecords.createdAt)) : [];

  return open.map((plan) => {
    const planChecks: MonitoringCheckView[] = checks.filter(({ check }) => check.carePlanId === plan.carePlanId).map(({ check, providerName, providerTitle }) => {
      const own = records.filter((record) => record.checkId === check.id);
      const last = lastDone(own);
      const dueOn = nextDueDate(check.startedOn, check.intervalMonths, last);
      return {
        id: check.id, code: check.code as CheckCode, customLabel: check.customLabel, intervalMonths: check.intervalMonths,
        startedOn: check.startedOn, providerName, providerTitle, lastDoneOn: last, dueOn, state: checkState(dueOn, today),
        records: own.slice(0, RECORDS_SHOWN).map((record) => ({
          id: record.id, doneOn: record.doneOn, result: record.result, providerName: record.providerName,
          providerTitle: record.providerTitle, enteredInError: record.enteredInError, errorReason: record.errorReason,
        })),
        recordCount: own.length,
      };
    }).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
    const scheduled = new Set(planChecks.map((check) => check.code));
    return {
      carePlanId: plan.carePlanId,
      program: plan.program,
      customLabel: plan.customLabel,
      status: plan.status as "active" | "paused",
      checks: planChecks,
      suggestions: USUAL_CHECKS[plan.program].filter((code) => !scheduled.has(code)),
    };
  });
}

/** Schedules a check on an open plan of the patient. The clinician sets the first date and the interval. */
export async function addMonitoringCheck(ctx: ClinicContext, patientId: string, input: MonitoringCheckInput, today: string) {
  recordAccess(ctx);
  if (!UUID.test(patientId) || !UUID.test(input.carePlanId)) throw new MonitoringError("carePlanUnavailable");
  if (input.startedOn < addMonths(today, -START_RANGE_MONTHS) || input.startedOn > addMonths(today, START_RANGE_MONTHS)) {
    throw new MonitoringError("dateOutOfRange");
  }
  return tenantTx(ctx, async (tx) => {
    await lockPlan(tx, ctx, input.carePlanId);
    const plan = await currentPlan(tx, input.carePlanId);
    if (!plan || plan.patientId !== patientId) throw new MonitoringError("carePlanUnavailable");
    if (plan.status === "completed") throw new MonitoringError("carePlanClosed");
    await activeProvider(tx, input.providerId);
    if (input.code !== "other") {
      const [existing] = await tx.select({ id: monitoringChecks.id }).from(monitoringChecks)
        .where(and(eq(monitoringChecks.carePlanId, input.carePlanId), eq(monitoringChecks.code, input.code), eq(monitoringChecks.status, "active")))
        .limit(1);
      if (existing) throw new MonitoringError("alreadyScheduled");
    }
    const [check] = await tx.insert(monitoringChecks).values({
      organizationId: ctx.organizationId,
      patientId,
      carePlanId: input.carePlanId,
      code: input.code,
      customLabel: input.code === "other" ? input.customLabel : null,
      intervalMonths: input.intervalMonths,
      startedOn: input.startedOn,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: monitoringChecks.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.check_added", entityType: "monitoring_check", entityId: check!.id, patientId,
      metadata: { carePlanId: input.carePlanId },
    });
    return check!.id;
  });
}

export async function changeMonitoringInterval(ctx: ClinicContext, checkId: string, intervalMonths: number) {
  recordAccess(ctx);
  return tenantTx(ctx, async (tx) => {
    const check = await lockActiveCheck(tx, checkId);
    if (check.intervalMonths === intervalMonths) throw new MonitoringError("sameInterval");
    await tx.update(monitoringChecks)
      .set({ intervalMonths, updatedAt: new Date(), version: sql`${monitoringChecks.version} + 1` })
      .where(eq(monitoringChecks.id, checkId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.check_interval_changed", entityType: "monitoring_check", entityId: checkId,
      patientId: check.patientId, metadata: { from: check.intervalMonths, to: intervalMonths },
    });
    return check.patientId;
  });
}

/** Stops a check for good; its records stay in the file. Scheduling it again starts a new check. */
export async function stopMonitoringCheck(ctx: ClinicContext, checkId: string) {
  recordAccess(ctx);
  return tenantTx(ctx, async (tx) => {
    const check = await lockActiveCheck(tx, checkId);
    await tx.update(monitoringChecks)
      .set({ status: "stopped", stoppedAt: new Date(), stoppedByUserId: ctx.userId, updatedAt: new Date(), version: sql`${monitoringChecks.version} + 1` })
      .where(eq(monitoringChecks.id, checkId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.check_stopped", entityType: "monitoring_check", entityId: checkId, patientId: check.patientId,
    });
    return check.patientId;
  });
}

/** Records that a check was done, with an optional short result. The next date follows from it. */
export async function recordMonitoringCheck(ctx: ClinicContext, checkId: string, input: MonitoringRecordInput, today: string) {
  recordAccess(ctx);
  if (input.doneOn > today) throw new MonitoringError("futureDate");
  if (input.doneOn < addMonths(today, -START_RANGE_MONTHS)) throw new MonitoringError("dateOutOfRange");
  return tenantTx(ctx, async (tx) => {
    const check = await lockActiveCheck(tx, checkId);
    const plan = await currentPlan(tx, check.carePlanId);
    if (!plan) throw new MonitoringError("carePlanUnavailable");
    if (plan.status === "completed") throw new MonitoringError("carePlanClosed");
    await activeProvider(tx, input.providerId);
    const [record] = await tx.insert(monitoringRecords).values({
      organizationId: ctx.organizationId,
      checkId,
      doneOn: input.doneOn,
      result: input.result,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: monitoringRecords.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.check_recorded", entityType: "monitoring_record", entityId: record!.id,
      patientId: check.patientId, metadata: { checkId },
    });
    return check.patientId;
  });
}

/** A wrong record is never edited or deleted: it is marked entered in error, with the reason, and stops counting. */
export async function markMonitoringRecordInError(ctx: ClinicContext, recordId: string, reason: string) {
  recordAccess(ctx);
  if (!UUID.test(recordId)) throw new MonitoringError("recordUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [record] = await tx.select({ id: monitoringRecords.id, checkId: monitoringRecords.checkId, enteredInError: monitoringRecords.enteredInError })
      .from(monitoringRecords).where(eq(monitoringRecords.id, recordId)).limit(1).for("update");
    if (!record || record.enteredInError) throw new MonitoringError("recordUnavailable");
    const check = await lockCheck(tx, record.checkId);
    await tx.update(monitoringRecords).set({ enteredInError: true, errorReason: reason }).where(eq(monitoringRecords.id, recordId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.record_entered_in_error", entityType: "monitoring_record", entityId: recordId,
      patientId: check.patientId, metadata: { checkId: check.id },
    });
    return check.patientId;
  });
}

export type DueCheckRow = {
  checkId: string;
  patientId: string;
  firstName: string;
  lastName: string;
  patientNumber: string;
  phone: string | null;
  code: CheckCode;
  customLabel: string | null;
  program: ChronicProgram;
  planLabel: string | null;
  intervalMonths: number;
  lastDoneOn: string | null;
  dueOn: string;
  state: CheckState;
  providerId: string;
  providerName: string;
  providerTitle: string | null;
};

/**
 * Checks of active plans that are late or due within DUE_SOON_DAYS, across the clinic's patients, soonest first.
 * Paused and closed plans, stopped checks and archived or deceased patients are left out.
 */
export async function listDueChecks(ctx: ClinicContext, options: { today: string; lateOnly?: boolean; providerId?: string | null }) {
  readAccess(ctx);
  const horizon = options.lateOnly ? addDays(options.today, -1) : addDays(options.today, DUE_SOON_DAYS);
  const lastDoneSql = sql`(select max(${monitoringRecords.doneOn}) from ${monitoringRecords}
    where ${monitoringRecords.checkId} = ${monitoringChecks.id} and not ${monitoringRecords.enteredInError})`;
  const dueSql = sql`coalesce((${lastDoneSql} + make_interval(months => ${monitoringChecks.intervalMonths}::int))::date, ${monitoringChecks.startedOn})`;
  const planSql = (column: typeof chronicCareEvents.status | typeof chronicCareEvents.program | typeof chronicCareEvents.customLabel) =>
    sql`(select ${column} from ${chronicCareEvents} where ${chronicCareEvents.carePlanId} = ${monitoringChecks.carePlanId}
      order by ${chronicCareEvents.recordedAt} desc, ${chronicCareEvents.createdAt} desc, ${chronicCareEvents.id} desc limit 1)`;
  return tenantTx(ctx, async (tx) => {
    const rows = await tx
      .select({
        checkId: monitoringChecks.id, patientId: patients.id, firstName: patients.firstName, lastName: patients.lastName,
        patientNumber: patients.patientNumber, phone: patients.phone, code: monitoringChecks.code, customLabel: monitoringChecks.customLabel,
        program: sql<ChronicProgram>`${planSql(chronicCareEvents.program)}::text`,
        planLabel: sql<string | null>`${planSql(chronicCareEvents.customLabel)}`,
        intervalMonths: monitoringChecks.intervalMonths,
        lastDoneOn: sql<string | null>`${lastDoneSql}::text`,
        startedOn: monitoringChecks.startedOn,
        providerId: monitoringChecks.providerId, providerName: memberships.displayName, providerTitle: memberships.title,
      })
      .from(monitoringChecks)
      .innerJoin(patients, eq(patients.id, monitoringChecks.patientId))
      .innerJoin(memberships, eq(memberships.id, monitoringChecks.providerId))
      .where(and(
        eq(monitoringChecks.status, "active"),
        notInArray(patients.status, ["archived", "deceased"]),
        sql`${planSql(chronicCareEvents.status)} = 'active'`,
        sql`${dueSql} <= ${horizon}::date`,
        options.providerId && UUID.test(options.providerId) ? eq(monitoringChecks.providerId, options.providerId) : undefined,
      ))
      .orderBy(sql`${dueSql}`, asc(patients.lastName), asc(patients.firstName))
      .limit(WORKLIST_LIMIT + 1);
    const due: DueCheckRow[] = rows.slice(0, WORKLIST_LIMIT).map(({ startedOn, ...row }) => {
      const dueOn = nextDueDate(startedOn, row.intervalMonths, row.lastDoneOn);
      return { ...row, code: row.code as CheckCode, dueOn, state: checkState(dueOn, options.today) };
    });
    return { rows: due, truncated: rows.length > WORKLIST_LIMIT };
  });
}
