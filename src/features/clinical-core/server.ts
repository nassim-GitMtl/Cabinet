import "server-only";

import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { todayInZone } from "@/lib/dates";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import {
  chronicCareEvents,
  memberships,
  patientProblemEvents,
  patients,
  users,
  vitalObservations,
} from "@/server/db/schema";
import { CHRONIC_PROGRAMS, type ChronicProgram, type ChronicStatus, type VitalKind } from "./model";
import { visitEncounterFor } from "./visit-encounter";

export { CHRONIC_PROGRAMS, VITAL_KINDS } from "./model";
export type { ChronicProgram, ChronicStatus, VitalKind } from "./model";

export class ClinicalCoreError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });
const clean = (value: string | null | undefined, max: number) => value?.trim().slice(0, max) || null;

async function requirePatientAndProvider(tx: Tx, patientId: string, providerId: string) {
  const [[patient], [provider]] = await Promise.all([
    tx.select({ id: patients.id }).from(patients).where(eq(patients.id, patientId)).limit(1),
    tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.id, providerId), eq(memberships.status, "active"), eq(memberships.isProvider, true))).limit(1),
  ]);
  if (!patient) throw new ClinicalCoreError("patientUnavailable");
  if (!provider) throw new ClinicalCoreError("providerUnavailable");
}

/** Records taken during a visit join that appointment's encounter; records entered from the patient file have none. */
async function encounterFor(tx: Tx, ctx: ClinicContext, patientId: string, appointmentId: string | null | undefined) {
  if (!appointmentId) return null;
  const encounterId = await visitEncounterFor(tx, ctx, appointmentId, patientId);
  if (!encounterId) throw new ClinicalCoreError("appointmentUnavailable");
  return encounterId;
}

type VitalInput = {
  kind: VitalKind;
  value: number;
  secondaryValue: number | null;
  unit: string;
  method: string | null;
  observedAt: Date;
  providerId: string;
  /** The appointment of the visit the vital is taken in. */
  appointmentId?: string | null;
};

const vitalRules: Record<VitalKind, { units: readonly string[]; min: number; max: number; integer?: boolean }> = {
  blood_pressure: { units: ["mmHg"], min: 20, max: 300, integer: true },
  heart_rate: { units: ["bpm"], min: 20, max: 300, integer: true },
  temperature: { units: ["°C"], min: 25, max: 45 },
  weight: { units: ["kg"], min: 0.2, max: 500 },
  height: { units: ["cm"], min: 20, max: 250 },
  head_circumference: { units: ["cm"], min: 10, max: 100 },
  oxygen_saturation: { units: ["%"], min: 50, max: 100 },
  respiratory_rate: { units: ["/min"], min: 4, max: 100, integer: true },
  capillary_glucose: { units: ["mmol/L", "mg/dL"], min: 0.1, max: 1080 },
  pain_score: { units: ["/10"], min: 0, max: 10, integer: true },
};

function validateVital(input: VitalInput) {
  const rule = vitalRules[input.kind];
  if (!Number.isFinite(input.value) || input.value < rule.min || input.value > rule.max) throw new ClinicalCoreError("vitalValue");
  if (!rule.units.includes(input.unit)) throw new ClinicalCoreError("vitalUnit");
  if (rule.integer && !Number.isInteger(input.value)) throw new ClinicalCoreError("vitalValue");
  if (input.kind === "blood_pressure") {
    if (input.secondaryValue === null || !Number.isInteger(input.secondaryValue) || input.secondaryValue < 10 || input.secondaryValue > 200 || input.value <= input.secondaryValue) {
      throw new ClinicalCoreError("bloodPressure");
    }
  } else if (input.secondaryValue !== null) throw new ClinicalCoreError("vitalValue");
  if (input.kind === "capillary_glucose") {
    const max = input.unit === "mmol/L" ? 60 : 1080;
    if (input.value > max) throw new ClinicalCoreError("vitalValue");
  }
  if (Number.isNaN(input.observedAt.getTime()) || input.observedAt > new Date(Date.now() + 5 * 60_000)) throw new ClinicalCoreError("futureObservation");
}

export async function recordVital(ctx: ClinicContext, patientId: string, input: VitalInput) {
  requirePermission(ctx, "clinical.write");
  validateVital(input);
  return tenantTx(ctx, async (tx) => {
    await requirePatientAndProvider(tx, patientId, input.providerId);
    const encounterId = await encounterFor(tx, ctx, patientId, input.appointmentId);
    const [row] = await tx.insert(vitalObservations).values({
      organizationId: ctx.organizationId,
      patientId,
      encounterId,
      kind: input.kind,
      value: String(input.value),
      secondaryValue: input.secondaryValue === null ? null : String(input.secondaryValue),
      unit: input.unit,
      method: clean(input.method, 200),
      observedAt: input.observedAt,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: vitalObservations.id });
    await audit(tx, { ...staff(ctx), action: "vital.recorded", entityType: "vital_observation", entityId: row!.id, patientId });
    return row!.id;
  });
}

