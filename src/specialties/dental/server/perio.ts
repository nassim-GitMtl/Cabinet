import "server-only";

import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { todayInZone } from "@/lib/dates";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import { memberships, odontogramFindings, patients, perioCharts, perioTeeth, users } from "@/server/db/schema";
import { requireSpecialtyPermission } from "@/specialties/access";
import { dentalManifest } from "../manifest";
import { fullChart, isPerioTooth, summarize, type PerioTooth } from "../perio";
import type { PerioChartInput, PerioToothInput } from "../schemas/perio";

export class PerioError extends Error {
  constructor(public readonly code:
    "patientUnavailable" | "providerUnavailable" | "chartUnavailable" | "notDraft" | "notSigned"
    | "attestationRequired" | "emptyChart" | "reasonRequired" | "futureDate") {
    super(code);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const readAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, dentalManifest.key, dentalManifest.permissions.read);
  requirePermission(ctx, "clinical.read");
};
const recordAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, dentalManifest.key, dentalManifest.permissions.record);
  requirePermission(ctx, "clinical.write");
};
const signAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, dentalManifest.key, dentalManifest.permissions.sign);
  requirePermission(ctx, "clinical.sign");
};
const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });

async function teethOf(tx: Tx, chartIds: string[]) {
  if (!chartIds.length) return new Map<string, PerioTooth[]>();
  const rows = await tx.select().from(perioTeeth).where(inArray(perioTeeth.chartId, chartIds));
  const byChart = new Map<string, PerioTooth[]>();
  for (const row of rows) {
    const tooth: PerioTooth = {
      toothNumber: row.toothNumber, missing: row.missing, implant: row.implant, mobility: row.mobility,
      furcationBuccal: row.furcationBuccal, furcationLingual: row.furcationLingual,
      probing: row.probing, recession: row.recession, bleeding: row.bleeding, plaque: row.plaque, suppuration: row.suppuration,
    };
    byChart.set(row.chartId, [...(byChart.get(row.chartId) ?? []), tooth]);
  }
  return byChart;
}

/** The patient's charts, newest first, each with its figures. Discarded drafts are left out. */
export async function listPerioCharts(ctx: ClinicContext, patientId: string) {
  readAccess(ctx);
  if (!UUID.test(patientId)) return [];
  return tenantTx(ctx, async (tx) => {
    const charts = await tx
      .select({
        id: perioCharts.id, examinedOn: perioCharts.examinedOn, status: perioCharts.status,
        providerName: memberships.displayName, providerTitle: memberships.title, signedAt: perioCharts.signedAt,
      })
      .from(perioCharts)
      .innerJoin(memberships, eq(memberships.id, perioCharts.providerId))
      .where(and(eq(perioCharts.patientId, patientId), ne(perioCharts.status, "discarded")))
      .orderBy(desc(perioCharts.examinedOn), desc(perioCharts.createdAt));
    const teeth = await teethOf(tx, charts.map((chart) => chart.id));
    return charts.map((chart) => ({ ...chart, summary: summarize(teeth.get(chart.id) ?? []) }));
  });
}

/** One chart with all 32 teeth in chart order, its figures, and the signed charts it can be compared with. */
export async function getPerioChart(ctx: ClinicContext, chartId: string) {
  readAccess(ctx);
  if (!UUID.test(chartId)) return null;
  return tenantTx(ctx, async (tx) => {
    const [chart] = await tx
      .select({
        chart: perioCharts, providerName: memberships.displayName, providerTitle: memberships.title,
        patientFirstName: patients.firstName, patientLastName: patients.lastName,
        patientFirstNameAr: patients.firstNameAr, patientLastNameAr: patients.lastNameAr,
        patientNumber: patients.patientNumber, patientBirthDate: patients.birthDate, patientStatus: patients.status,
      })
      .from(perioCharts)
      .innerJoin(memberships, eq(memberships.id, perioCharts.providerId))
      .innerJoin(patients, eq(patients.id, perioCharts.patientId))
      .where(eq(perioCharts.id, chartId))
      .limit(1);
    if (!chart || chart.chart.status === "discarded") return null;
    const [signer] = chart.chart.signedByUserId
      ? await tx.select({ name: users.fullName }).from(users).where(eq(users.id, chart.chart.signedByUserId)).limit(1)
      : [];
    const others = await tx
      .select({ id: perioCharts.id, examinedOn: perioCharts.examinedOn })
      .from(perioCharts)
      .where(and(eq(perioCharts.patientId, chart.chart.patientId), eq(perioCharts.status, "signed"), ne(perioCharts.id, chartId)))
      .orderBy(desc(perioCharts.examinedOn), desc(perioCharts.createdAt));
    const teeth = fullChart((await teethOf(tx, [chartId])).get(chartId) ?? []);
    return { ...chart, signerName: signer?.name ?? null, teeth, summary: summarize(teeth), comparable: others };
  });
}

