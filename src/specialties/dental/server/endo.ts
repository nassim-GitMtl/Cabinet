import "server-only";

import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { todayInZone } from "@/lib/dates";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import {
  endoCanals, endoSessions, endoTreatments, memberships, odontogramFindings, patients, performedProcedures, users,
} from "@/server/db/schema";
import { requireSpecialtyPermission } from "@/specialties/access";
import { CANAL_NAMES, completionGaps, obturationDate, usualCanals, type EndoCanal, type SessionStep } from "../endo";
import { dentalManifest } from "../manifest";
import type { EndoCanalInput, EndoDetailsInput, EndoSessionInput, EndoTreatmentInput } from "../schemas/endo";

export class EndoError extends Error {
  constructor(public readonly code:
    "patientUnavailable" | "providerUnavailable" | "treatmentUnavailable" | "sessionUnavailable" | "canalUnavailable"
    | "procedureUnavailable" | "notOpen" | "notCompleted" | "alreadyOpen" | "attestationRequired" | "incomplete"
    | "reasonRequired" | "futureDate" | "sessionBeforeStart") {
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
/** Canals in the order a practitioner reads them for this tooth: its usual canals first, then the others. */
const canalOrder = (tooth: string) => {
  const order: string[] = [...usualCanals(tooth), ...CANAL_NAMES.filter((name) => !usualCanals(tooth).includes(name))];
  return (name: string) => order.indexOf(name);
};

async function activeProvider(tx: Tx, providerId: string) {
  const [provider] = await tx.select({ id: memberships.id }).from(memberships)
    .where(and(eq(memberships.id, providerId), eq(memberships.isProvider, true), eq(memberships.status, "active"))).limit(1);
  if (!provider) throw new EndoError("providerUnavailable");
}

async function lockTreatment(tx: Tx, treatmentId: string) {
  if (!UUID.test(treatmentId)) throw new EndoError("treatmentUnavailable");
  const [treatment] = await tx.select().from(endoTreatments).where(eq(endoTreatments.id, treatmentId)).limit(1).for("update");
  if (!treatment) throw new EndoError("treatmentUnavailable");
  return treatment;
}

async function lockOpen(tx: Tx, treatmentId: string) {
  const treatment = await lockTreatment(tx, treatmentId);
  if (treatment.status !== "open") throw new EndoError("notOpen");
  return treatment;
}

const bump = (tx: Tx, treatmentId: string) => tx.update(endoTreatments)
  .set({ updatedAt: new Date(), version: sql`${endoTreatments.version} + 1` }).where(eq(endoTreatments.id, treatmentId));

/** The patient's root canal treatments, newest first, with how far each has gone. */
export async function listEndoTreatments(ctx: ClinicContext, patientId: string) {
  readAccess(ctx);
  if (!UUID.test(patientId)) return [];
  return tenantTx(ctx, async (tx) => {
    const rows = await tx
      .select({
        id: endoTreatments.id, toothNumber: endoTreatments.toothNumber, kind: endoTreatments.kind, status: endoTreatments.status,
        startedOn: endoTreatments.startedOn, completedOn: endoTreatments.completedOn,
        providerName: memberships.displayName, providerTitle: memberships.title,
      })
      .from(endoTreatments)
      .innerJoin(memberships, eq(memberships.id, endoTreatments.providerId))
      .where(eq(endoTreatments.patientId, patientId))
      .orderBy(desc(endoTreatments.startedOn), desc(endoTreatments.createdAt));
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    const [canalCounts, sessionCounts] = await Promise.all([
      tx.select({ treatmentId: endoCanals.treatmentId, count: sql<number>`count(*)::int` }).from(endoCanals)
        .where(and(inArray(endoCanals.treatmentId, ids), eq(endoCanals.removed, false))).groupBy(endoCanals.treatmentId),
      tx.select({ treatmentId: endoSessions.treatmentId, count: sql<number>`count(*)::int`, last: sql<string | null>`max(${endoSessions.performedOn})::text` })
        .from(endoSessions)
        .where(and(inArray(endoSessions.treatmentId, ids), eq(endoSessions.enteredInError, false))).groupBy(endoSessions.treatmentId),
    ]);
    const canals = new Map(canalCounts.map((row) => [row.treatmentId, row.count]));
    const sessions = new Map(sessionCounts.map((row) => [row.treatmentId, row]));
    return rows.map((row) => ({
      ...row, canalCount: canals.get(row.id) ?? 0, sessionCount: sessions.get(row.id)?.count ?? 0, lastSessionOn: sessions.get(row.id)?.last ?? null,
    }));
  });
}

/** One treatment with its canals, sessions, what is missing before completion, and the procedures a session can name. */
export async function getEndoTreatment(ctx: ClinicContext, treatmentId: string) {
  readAccess(ctx);
  if (!UUID.test(treatmentId)) return null;
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx
      .select({
        treatment: endoTreatments, providerName: memberships.displayName, providerTitle: memberships.title,
        patientFirstName: patients.firstName, patientLastName: patients.lastName, patientStatus: patients.status,
      })
      .from(endoTreatments)
      .innerJoin(memberships, eq(memberships.id, endoTreatments.providerId))
      .innerJoin(patients, eq(patients.id, endoTreatments.patientId))
      .where(eq(endoTreatments.id, treatmentId))
      .limit(1);
    if (!row) return null;
    const { treatment } = row;
    const [canalRows, sessionRows, completer] = await Promise.all([
      tx.select().from(endoCanals).where(eq(endoCanals.treatmentId, treatmentId)),
      tx.select({
        session: endoSessions, providerName: memberships.displayName, providerTitle: memberships.title,
        procedureDate: performedProcedures.serviceDate, procedureSnapshot: performedProcedures.serviceSnapshot,
      })
        .from(endoSessions)
        .innerJoin(memberships, eq(memberships.id, endoSessions.providerId))
        .leftJoin(performedProcedures, eq(performedProcedures.id, endoSessions.performedProcedureId))
        .where(eq(endoSessions.treatmentId, treatmentId))
        .orderBy(asc(endoSessions.performedOn), asc(endoSessions.createdAt)),
      treatment.completedByUserId
        ? tx.select({ name: users.fullName }).from(users).where(eq(users.id, treatment.completedByUserId)).limit(1)
        : Promise.resolve([]),
    ]);
    const canals: Array<EndoCanal & { id: string }> = canalRows
      .map((canal) => ({
        id: canal.id, name: canal.name as EndoCanal["name"], referencePoint: canal.referencePoint,
        workingLengthTenths: canal.workingLengthTenths, lengthMethod: canal.lengthMethod as EndoCanal["lengthMethod"],
        masterFileSize: canal.masterFileSize, masterTaper: canal.masterTaper, removed: canal.removed,
      }))
      .sort((a, b) => canalOrder(treatment.toothNumber)(a.name) - canalOrder(treatment.toothNumber)(b.name));
    const sessions = sessionRows.map((item) => ({
      ...item.session, steps: item.session.steps as SessionStep[], providerName: item.providerName, providerTitle: item.providerTitle,
      procedure: item.procedureSnapshot ? { serviceDate: item.procedureDate!, snapshot: item.procedureSnapshot } : null,
    }));
    const procedures = treatment.status === "open"
      ? await tx.select({ id: performedProcedures.id, serviceDate: performedProcedures.serviceDate, snapshot: performedProcedures.serviceSnapshot })
        .from(performedProcedures)
        .where(and(
          eq(performedProcedures.patientId, treatment.patientId), eq(performedProcedures.status, "completed"),
          or(isNull(performedProcedures.toothNumber), eq(performedProcedures.toothNumber, treatment.toothNumber)),
          sql`${performedProcedures.serviceDate} >= ${treatment.startedOn}`,
        ))
        .orderBy(desc(performedProcedures.serviceDate), desc(performedProcedures.createdAt))
        .limit(30)
      : [];
    const facts = sessions.map((session) => ({ steps: session.steps, enteredInError: session.enteredInError, performedOn: session.performedOn }));
    return {
      ...row, completerName: completer[0]?.name ?? null, canals, sessions, procedures,
      usualCanals: usualCanals(treatment.toothNumber), gaps: completionGaps(canals, facts),
    };
  });
}