export async function recordProblem(ctx: ClinicContext, patientId: string, input: {
  label: string;
  diagnosisRole: "problem" | "primary" | "secondary";
  onsetDate: string | null;
  note: string | null;
  providerId: string;
  codeSystem?: string | null;
  code?: string | null;
  appointmentId?: string | null;
}) {
  requirePermission(ctx, "clinical.write");
  const label = clean(input.label, 300);
  if (!label) throw new ClinicalCoreError("problemLabel");
  return tenantTx(ctx, async (tx) => {
    await requirePatientAndProvider(tx, patientId, input.providerId);
    const encounterId = await encounterFor(tx, ctx, patientId, input.appointmentId);
    const problemId = randomUUID();
    const [row] = await tx.insert(patientProblemEvents).values({
      organizationId: ctx.organizationId,
      patientId,
      encounterId,
      problemId,
      eventKind: "recorded",
      clinicalStatus: "active",
      diagnosisRole: input.diagnosisRole,
      label,
      codeSystem: clean(input.codeSystem, 80),
      code: clean(input.code, 80),
      onsetDate: input.onsetDate,
      note: clean(input.note, 4000),
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: patientProblemEvents.id });
    await audit(tx, { ...staff(ctx), action: "problem.recorded", entityType: "patient_problem", entityId: problemId, patientId });
    return row!.id;
  });
}

export async function changeProblemStatus(ctx: ClinicContext, problemId: string, status: "active" | "resolved", providerId: string) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`problem:${ctx.organizationId}:${problemId}`}, 0))`);
    const [current] = await tx.select().from(patientProblemEvents).where(eq(patientProblemEvents.problemId, problemId)).orderBy(desc(patientProblemEvents.recordedAt), desc(patientProblemEvents.createdAt), desc(patientProblemEvents.id)).limit(1);
    if (!current) throw new ClinicalCoreError("problemUnavailable");
    if (current.clinicalStatus === status) throw new ClinicalCoreError("problemState");
    await requirePatientAndProvider(tx, current.patientId, providerId);
    const [row] = await tx.insert(patientProblemEvents).values({
      organizationId: ctx.organizationId,
      patientId: current.patientId,
      encounterId: current.encounterId,
      problemId,
      supersedesId: current.id,
      eventKind: status === "resolved" ? "resolved" : "reopened",
      clinicalStatus: status,
      diagnosisRole: current.diagnosisRole,
      label: current.label,
      codeSystem: current.codeSystem,
      code: current.code,
      onsetDate: current.onsetDate,
      resolvedDate: status === "resolved" ? todayInZone(ctx.organization.timezone) : null,
      note: current.note,
      providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: patientProblemEvents.id });
    await audit(tx, { ...staff(ctx), action: status === "resolved" ? "problem.resolved" : "problem.reopened", entityType: "patient_problem", entityId: problemId, patientId: current.patientId });
    return { patientId: current.patientId, eventId: row!.id };
  });
}

export async function startChronicCare(ctx: ClinicContext, patientId: string, input: {
  program: ChronicProgram;
  customLabel: string | null;
  nextReviewDate: string | null;
  goals: string | null;
  plan: string | null;
  providerId: string;
}) {
  requirePermission(ctx, "clinical.write");
  if (!CHRONIC_PROGRAMS.includes(input.program)) throw new ClinicalCoreError("program");
  const customLabel = input.program === "other" ? clean(input.customLabel, 200) : null;
  if (input.program === "other" && !customLabel) throw new ClinicalCoreError("customProgram");
  return tenantTx(ctx, async (tx) => {
    await requirePatientAndProvider(tx, patientId, input.providerId);
    const carePlanId = randomUUID();
    const [row] = await tx.insert(chronicCareEvents).values({
      organizationId: ctx.organizationId,
      patientId,
      carePlanId,
      eventKind: "started",
      program: input.program,
      customLabel,
      status: "active",
      nextReviewDate: input.nextReviewDate,
      goals: clean(input.goals, 4000),
      plan: clean(input.plan, 4000),
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: chronicCareEvents.id });
    await audit(tx, { ...staff(ctx), action: "chronic_care.started", entityType: "chronic_care_plan", entityId: carePlanId, patientId });
    return row!.id;
  });
}

export async function changeChronicCare(ctx: ClinicContext, carePlanId: string, input: {
  status: ChronicStatus;
  nextReviewDate: string | null;
  goals: string | null;
  plan: string | null;
  providerId: string;
}) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`chronic:${ctx.organizationId}:${carePlanId}`}, 0))`);
    const [current] = await tx.select().from(chronicCareEvents).where(eq(chronicCareEvents.carePlanId, carePlanId)).orderBy(desc(chronicCareEvents.recordedAt), desc(chronicCareEvents.createdAt), desc(chronicCareEvents.id)).limit(1);
    if (!current) throw new ClinicalCoreError("carePlanUnavailable");
    if (current.status === "completed") throw new ClinicalCoreError("carePlanClosed");
    await requirePatientAndProvider(tx, current.patientId, input.providerId);
    const eventKind = input.status === "completed" ? "completed" : input.status === "paused" ? "paused" : current.status === "paused" ? "resumed" : "updated";
    const [row] = await tx.insert(chronicCareEvents).values({
      organizationId: ctx.organizationId,
      patientId: current.patientId,
      carePlanId,
      supersedesId: current.id,
      eventKind,
      program: current.program,
      customLabel: current.customLabel,
      status: input.status,
      nextReviewDate: input.nextReviewDate,
      goals: clean(input.goals, 4000),
      plan: clean(input.plan, 4000),
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: chronicCareEvents.id });
    await audit(tx, { ...staff(ctx), action: `chronic_care.${eventKind}`, entityType: "chronic_care_plan", entityId: carePlanId, patientId: current.patientId });
    return { patientId: current.patientId, eventId: row!.id };
  });
}