/** Two signed charts of the same patient, earlier first, with all their teeth. */
export async function getPerioPair(ctx: ClinicContext, firstId: string, secondId: string) {
  readAccess(ctx);
  if (!UUID.test(firstId) || !UUID.test(secondId) || firstId === secondId) return null;
  return tenantTx(ctx, async (tx) => {
    const charts = await tx
      .select({ id: perioCharts.id, patientId: perioCharts.patientId, examinedOn: perioCharts.examinedOn, createdAt: perioCharts.createdAt })
      .from(perioCharts)
      .where(and(inArray(perioCharts.id, [firstId, secondId]), eq(perioCharts.status, "signed")))
      .orderBy(asc(perioCharts.examinedOn), asc(perioCharts.createdAt));
    if (charts.length !== 2 || charts[0]!.patientId !== charts[1]!.patientId) return null;
    const teeth = await teethOf(tx, charts.map((chart) => chart.id));
    const [patient] = await tx.select({ firstName: patients.firstName, lastName: patients.lastName }).from(patients)
      .where(eq(patients.id, charts[0]!.patientId)).limit(1);
    const side = (chart: (typeof charts)[number]) => ({ id: chart.id, examinedOn: chart.examinedOn, teeth: fullChart(teeth.get(chart.id) ?? []) });
    return { patientId: charts[0]!.patientId, patient: patient!, earlier: side(charts[0]!), later: side(charts[1]!) };
  });
}

/**
 * Opens a draft chart. Teeth recorded as missing (or as implants) on the odontogram start that way, so the practitioner
 * does not re-enter them; everything stays editable until signing.
 */
export async function createPerioChart(ctx: ClinicContext, patientId: string, input: PerioChartInput) {
  recordAccess(ctx);
  if (input.examinedOn > todayInZone(ctx.organization.timezone)) throw new PerioError("futureDate");
  if (!UUID.test(patientId)) throw new PerioError("patientUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [[patient], [provider]] = await Promise.all([
      tx.select({ status: patients.status }).from(patients).where(eq(patients.id, patientId)).limit(1),
      tx.select({ id: memberships.id }).from(memberships)
        .where(and(eq(memberships.id, input.providerId), eq(memberships.isProvider, true), eq(memberships.status, "active"))).limit(1),
    ]);
    if (!patient || patient.status === "archived" || patient.status === "deceased") throw new PerioError("patientUnavailable");
    if (!provider) throw new PerioError("providerUnavailable");
    const [chart] = await tx.insert(perioCharts).values({
      organizationId: ctx.organizationId, patientId, examinedOn: input.examinedOn, providerId: input.providerId,
      note: input.note, createdByUserId: ctx.userId,
    }).returning({ id: perioCharts.id });

    const findings = await tx
      .select({ id: odontogramFindings.id, toothNumber: odontogramFindings.toothNumber, kind: odontogramFindings.kind, status: odontogramFindings.status, supersedesId: odontogramFindings.supersedesId })
      .from(odontogramFindings)
      .where(and(eq(odontogramFindings.patientId, patientId), inArray(odontogramFindings.kind, ["missing", "implant"])));
    const superseded = new Set(findings.flatMap((f) => (f.supersedesId ? [f.supersedesId] : [])));
    const current = findings.filter((f) => !superseded.has(f.id) && f.status === "active" && isPerioTooth(f.toothNumber));
    const prefill = new Map<string, "missing" | "implant">();
    for (const finding of current) if (prefill.get(finding.toothNumber) !== "missing") prefill.set(finding.toothNumber, finding.kind as "missing" | "implant");
    if (prefill.size) {
      await tx.insert(perioTeeth).values([...prefill].map(([toothNumber, kind]) => ({
        organizationId: ctx.organizationId, chartId: chart!.id, toothNumber,
        missing: kind === "missing", implant: kind === "implant", updatedByUserId: ctx.userId,
      })));
    }
    await audit(tx, { ...staff(ctx), action: "periodontal.chart_created", entityType: "perio_chart", entityId: chart!.id, patientId });
    return chart!.id;
  });
}

async function lockDraft(tx: Tx, chartId: string) {
  const [chart] = await tx.select().from(perioCharts).where(eq(perioCharts.id, chartId)).limit(1).for("update");
  if (!chart || chart.status === "discarded") throw new PerioError("chartUnavailable");
  if (chart.status !== "draft") throw new PerioError("notDraft");
  return chart;
}