/** Opens a root canal treatment of one tooth. A tooth has at most one open treatment. */
export async function createEndoTreatment(ctx: ClinicContext, patientId: string, input: EndoTreatmentInput) {
  recordAccess(ctx);
  if (input.startedOn > todayInZone(ctx.organization.timezone)) throw new EndoError("futureDate");
  if (!UUID.test(patientId)) throw new EndoError("patientUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [patient] = await tx.select({ status: patients.status }).from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!patient || patient.status === "archived" || patient.status === "deceased") throw new EndoError("patientUnavailable");
    await activeProvider(tx, input.providerId);
    // Serialises openings for this patient so two people cannot open the same tooth at once.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`endo:${patientId}`}, 0))`);
    const [open] = await tx.select({ id: endoTreatments.id }).from(endoTreatments)
      .where(and(eq(endoTreatments.patientId, patientId), eq(endoTreatments.toothNumber, input.toothNumber), eq(endoTreatments.status, "open"))).limit(1);
    if (open) throw new EndoError("alreadyOpen");
    const [treatment] = await tx.insert(endoTreatments).values({
      organizationId: ctx.organizationId, patientId, toothNumber: input.toothNumber, kind: input.kind,
      pulpDiagnosis: input.pulpDiagnosis, apicalDiagnosis: input.apicalDiagnosis, startedOn: input.startedOn,
      providerId: input.providerId, note: input.note, createdByUserId: ctx.userId,
    }).returning({ id: endoTreatments.id });
    await audit(tx, { ...staff(ctx), action: "endodontic.treatment_opened", entityType: "endo_treatment", entityId: treatment!.id, patientId });
    return treatment!.id;
  });
}