export async function getClinicalCore(ctx: ClinicContext, patientId: string) {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const [vitals, problemHistory, chronicHistory] = await Promise.all([
      tx.select({
        id: vitalObservations.id,
        kind: vitalObservations.kind,
        value: vitalObservations.value,
        secondaryValue: vitalObservations.secondaryValue,
        unit: vitalObservations.unit,
        method: vitalObservations.method,
        observedAt: vitalObservations.observedAt,
        providerName: memberships.displayName,
        providerTitle: memberships.title,
        /** Null when the practitioner entered it themself; otherwise who typed it (an assistant, a nurse). */
        enteredBy: sql<string | null>`case when ${memberships.userId} = ${vitalObservations.createdByUserId} then null else ${users.fullName} end`,
      }).from(vitalObservations)
        .innerJoin(memberships, eq(memberships.id, vitalObservations.providerId))
        .innerJoin(users, eq(users.id, vitalObservations.createdByUserId))
        .where(eq(vitalObservations.patientId, patientId))
        .orderBy(desc(vitalObservations.observedAt)).limit(100),
      tx.select({ event: patientProblemEvents, providerName: memberships.displayName, providerTitle: memberships.title, authorName: users.fullName })
        .from(patientProblemEvents)
        .innerJoin(memberships, eq(memberships.id, patientProblemEvents.providerId))
        .innerJoin(users, eq(users.id, patientProblemEvents.createdByUserId))
        .where(eq(patientProblemEvents.patientId, patientId))
        .orderBy(desc(patientProblemEvents.recordedAt), desc(patientProblemEvents.createdAt), desc(patientProblemEvents.id)).limit(500),
      tx.select({ event: chronicCareEvents, providerName: memberships.displayName, providerTitle: memberships.title, authorName: users.fullName })
        .from(chronicCareEvents)
        .innerJoin(memberships, eq(memberships.id, chronicCareEvents.providerId))
        .innerJoin(users, eq(users.id, chronicCareEvents.createdByUserId))
        .where(eq(chronicCareEvents.patientId, patientId))
        .orderBy(desc(chronicCareEvents.recordedAt), desc(chronicCareEvents.createdAt), desc(chronicCareEvents.id)).limit(500),
    ]);
    const problemMap = new Map<string, (typeof problemHistory)[number]>();
    for (const row of problemHistory) if (!problemMap.has(row.event.problemId)) problemMap.set(row.event.problemId, row);
    const careMap = new Map<string, (typeof chronicHistory)[number]>();
    for (const row of chronicHistory) if (!careMap.has(row.event.carePlanId)) careMap.set(row.event.carePlanId, row);
    const currentProblems = [...problemMap.values()];
    const currentCarePlans = [...careMap.values()];
    const latestWeight = vitals.find((row) => row.kind === "weight");
    const latestHeight = vitals.find((row) => row.kind === "height");
    const weight = latestWeight ? Number(latestWeight.value) : null;
    const heightM = latestHeight ? Number(latestHeight.value) / 100 : null;
    const bmi = weight && heightM ? Math.round((weight / (heightM * heightM)) * 10) / 10 : null;
    return { vitals, currentProblems, currentCarePlans, bmi };
  });
}
