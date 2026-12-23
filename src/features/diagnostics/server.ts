import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { todayInZone } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { audit } from "@/server/audit";
import { can, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import {
  clinicalFiles,
  correspondents,
  diagnosticOrderEvents,
  diagnosticResultEvents,
  diagnosticResults,
  diagnosticResultValues,
  memberships,
  patients,
  prescriptionEvents,
  prescriptionItems,
  prescriptions,
  users,
} from "@/server/db/schema";
import { patientDisplayName } from "@/features/patients/display";
import {
  analyteKey,
  cleanText,
  computeFlag,
  DIAGNOSTIC_KINDS,
  DiagnosticsError,
  isAnalyteCode,
  isOverdue,
  MAX_VALUES,
  orderStatus,
  ORDER_EVENT_KINDS,
  parseNumber,
  RESULT_FLAGS,
  TEXT_LIMITS as L,
  type DiagnosticKind,
  type OrderEventKind,
  type OrderStatus,
  type OrderUrgency,
  type ResultFlag,
} from "./model";

export { DiagnosticsError } from "./model";

const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });
const lock = (tx: Tx, key: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOf = (value: string | null | undefined, code: string) => {
  if (!value) return null;
  if (!UUID.test(value)) throw new DiagnosticsError(code);
  return value;
};
const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isDiagnosticKind = (value: unknown): value is DiagnosticKind => typeof value === "string" && (DIAGNOSTIC_KINDS as readonly string[]).includes(value);

// ---------------------------------------------------------------------------------------------------------------
// Orders

async function requireOrder(tx: Tx, prescriptionId: string) {
  const [order] = await tx.select().from(prescriptions).where(eq(prescriptions.id, prescriptionId)).limit(1);
  if (!order || !isDiagnosticKind(order.kind)) throw new DiagnosticsError("orderUnavailable");
  const [cancelled] = await tx
    .select({ id: prescriptionEvents.id })
    .from(prescriptionEvents)
    .where(and(eq(prescriptionEvents.prescriptionId, order.id), eq(prescriptionEvents.kind, "cancelled")))
    .limit(1);
  if (cancelled) throw new DiagnosticsError("orderCancelled");
  return order as typeof order & { kind: DiagnosticKind };
}

/** Sample taken or exam done (date), or closed without a result (reason). Each happens once. */
export async function recordOrderEvent(ctx: ClinicContext, prescriptionId: string, input: { kind: string; occurredOn?: string | null; note?: string | null }) {
  requirePermission(ctx, "clinical.write");
  idOf(prescriptionId, "orderUnavailable");
  if (!(ORDER_EVENT_KINDS as readonly string[]).includes(input.kind)) throw new DiagnosticsError("invalid");
  const kind = input.kind as OrderEventKind;
  const today = todayInZone(ctx.organization.timezone);
  const occurredOn = input.occurredOn || today;
  if (!isDate(occurredOn) || occurredOn > today) throw new DiagnosticsError("dateInvalid");
  const note = cleanText(input.note, L.note);
  if (kind === "closed" && !note) throw new DiagnosticsError("reasonRequired");
  return tenantTx(ctx, async (tx) => {
    await lock(tx, `diagnostic-order:${prescriptionId}`);
    const order = await requireOrder(tx, prescriptionId);
    if (occurredOn < order.issuedOn) throw new DiagnosticsError("dateBeforeOrder");
    const [events, [result]] = await Promise.all([
      tx.select({ kind: diagnosticOrderEvents.kind }).from(diagnosticOrderEvents).where(eq(diagnosticOrderEvents.prescriptionId, order.id)),
      tx.select({ id: diagnosticResults.id }).from(diagnosticResults).where(eq(diagnosticResults.prescriptionId, order.id)).limit(1),
    ]);
    if (events.some((e) => e.kind === kind || e.kind === "closed")) throw new DiagnosticsError("stepUnavailable");
    if (kind === "closed" && result) throw new DiagnosticsError("orderHasResult");
    await tx.insert(diagnosticOrderEvents).values({ organizationId: ctx.organizationId, prescriptionId: order.id, kind, occurredOn, note, createdByUserId: ctx.userId });
    await audit(tx, {
      ...staff(ctx),
      action: kind === "closed" ? "diagnostic_order.closed" : "diagnostic_order.performed",
      entityType: "prescription",
      entityId: order.id,
      patientId: order.patientId,
      metadata: { kind: order.kind, number: order.number },
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Results

export type ResultValueInput = {
  analyteCode?: string | null;
  analyte: string;
  value: string | number | null;
  unit?: string | null;
  refLow?: string | number | null;
  refHigh?: string | number | null;
  refText?: string | null;
  /** Only for a value that is not a number ("positif", "présence"): the doctor's own abnormal mark. */
  abnormal?: boolean;
};

export type ResultInput = {
  kind: string;
  prescriptionId?: string | null;
  performerId?: string | null;
  performerName?: string | null;
  title: string;
  collectedOn?: string | null;
  reportedOn?: string | null;
  conclusion?: string | null;
  fileId?: string | null;
  values?: ResultValueInput[];
};

type CleanValue = {
  position: number;
  analyteCode: string | null;
  analyte: string;
  valueNumeric: string | null;
  valueText: string | null;
  unit: string | null;
  refLow: string | null;
  refHigh: string | null;
  refText: string | null;
  flag: ResultFlag | null;
};

/** Checks every line of a report. Throws with the line number so the form can point at it. */
export function cleanValues(values: ResultValueInput[] | undefined): CleanValue[] {
  const list = (values ?? []).filter((v) => v && (String(v.analyte ?? "").trim() || String(v.value ?? "").trim()));
  if (list.length > MAX_VALUES) throw new DiagnosticsError("tooManyValues");
  return list.map((v, index) => {
    const analyte = cleanText(v.analyte, L.analyte);
    if (!analyte) throw new DiagnosticsError("analyteRequired");
    const number = parseNumber(v.value);
    const text = Number.isNaN(number) ? cleanText(String(v.value ?? ""), L.valueText) : null;
    if (number === null && !text) throw new DiagnosticsError("valueRequired");
    const low = parseNumber(v.refLow);
    const high = parseNumber(v.refHigh);
    if (Number.isNaN(low) || Number.isNaN(high)) throw new DiagnosticsError("rangeInvalid");
    if (low !== null && high !== null && low > high) throw new DiagnosticsError("rangeInvalid");
    const numeric = Number.isNaN(number) ? null : number;
    const flag = numeric !== null ? computeFlag(numeric, low, high) : v.abnormal ? "abnormal" : null;
    if (flag !== null && !(RESULT_FLAGS as readonly string[]).includes(flag)) throw new DiagnosticsError("invalid");
    return {
      position: index + 1,
      analyteCode: isAnalyteCode(v.analyteCode) ? v.analyteCode : null,
      analyte,
      valueNumeric: numeric === null ? null : String(numeric),
      valueText: text,
      unit: cleanText(v.unit, L.unit),
      refLow: low === null ? null : String(low),
      refHigh: high === null ? null : String(high),
      refText: cleanText(v.refText, L.refText),
      flag,
    };
  });
}

type PreparedResult = Awaited<ReturnType<typeof prepareResult>>;

async function prepareResult(tx: Tx, ctx: ClinicContext, patientId: string, input: ResultInput) {
  if (!isDiagnosticKind(input.kind)) throw new DiagnosticsError("invalid");
  const kind = input.kind;
  const title = cleanText(input.title, L.title);
  if (!title) throw new DiagnosticsError("titleRequired");
  const today = todayInZone(ctx.organization.timezone);
  const reportedOn = input.reportedOn || today;
  if (!isDate(reportedOn) || reportedOn > today) throw new DiagnosticsError("dateInvalid");
  const collectedOn = input.collectedOn || null;
  if (collectedOn !== null && (!isDate(collectedOn) || collectedOn > reportedOn)) throw new DiagnosticsError("collectedAfterReport");
  const conclusion = cleanText(input.conclusion, L.conclusion);
  const values = cleanValues(input.values);
  idOf(input.prescriptionId, "orderUnavailable");
  idOf(input.performerId, "performerUnavailable");
  idOf(input.fileId, "fileUnavailable");

  let prescriptionId: string | null = null;
  let performerId: string | null = null;
  let performerName: string | null = cleanText(input.performerName, L.performer);
  if (input.prescriptionId) {
    const order = await requireOrder(tx, input.prescriptionId);
    if (order.patientId !== patientId || order.kind !== kind) throw new DiagnosticsError("orderUnavailable");
    prescriptionId = order.id;
    if (!input.performerId && !performerName && order.performerId) {
      performerId = order.performerId;
      performerName = order.performerName;
    }
  }
  if (input.performerId) {
    const [row] = await tx.select({ id: correspondents.id, name: correspondents.name }).from(correspondents).where(eq(correspondents.id, input.performerId)).limit(1);
    if (!row) throw new DiagnosticsError("performerUnavailable");
    performerId = row.id;
    performerName = row.name;
  }
  let fileId: string | null = null;
  if (input.fileId) {
    requirePermission(ctx, "clinical.images.read");
    const [file] = await tx.select({ id: clinicalFiles.id, patientId: clinicalFiles.patientId }).from(clinicalFiles).where(eq(clinicalFiles.id, input.fileId)).limit(1);
    if (!file || file.patientId !== patientId) throw new DiagnosticsError("fileUnavailable");
    fileId = file.id;
  }
  if (!values.length && !conclusion && !fileId) throw new DiagnosticsError("contentRequired");
  return { kind, title, reportedOn, collectedOn, conclusion, values, prescriptionId, performerId, performerName, fileId };
}

async function insertVersion(tx: Tx, ctx: ClinicContext, patientId: string, resultId: string, supersedesId: string | null, data: PreparedResult) {
  const [row] = await tx
    .insert(diagnosticResults)
    .values({
      organizationId: ctx.organizationId,
      patientId,
      resultId,
      supersedesId,
      kind: data.kind,
      prescriptionId: data.prescriptionId,
      performerId: data.performerId,
      performerName: data.performerName,
      title: data.title,
      collectedOn: data.collectedOn,
      reportedOn: data.reportedOn,
      conclusion: data.conclusion,
      fileId: data.fileId,
      recordedByUserId: ctx.userId,
    })
    .returning({ id: diagnosticResults.id });
  if (data.values.length) {
    await tx.insert(diagnosticResultValues).values(data.values.map((v) => ({ organizationId: ctx.organizationId, resultVersionId: row!.id, ...v })));
  }
  return row!.id;
}

const resultMetadata = (data: PreparedResult) => ({
  kind: data.kind,
  values: data.values.length,
  flagged: data.values.filter((v) => v.flag).length,
  ordered: data.prescriptionId !== null,
  attachment: data.fileId !== null,
});

/** Records a report received for the patient, linked to its order when there is one. */
export async function recordResult(ctx: ClinicContext, patientId: string, input: ResultInput): Promise<string> {
  requirePermission(ctx, "clinical.write");
  idOf(patientId, "patientUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [patient] = await tx.select({ id: patients.id, status: patients.status }).from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!patient || patient.status === "archived") throw new DiagnosticsError("patientUnavailable");
    const data = await prepareResult(tx, ctx, patientId, input);
    const resultId = randomUUID();
    await insertVersion(tx, ctx, patientId, resultId, null, data);
    await audit(tx, { ...staff(ctx), action: "diagnostic_result.recorded", entityType: "diagnostic_result", entityId: resultId, patientId, metadata: resultMetadata(data) });
    return resultId;
  });
}

async function currentVersion(tx: Tx, resultId: string) {
  const [row] = await tx
    .select()
    .from(diagnosticResults)
    .where(
      and(
        eq(diagnosticResults.resultId, resultId),
        sql`not exists (select 1 from ${diagnosticResults} s where s.supersedes_id = ${diagnosticResults.id})`,
      ),
    )
    .limit(1);
  if (!row) throw new DiagnosticsError("resultUnavailable");
  return row;
}

/** Replaces a result by a corrected version (typing mistake, amended report). The old version stays readable. */
export async function correctResult(ctx: ClinicContext, resultId: string, input: ResultInput) {
  requirePermission(ctx, "clinical.write");
  idOf(resultId, "resultUnavailable");
  return tenantTx(ctx, async (tx) => {
    await lock(tx, `diagnostic-result:${resultId}`);
    const current = await currentVersion(tx, resultId);
    if (current.status !== "final") throw new DiagnosticsError("resultUnavailable");
    if (input.kind !== current.kind) throw new DiagnosticsError("invalid");
    const data = await prepareResult(tx, ctx, current.patientId, input);
    await insertVersion(tx, ctx, current.patientId, resultId, current.id, data);
    await audit(tx, { ...staff(ctx), action: "diagnostic_result.corrected", entityType: "diagnostic_result", entityId: resultId, patientId: current.patientId, metadata: resultMetadata(data) });
  });
}

/** Marks a result typed in the wrong file or twice. It leaves the lists and curves, and stays in the history. */
export async function markResultInError(ctx: ClinicContext, resultId: string, reasonInput: string) {
  requirePermission(ctx, "clinical.write");
  idOf(resultId, "resultUnavailable");
  const reason = cleanText(reasonInput, 500);
  if (!reason) throw new DiagnosticsError("reasonRequired");
  return tenantTx(ctx, async (tx) => {
    await lock(tx, `diagnostic-result:${resultId}`);
    const current = await currentVersion(tx, resultId);
    if (current.status !== "final") throw new DiagnosticsError("resultUnavailable");
    await tx.insert(diagnosticResults).values({
      organizationId: ctx.organizationId,
      patientId: current.patientId,
      resultId,
      supersedesId: current.id,
      kind: current.kind,
      prescriptionId: current.prescriptionId,
      performerId: current.performerId,
      performerName: current.performerName,
      title: current.title,
      collectedOn: current.collectedOn,
      reportedOn: current.reportedOn,
      conclusion: current.conclusion,
      fileId: current.fileId,
      status: "entered_in_error",
      statusReason: reason,
      recordedByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "diagnostic_result.entered_in_error", entityType: "diagnostic_result", entityId: resultId, patientId: current.patientId, metadata: { kind: current.kind } });
  });
}

/**
 * The doctor has read the result ("reviewed", practitioners only) or the patient was told ("patient informed").
 * Both apply to the current version: a corrected result is read again.
 */
export async function recordResultEvent(ctx: ClinicContext, resultId: string, kind: "reviewed" | "patient_informed", noteInput?: string | null) {
  requirePermission(ctx, kind === "reviewed" ? "clinical.sign" : "clinical.write");
  idOf(resultId, "resultUnavailable");
  if (kind !== "reviewed" && kind !== "patient_informed") throw new DiagnosticsError("invalid");
  const note = cleanText(noteInput, L.note);
  return tenantTx(ctx, async (tx) => {
    await lock(tx, `diagnostic-result:${resultId}`);
    const current = await currentVersion(tx, resultId);
    if (current.status !== "final") throw new DiagnosticsError("resultUnavailable");
    const [done] = await tx
      .select({ id: diagnosticResultEvents.id })
      .from(diagnosticResultEvents)
      .where(and(eq(diagnosticResultEvents.resultVersionId, current.id), eq(diagnosticResultEvents.kind, kind)))
      .limit(1);
    if (done) throw new DiagnosticsError("stepUnavailable");
    await tx.insert(diagnosticResultEvents).values({
      organizationId: ctx.organizationId,
      resultVersionId: current.id,
      kind,
      note,
      membershipId: ctx.membershipId,
      createdByUserId: ctx.userId,
    });
    await audit(tx, {
      ...staff(ctx),
      action: kind === "reviewed" ? "diagnostic_result.reviewed" : "diagnostic_result.patient_informed",
      entityType: "diagnostic_result",
      entityId: resultId,
      patientId: current.patientId,
      metadata: { kind: current.kind },
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Reading

export type ResultValueRow = {
  analyteCode: string | null;
  analyte: string;
  valueNumeric: number | null;
  valueText: string | null;
  unit: string | null;
  refLow: number | null;
  refHigh: number | null;
  refText: string | null;
  flag: ResultFlag | null;
};

export type ResultRow = {
  resultId: string;
  patientId: string;
  versionId: string;
  kind: DiagnosticKind;
  prescriptionId: string | null;
  orderNumber: string | null;
  performerId: string | null;
  performerName: string | null;
  title: string;
  collectedOn: string | null;
  reportedOn: string;
  conclusion: string | null;
  file: { id: string; title: string } | null;
  values: ResultValueRow[];
  corrected: boolean;
  recordedBy: string;
  reviewed: { by: string; at: Date; note: string | null } | null;
  patientInformed: { by: string; at: Date; note: string | null } | null;
};

export type OrderRow = {
  id: string;
  kind: DiagnosticKind;
  number: string;
  issuedOn: string;
  doctor: string;
  urgency: OrderUrgency | null;
  clinicalInfo: string | null;
  performerName: string | null;
  lines: string[];
  status: OrderStatus;
  overdue: boolean;
  performedOn: string | null;
  closedReason: string | null;
  resultIds: string[];
};

export type TrendPoint = { date: string; value: number; flag: ResultFlag | null };
export type Trend = { key: string; analyteCode: string | null; analyte: string; unit: string | null; refLow: number | null; refHigh: number | null; points: TrendPoint[] };

const num = (value: string | null) => (value === null ? null : Number(value));

/** Current, valid versions of results, with their lines, attachments and review state. */
async function resultRows(tx: Tx, ctx: ClinicContext, where: ReturnType<typeof and>): Promise<ResultRow[]> {
  const versions = await tx
    .select({ row: diagnosticResults, author: users.fullName })
    .from(diagnosticResults)
    .innerJoin(users, eq(users.id, diagnosticResults.recordedByUserId))
    .where(
      and(
        where,
        eq(diagnosticResults.status, "final"),
        sql`not exists (select 1 from diagnostic_results s where s.supersedes_id = "diagnostic_results"."id")`,
      ),
    )
    .orderBy(desc(diagnosticResults.reportedOn), desc(diagnosticResults.recordedAt));
  if (!versions.length) return [];
  const ids = versions.map((v) => v.row.id);
  const orderIds = [...new Set(versions.map((v) => v.row.prescriptionId).filter((x): x is string => !!x))];
  const fileIds = can(ctx, "clinical.images.read") ? [...new Set(versions.map((v) => v.row.fileId).filter((x): x is string => !!x))] : [];
  const [values, events, orders, files] = await Promise.all([
    tx.select().from(diagnosticResultValues).where(inArray(diagnosticResultValues.resultVersionId, ids)).orderBy(asc(diagnosticResultValues.position)),
    tx
      .select({ event: diagnosticResultEvents, name: memberships.displayName, title: memberships.title })
      .from(diagnosticResultEvents)
      .innerJoin(memberships, eq(memberships.id, diagnosticResultEvents.membershipId))
      .where(inArray(diagnosticResultEvents.resultVersionId, ids)),
    orderIds.length ? tx.select({ id: prescriptions.id, number: prescriptions.number }).from(prescriptions).where(inArray(prescriptions.id, orderIds)) : [],
    fileIds.length
      ? tx.select({ id: clinicalFiles.id, title: clinicalFiles.title, filename: clinicalFiles.originalFilename }).from(clinicalFiles).where(inArray(clinicalFiles.id, fileIds))
      : [],
  ]);
  const orderNumber = new Map(orders.map((o) => [o.id, o.number]));
  const file = new Map(files.map((f) => [f.id, { id: f.id, title: f.title || f.filename }]));
  return versions.map(({ row, author }) => {
    const own = events.filter((e) => e.event.resultVersionId === row.id);
    const eventOf = (kind: "reviewed" | "patient_informed") => {
      const e = own.find((x) => x.event.kind === kind);
      return e ? { by: withTitle(e.title, e.name), at: e.event.recordedAt, note: e.event.note } : null;
    };
    return {
      resultId: row.resultId,
      patientId: row.patientId,
      versionId: row.id,
      kind: row.kind,
      prescriptionId: row.prescriptionId,
      orderNumber: row.prescriptionId ? orderNumber.get(row.prescriptionId) ?? null : null,
      performerId: row.performerId,
      performerName: row.performerName,
      title: row.title,
      collectedOn: row.collectedOn,
      reportedOn: row.reportedOn,
      conclusion: row.conclusion,
      file: row.fileId ? file.get(row.fileId) ?? null : null,
      values: values
        .filter((v) => v.resultVersionId === row.id)
        .map((v) => ({
          analyteCode: v.analyteCode,
          analyte: v.analyte,
          valueNumeric: num(v.valueNumeric),
          valueText: v.valueText,
          unit: v.unit,
          refLow: num(v.refLow),
          refHigh: num(v.refHigh),
          refText: v.refText,
          flag: (v.flag as ResultFlag | null) ?? null,
        })),
      corrected: row.supersedesId !== null,
      recordedBy: author,
      reviewed: eventOf("reviewed"),
      patientInformed: eventOf("patient_informed"),
    };
  });
}

/** Curves: every analysis with at least two numeric values, oldest first; the range shown is the latest report's. */
export function buildTrends(results: ResultRow[]): Trend[] {
  const byKey = new Map<string, Trend>();
  for (const result of [...results].reverse()) {
    if (result.kind !== "laboratory") continue;
    for (const v of result.values) {
      if (v.valueNumeric === null) continue;
      const key = analyteKey(v.analyteCode, v.analyte);
      const trend = byKey.get(key) ?? { key, analyteCode: v.analyteCode, analyte: v.analyte, unit: v.unit, refLow: null, refHigh: null, points: [] };
      trend.points.push({ date: result.collectedOn ?? result.reportedOn, value: v.valueNumeric, flag: v.flag });
      // Units must agree to share a curve: a change of unit starts reading from the newest unit only.
      if (trend.unit !== v.unit) {
        trend.points = [{ date: result.collectedOn ?? result.reportedOn, value: v.valueNumeric, flag: v.flag }];
        trend.unit = v.unit;
      }
      trend.refLow = v.refLow;
      trend.refHigh = v.refHigh;
      trend.analyte = v.analyte;
      byKey.set(key, trend);
    }
  }
  return [...byKey.values()].filter((t) => t.points.length >= 2).map((t) => ({ ...t, points: t.points.sort((a, b) => a.date.localeCompare(b.date)) }));
}

async function orderRows(tx: Tx, ctx: ClinicContext, rows: (typeof prescriptions.$inferSelect)[], results: ResultRow[]): Promise<OrderRow[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const today = todayInZone(ctx.organization.timezone);
  const [items, cancels, events, anyResults] = await Promise.all([
    tx.select({ prescriptionId: prescriptionItems.prescriptionId, text: prescriptionItems.text }).from(prescriptionItems).where(inArray(prescriptionItems.prescriptionId, ids)).orderBy(asc(prescriptionItems.position)),
    tx.select({ prescriptionId: prescriptionEvents.prescriptionId }).from(prescriptionEvents).where(and(inArray(prescriptionEvents.prescriptionId, ids), eq(prescriptionEvents.kind, "cancelled"))),
    tx.select().from(diagnosticOrderEvents).where(inArray(diagnosticOrderEvents.prescriptionId, ids)),
    // Results answering these orders, whoever may read them (the status needs only whether they exist).
    tx
      .select({ prescriptionId: diagnosticResults.prescriptionId, resultId: diagnosticResults.resultId })
      .from(diagnosticResults)
      .where(and(inArray(diagnosticResults.prescriptionId, ids), eq(diagnosticResults.status, "final"))),
  ]);
  const cancelled = new Set(cancels.map((c) => c.prescriptionId));
  const unreviewed = new Set(results.filter((r) => !r.reviewed).map((r) => r.resultId));
  const valid = new Set(results.map((r) => r.resultId));
  return rows.map((row) => {
    const own = events.filter((e) => e.prescriptionId === row.id);
    const resultIds = [...new Set(anyResults.filter((r) => r.prescriptionId === row.id && valid.has(r.resultId)).map((r) => r.resultId))];
    const status = orderStatus({
      cancelled: cancelled.has(row.id),
      closed: own.some((e) => e.kind === "closed"),
      performed: own.some((e) => e.kind === "performed"),
      results: resultIds.length,
      unreviewed: resultIds.filter((id) => unreviewed.has(id)).length,
    });
    const kind = row.kind as DiagnosticKind;
    return {
      id: row.id,
      kind,
      number: row.number,
      issuedOn: row.issuedOn,
      doctor: withTitle(row.doctor.title, row.doctor.name),
      urgency: (row.urgency as OrderUrgency | null) ?? null,
      clinicalInfo: row.clinicalInfo,
      performerName: row.performerName,
      lines: items.filter((i) => i.prescriptionId === row.id).map((i) => i.text),
      status,
      overdue: isOverdue(kind, status, row.issuedOn, today),
      performedOn: own.find((e) => e.kind === "performed")?.occurredOn ?? null,
      closedReason: own.find((e) => e.kind === "closed")?.note ?? null,
      resultIds,
    };
  });
}

export type PatientDiagnostics = { orders: OrderRow[]; results: ResultRow[]; trends: Trend[] };

/** The patient's laboratory and imaging orders, results and curves. */
export async function getPatientDiagnostics(ctx: ClinicContext, patientId: string): Promise<PatientDiagnostics> {
  requirePermission(ctx, "clinical.read");
  idOf(patientId, "patientUnavailable");
  return tenantTx(ctx, async (tx) => {
    const results = await resultRows(tx, ctx, and(eq(diagnosticResults.patientId, patientId)));
    const rows = await tx
      .select()
      .from(prescriptions)
      .where(and(eq(prescriptions.patientId, patientId), inArray(prescriptions.kind, [...DIAGNOSTIC_KINDS])))
      .orderBy(desc(prescriptions.issuedAt));
    return { orders: await orderRows(tx, ctx, rows, results), results, trends: buildTrends(results) };
  });
}

export type WorklistResult = ResultRow & { patientId: string; patientName: string; orderedBy: string | null };
export type WorklistOrder = OrderRow & { patientId: string; patientName: string };

/** "Mine" = ordered by me, or arrived without an order of this clinic. */
const mineCondition = (ctx: ClinicContext) =>
  sql`(${diagnosticResults.prescriptionId} is null or exists (select 1 from prescriptions p where p.id = ${diagnosticResults.prescriptionId} and p.provider_id = ${ctx.membershipId}))`;

/** Results nobody has reviewed yet, and orders still waiting for a result beyond the usual delay. */
export async function getResultsWorklist(ctx: ClinicContext, scope: "mine" | "all"): Promise<{ toReview: WorklistResult[]; overdue: WorklistOrder[] }> {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const unreviewed = sql`not exists (select 1 from diagnostic_result_events e where e.result_version_id = "diagnostic_results"."id" and e.kind = 'reviewed')`;
    const results = await resultRows(tx, ctx, and(unreviewed, scope === "mine" ? mineCondition(ctx) : undefined));
    const today = todayInZone(ctx.organization.timezone);
    // Orders older than the shortest delay, not answered, not closed, not cancelled: the exact delay is per kind.
    const oldest = new Date(`${today}T00:00:00Z`);
    oldest.setUTCDate(oldest.getUTCDate() - 14);
    const pending = await tx
      .select()
      .from(prescriptions)
      .where(
        and(
          inArray(prescriptions.kind, [...DIAGNOSTIC_KINDS]),
          sql`${prescriptions.issuedOn} < ${oldest.toISOString().slice(0, 10)}`,
          scope === "mine" ? eq(prescriptions.providerId, ctx.membershipId) : undefined,
          sql`not exists (select 1 from prescription_events c where c.prescription_id = "prescriptions"."id" and c.kind = 'cancelled')`,
          sql`not exists (select 1 from diagnostic_order_events c where c.prescription_id = "prescriptions"."id" and c.kind = 'closed')`,
          sql`not exists (select 1 from diagnostic_results r where r.prescription_id = "prescriptions"."id" and r.status = 'final')`,
        ),
      )
      .orderBy(asc(prescriptions.issuedOn))
      .limit(200);
    const orders = (await orderRows(tx, ctx, pending, [])).filter((o) => o.overdue);

    const patientIds = [...new Set([...results.map((r) => r.patientId), ...pending.map((p) => p.patientId)])];
    const people = patientIds.length
      ? await tx.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName }).from(patients).where(inArray(patients.id, patientIds))
      : [];
    const name = new Map(people.map((p) => [p.id, patientDisplayName(p)]));
    const orderIds = [...new Set(results.map((r) => r.prescriptionId).filter((x): x is string => !!x))];
    const doctors = orderIds.length ? await tx.select({ id: prescriptions.id, doctor: prescriptions.doctor }).from(prescriptions).where(inArray(prescriptions.id, orderIds)) : [];
    const orderedBy = new Map(doctors.map((d) => [d.id, withTitle(d.doctor.title, d.doctor.name)]));
    const patientOf = new Map(pending.map((p) => [p.id, p.patientId]));
    return {
      toReview: results.map((r) => ({
        ...r,
        patientName: name.get(r.patientId) ?? "",
        orderedBy: r.prescriptionId ? orderedBy.get(r.prescriptionId) ?? null : null,
      })),
      overdue: orders.map((o) => ({ ...o, patientId: patientOf.get(o.id)!, patientName: name.get(patientOf.get(o.id)!) ?? "" })),
    };
  });
}

/** Number of results waiting for this practitioner's review (navigation badge), inside the caller's transaction. */
export async function countResultsToReviewIn(tx: Tx, ctx: ClinicContext): Promise<number> {
  if (!can(ctx, "clinical.sign") || !can(ctx, "clinical.read")) return 0;
  {
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(diagnosticResults)
      .where(
        and(
          eq(diagnosticResults.status, "final"),
          sql`not exists (select 1 from diagnostic_results s where s.supersedes_id = "diagnostic_results"."id")`,
          sql`not exists (select 1 from diagnostic_result_events e where e.result_version_id = "diagnostic_results"."id" and e.kind = 'reviewed')`,
          mineCondition(ctx),
        ),
      );
    return Number(row?.n ?? 0);
  }
}