/** Changes kind, diagnoses, start, practitioner or comment of an open treatment. */
export async function updateEndoDetails(ctx: ClinicContext, treatmentId: string, input: EndoDetailsInput) {
  recordAccess(ctx);
  if (input.startedOn > todayInZone(ctx.organization.timezone)) throw new EndoError("futureDate");
  return tenantTx(ctx, async (tx) => {
    const treatment = await lockOpen(tx, treatmentId);
    await activeProvider(tx, input.providerId);
    const [first] = await tx.select({ on: sql<string | null>`min(${endoSessions.performedOn})::text` }).from(endoSessions)
      .where(and(eq(endoSessions.treatmentId, treatmentId), eq(endoSessions.enteredInError, false)));
    if (first?.on && input.startedOn > first.on) throw new EndoError("sessionBeforeStart");
    await tx.update(endoTreatments).set({
      kind: input.kind, pulpDiagnosis: input.pulpDiagnosis, apicalDiagnosis: input.apicalDiagnosis, startedOn: input.startedOn,
      providerId: input.providerId, note: input.note, updatedAt: new Date(), version: sql`${endoTreatments.version} + 1`,
    }).where(eq(endoTreatments.id, treatmentId));
    return treatment.patientId;
  });
}

/** Adds or updates a canal of an open treatment (the database keeps who changed it). */
export async function saveEndoCanal(ctx: ClinicContext, treatmentId: string, canal: EndoCanalInput) {
  recordAccess(ctx);
  return tenantTx(ctx, async (tx) => {
    const treatment = await lockOpen(tx, treatmentId);
    const values = {
      referencePoint: canal.referencePoint, workingLengthTenths: canal.workingLengthTenths, lengthMethod: canal.lengthMethod,
      masterFileSize: canal.masterFileSize, masterTaper: canal.masterTaper, removed: false,
      updatedByUserId: ctx.userId, updatedAt: new Date(),
    };
    await tx.insert(endoCanals)
      .values({ organizationId: ctx.organizationId, treatmentId, name: canal.name, ...values })
      .onConflictDoUpdate({ target: [endoCanals.treatmentId, endoCanals.name], set: values });
    await bump(tx, treatmentId);
    return treatment.patientId;
  });
}

/** A canal added by mistake is kept, marked removed; saving it again brings it back. */
export async function removeEndoCanal(ctx: ClinicContext, treatmentId: string, name: string) {
  recordAccess(ctx);
  return tenantTx(ctx, async (tx) => {
    const treatment = await lockOpen(tx, treatmentId);
    const [canal] = await tx.update(endoCanals).set({ removed: true, updatedByUserId: ctx.userId, updatedAt: new Date() })
      .where(and(eq(endoCanals.treatmentId, treatmentId), eq(endoCanals.name, name))).returning({ id: endoCanals.id });
    if (!canal) throw new EndoError("canalUnavailable");
    await bump(tx, treatmentId);
    return treatment.patientId;
  });
}