/** Saves one tooth of a draft chart (autosave target; the database keeps who changed it). */
export async function savePerioTooth(ctx: ClinicContext, chartId: string, tooth: PerioToothInput) {
  recordAccess(ctx);
  if (!UUID.test(chartId)) throw new PerioError("chartUnavailable");
  return tenantTx(ctx, async (tx) => {
    const chart = await lockDraft(tx, chartId);
    const values = {
      missing: tooth.missing, implant: tooth.implant, mobility: tooth.mobility,
      furcationBuccal: tooth.furcationBuccal, furcationLingual: tooth.furcationLingual,
      probing: tooth.probing, recession: tooth.recession, bleeding: tooth.bleeding, plaque: tooth.plaque, suppuration: tooth.suppuration,
      updatedByUserId: ctx.userId, updatedAt: new Date(),
    };
    await tx.insert(perioTeeth)
      .values({ organizationId: ctx.organizationId, chartId, toothNumber: tooth.toothNumber, ...values })
      .onConflictDoUpdate({ target: [perioTeeth.chartId, perioTeeth.toothNumber], set: values });
    await tx.update(perioCharts).set({ updatedAt: new Date(), version: sql`${perioCharts.version} + 1` }).where(eq(perioCharts.id, chartId));
    return chart.patientId;
  });
}

/** Changes the date, practitioner or comment of a draft. */
export async function updatePerioDraft(ctx: ClinicContext, chartId: string, input: PerioChartInput) {
  recordAccess(ctx);
  if (input.examinedOn > todayInZone(ctx.organization.timezone)) throw new PerioError("futureDate");
  if (!UUID.test(chartId)) throw new PerioError("chartUnavailable");
  return tenantTx(ctx, async (tx) => {
    const chart = await lockDraft(tx, chartId);
    const [provider] = await tx.select({ id: memberships.id }).from(memberships)
      .where(and(eq(memberships.id, input.providerId), eq(memberships.isProvider, true), eq(memberships.status, "active"))).limit(1);
    if (!provider) throw new PerioError("providerUnavailable");
    await tx.update(perioCharts).set({
      examinedOn: input.examinedOn, providerId: input.providerId, note: input.note, updatedAt: new Date(), version: sql`${perioCharts.version} + 1`,
    }).where(eq(perioCharts.id, chartId));
    return chart.patientId;
  });
}

/** Signs the chart: from then on the database refuses any change to it or its teeth. */
export async function signPerioChart(ctx: ClinicContext, chartId: string, attested: boolean) {
  signAccess(ctx);
  if (!attested) throw new PerioError("attestationRequired");
  if (!UUID.test(chartId)) throw new PerioError("chartUnavailable");
  return tenantTx(ctx, async (tx) => {
    const chart = await lockDraft(tx, chartId);
    const teeth = (await teethOf(tx, [chartId])).get(chartId) ?? [];
    if (summarize(teeth).measuredSites === 0) throw new PerioError("emptyChart");
    await tx.update(perioCharts).set({
      status: "signed", signedByUserId: ctx.userId, signedAt: new Date(), updatedAt: new Date(), version: sql`${perioCharts.version} + 1`,
    }).where(eq(perioCharts.id, chartId));
    await audit(tx, { ...staff(ctx), action: "periodontal.chart_signed", entityType: "perio_chart", entityId: chartId, patientId: chart.patientId });
    return chart.patientId;
  });
}

export async function discardPerioDraft(ctx: ClinicContext, chartId: string) {
  recordAccess(ctx);
  if (!UUID.test(chartId)) throw new PerioError("chartUnavailable");
  return tenantTx(ctx, async (tx) => {
    const chart = await lockDraft(tx, chartId);
    await tx.update(perioCharts).set({ status: "discarded", updatedAt: new Date(), version: sql`${perioCharts.version} + 1` }).where(eq(perioCharts.id, chartId));
    await audit(tx, { ...staff(ctx), action: "periodontal.chart_discarded", entityType: "perio_chart", entityId: chartId, patientId: chart.patientId });
    return chart.patientId;
  });
}

/** A signed chart found to be wrong stays readable, marked entered in error with the reason. */
export async function markPerioChartInError(ctx: ClinicContext, chartId: string, reason: string) {
  signAccess(ctx);
  const cleaned = reason.trim();
  if (!cleaned) throw new PerioError("reasonRequired");
  if (!UUID.test(chartId)) throw new PerioError("chartUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [chart] = await tx.select().from(perioCharts).where(eq(perioCharts.id, chartId)).limit(1).for("update");
    if (!chart || chart.status === "discarded") throw new PerioError("chartUnavailable");
    if (chart.status !== "signed") throw new PerioError("notSigned");
    await tx.update(perioCharts).set({
      status: "entered_in_error", errorReason: cleaned.slice(0, 1000), updatedAt: new Date(), version: sql`${perioCharts.version} + 1`,
    }).where(eq(perioCharts.id, chartId));
    await audit(tx, { ...staff(ctx), action: "periodontal.chart_entered_in_error", entityType: "perio_chart", entityId: chartId, patientId: chart.patientId });
    return chart.patientId;
  });
}

/** Practitioners who can be named on a chart. */
export async function perioProviders(ctx: ClinicContext) {
  readAccess(ctx);
  return tenantTx(ctx, (tx) => tx
    .select({ id: memberships.id, displayName: memberships.displayName, title: memberships.title })
    .from(memberships)
    .where(and(eq(memberships.isProvider, true), eq(memberships.status, "active")))
    .orderBy(asc(memberships.displayName)));
}