/** Records one session. Sessions are never edited: a wrong one is marked entered in error. */
export async function recordEndoSession(ctx: ClinicContext, treatmentId: string, input: EndoSessionInput) {
  recordAccess(ctx);
  if (input.performedOn > todayInZone(ctx.organization.timezone)) throw new EndoError("futureDate");
  return tenantTx(ctx, async (tx) => {
    const treatment = await lockOpen(tx, treatmentId);
    if (input.performedOn < treatment.startedOn) throw new EndoError("sessionBeforeStart");
    await activeProvider(tx, input.providerId);
    if (input.performedProcedureId) {
      const [procedure] = await tx.select({ id: performedProcedures.id }).from(performedProcedures).where(and(
        eq(performedProcedures.id, input.performedProcedureId), eq(performedProcedures.patientId, treatment.patientId),
        eq(performedProcedures.status, "completed"),
        or(isNull(performedProcedures.toothNumber), eq(performedProcedures.toothNumber, treatment.toothNumber)),
      )).limit(1);
      if (!procedure) throw new EndoError("procedureUnavailable");
    }
    const [session] = await tx.insert(endoSessions).values({
      organizationId: ctx.organizationId, treatmentId, performedOn: input.performedOn, providerId: input.providerId,
      performedProcedureId: input.performedProcedureId, steps: input.steps, irrigants: input.irrigants,
      medication: input.medication, obturationTechnique: input.obturationTechnique, sealer: input.sealer,
      note: input.note, createdByUserId: ctx.userId,
    }).returning({ id: endoSessions.id });
    await bump(tx, treatmentId);
    await audit(tx, {
      ...staff(ctx), action: "endodontic.session_recorded", entityType: "endo_session", entityId: session!.id,
      patientId: treatment.patientId, metadata: { treatmentId },
    });
    return treatment.patientId;
  });
}

export async function markEndoSessionInError(ctx: ClinicContext, sessionId: string, reason: string) {
  recordAccess(ctx);
  const cleaned = reason.trim();
  if (!cleaned) throw new EndoError("reasonRequired");
  if (!UUID.test(sessionId)) throw new EndoError("sessionUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [session] = await tx.select().from(endoSessions).where(eq(endoSessions.id, sessionId)).limit(1);
    if (!session || session.enteredInError) throw new EndoError("sessionUnavailable");
    const treatment = await lockOpen(tx, session.treatmentId);
    await tx.update(endoSessions).set({ enteredInError: true, errorReason: cleaned.slice(0, 1000) }).where(eq(endoSessions.id, sessionId));
    await bump(tx, session.treatmentId);
    await audit(tx, {
      ...staff(ctx), action: "endodontic.session_entered_in_error", entityType: "endo_session", entityId: sessionId,
      patientId: treatment.patientId, metadata: { treatmentId: session.treatmentId },
    });
    return { patientId: treatment.patientId, treatmentId: session.treatmentId };
  });
}

/**
 * Completes the treatment on the date of its last obturation. Every canal needs a working length and one session an
 * obturation. The tooth chart gets a root canal finding unless the tooth already shows one (a retreatment).
 */
export async function completeEndoTreatment(ctx: ClinicContext, treatmentId: string, attested: boolean) {
  signAccess(ctx);
  if (!attested) throw new EndoError("attestationRequired");
  return tenantTx(ctx, async (tx) => {
    const treatment = await lockOpen(tx, treatmentId);
    const [canals, sessions] = await Promise.all([
      tx.select().from(endoCanals).where(eq(endoCanals.treatmentId, treatmentId)),
      tx.select().from(endoSessions).where(eq(endoSessions.treatmentId, treatmentId)).orderBy(asc(endoSessions.performedOn), asc(endoSessions.createdAt)),
    ]);
    const facts = sessions.map((s) => ({ steps: s.steps as SessionStep[], enteredInError: s.enteredInError, performedOn: s.performedOn }));
    const gaps = completionGaps(canals.map((c) => ({
      name: c.name as EndoCanal["name"], referencePoint: c.referencePoint, workingLengthTenths: c.workingLengthTenths,
      lengthMethod: c.lengthMethod as EndoCanal["lengthMethod"], masterFileSize: c.masterFileSize, masterTaper: c.masterTaper, removed: c.removed,
    })), facts);
    if (gaps.length) throw new EndoError("incomplete");
    const completedOn = obturationDate(facts)!;
    await tx.update(endoTreatments).set({
      status: "completed", completedOn, completedByUserId: ctx.userId, completedAt: new Date(),
      updatedAt: new Date(), version: sql`${endoTreatments.version} + 1`,
    }).where(eq(endoTreatments.id, treatmentId));
    await audit(tx, { ...staff(ctx), action: "endodontic.treatment_completed", entityType: "endo_treatment", entityId: treatmentId, patientId: treatment.patientId });

    const findings = await tx
      .select({ id: odontogramFindings.id, kind: odontogramFindings.kind, status: odontogramFindings.status, supersedesId: odontogramFindings.supersedesId })
      .from(odontogramFindings)
      .where(and(eq(odontogramFindings.patientId, treatment.patientId), eq(odontogramFindings.toothNumber, treatment.toothNumber)));
    const superseded = new Set(findings.flatMap((f) => (f.supersedesId ? [f.supersedesId] : [])));
    const shown = findings.some((f) => !superseded.has(f.id) && f.status === "active" && f.kind === "root_canal");
    if (!shown) {
      const obturation = [...sessions].reverse().find((s) => !s.enteredInError && (s.steps as string[]).includes("obturation"))!;
      // The finding names the procedure only when the procedure is on this very tooth (the odontogram's own rule).
      const [procedure] = obturation.performedProcedureId
        ? await tx.select({ id: performedProcedures.id }).from(performedProcedures).where(and(
          eq(performedProcedures.id, obturation.performedProcedureId), eq(performedProcedures.toothNumber, treatment.toothNumber),
        )).limit(1)
        : [];
      const [finding] = await tx.insert(odontogramFindings).values({
        organizationId: ctx.organizationId, patientId: treatment.patientId, toothNumber: treatment.toothNumber,
        kind: "root_canal", observedOn: completedOn, providerId: obturation.providerId,
        performedProcedureId: procedure?.id ?? null, createdByUserId: ctx.userId,
      }).returning({ id: odontogramFindings.id });
      await audit(tx, {
        ...staff(ctx), action: "odontogram.finding_created", entityType: "odontogram_finding", entityId: finding!.id,
        patientId: treatment.patientId, metadata: { source: "endodontic" },
      });
    }
    return treatment.patientId;
  });
}

/** An open treatment that will not be finished here (extraction, referral) closes with the reason. */
export async function abandonEndoTreatment(ctx: ClinicContext, treatmentId: string, reason: string) {
  recordAccess(ctx);
  const cleaned = reason.trim();
  if (!cleaned) throw new EndoError("reasonRequired");
  return tenantTx(ctx, async (tx) => {
    const treatment = await lockOpen(tx, treatmentId);
    await tx.update(endoTreatments).set({
      status: "abandoned", closingReason: cleaned.slice(0, 1000), updatedAt: new Date(), version: sql`${endoTreatments.version} + 1`,
    }).where(eq(endoTreatments.id, treatmentId));
    await audit(tx, { ...staff(ctx), action: "endodontic.treatment_abandoned", entityType: "endo_treatment", entityId: treatmentId, patientId: treatment.patientId });
    return treatment.patientId;
  });
}

/** A completed treatment found to be wrong stays readable, marked entered in error with the reason. */
export async function markEndoTreatmentInError(ctx: ClinicContext, treatmentId: string, reason: string) {
  signAccess(ctx);
  const cleaned = reason.trim();
  if (!cleaned) throw new EndoError("reasonRequired");
  return tenantTx(ctx, async (tx) => {
    const treatment = await lockTreatment(tx, treatmentId);
    if (treatment.status !== "completed") throw new EndoError("notCompleted");
    await tx.update(endoTreatments).set({
      status: "entered_in_error", closingReason: cleaned.slice(0, 1000), updatedAt: new Date(), version: sql`${endoTreatments.version} + 1`,
    }).where(eq(endoTreatments.id, treatmentId));
    await audit(tx, { ...staff(ctx), action: "endodontic.treatment_entered_in_error", entityType: "endo_treatment", entityId: treatmentId, patientId: treatment.patientId });
    return treatment.patientId;
  });
}
