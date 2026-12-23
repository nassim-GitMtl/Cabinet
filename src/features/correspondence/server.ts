import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { todayInZone } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { normalizePracticeSpecialties, parsePracticeSpecialties, type PracticeSpecialty } from "@/lib/practice-specialties";
import { WILAYAS } from "@/lib/wilayas";
import { audit } from "@/server/audit";
import { can, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import {
  clinicalFiles,
  correspondents,
  medicalDocuments,
  memberships,
  patientReferralEvents,
  patientReferrals,
  patients,
} from "@/server/db/schema";
import { patientDisplayName } from "@/features/patients/display";
import {
  cleanText,
  CORRESPONDENT_KINDS,
  CorrespondenceError,
  looksLikeEmail,
  nextReferralSteps,
  REFERRAL_DIRECTIONS,
  referralStatus,
  TEXT_LIMITS as L,
  URGENCIES,
  type CorrespondentKind,
  type ReferralDirection,
  type ReferralEventKind,
  type ReferralStatus,
  type Urgency,
} from "./model";

export { CorrespondenceError } from "./model";

const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });
const lock = (tx: Tx, key: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
const oneOf = <T extends string>(list: readonly T[], value: unknown, code: string): T => {
  if (typeof value !== "string" || !(list as readonly string[]).includes(value)) throw new CorrespondenceError(code);
  return value as T;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ids come from forms: anything that is not an id is refused as "unavailable", never sent to the database. */
const idOf = (value: string | null | undefined, code: string) => {
  if (!value) return null;
  if (!UUID.test(value)) throw new CorrespondenceError(code);
  return value;
};
const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

// ---------------------------------------------------------------------------------------------------------------
// Correspondent directory

export type CorrespondentInput = {
  kind: string;
  name: string;
  specialty?: string | null;
  wilayaCode?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
};

export type CorrespondentRow = {
  id: string;
  kind: CorrespondentKind;
  name: string;
  specialty: string | null;
  wilayaCode: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  isActive: boolean;
  referrals: number;
};

function cleanCorrespondent(input: CorrespondentInput) {
  const name = cleanText(input.name, L.name);
  if (!name) throw new CorrespondenceError("nameRequired");
  const wilayaCode = cleanText(input.wilayaCode, 2);
  if (wilayaCode && !WILAYAS.some((w) => w.code === wilayaCode)) throw new CorrespondenceError("invalid");
  const email = cleanText(input.email, L.email);
  if (email && !looksLikeEmail(email)) throw new CorrespondenceError("emailInvalid");
  return {
    kind: oneOf(CORRESPONDENT_KINDS, input.kind, "invalid"),
    name,
    specialty: cleanText(input.specialty, L.specialty),
    wilayaCode,
    address: cleanText(input.address, L.address),
    phone: cleanText(input.phone, L.phone),
    email,
    notes: cleanText(input.notes, L.notes),
  };
}

/** The clinic's correspondents, active first then by name, with how many referrals each one has. */
export async function listCorrespondents(ctx: ClinicContext, options: { includeInactive?: boolean } = {}): Promise<CorrespondentRow[]> {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const [rows, counts] = await Promise.all([
      tx
        .select()
        .from(correspondents)
        .where(options.includeInactive ? undefined : eq(correspondents.isActive, true))
        .orderBy(desc(correspondents.isActive), asc(sql`lower(${correspondents.name})`)),
      tx
        .select({ id: patientReferrals.correspondentId, n: sql<number>`count(*)::int` })
        .from(patientReferrals)
        .where(isNotNull(patientReferrals.correspondentId))
        .groupBy(patientReferrals.correspondentId),
    ]);
    const referrals = new Map(counts.map((c) => [c.id, Number(c.n)]));
    return rows.map((row) => ({
      id: row.id, kind: row.kind, name: row.name, specialty: row.specialty, wilayaCode: row.wilayaCode, address: row.address,
      phone: row.phone, email: row.email, notes: row.notes, isActive: row.isActive, referrals: referrals.get(row.id) ?? 0,
    }));
  });
}

/** Adds a correspondent (id null) or updates one. Past referrals keep the name recorded on their day. */
export async function saveCorrespondent(ctx: ClinicContext, id: string | null, input: CorrespondentInput): Promise<string> {
  requirePermission(ctx, "clinical.write");
  idOf(id, "correspondentUnavailable");
  const values = cleanCorrespondent(input);
  return tenantTx(ctx, async (tx) => {
    if (!id) {
      const [row] = await tx
        .insert(correspondents)
        .values({ organizationId: ctx.organizationId, ...values, createdByUserId: ctx.userId })
        .returning({ id: correspondents.id });
      await audit(tx, { ...staff(ctx), action: "correspondent.created", entityType: "correspondent", entityId: row!.id, metadata: { kind: values.kind } });
      return row!.id;
    }
    const [row] = await tx
      .update(correspondents)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(correspondents.id, id))
      .returning({ id: correspondents.id });
    if (!row) throw new CorrespondenceError("correspondentUnavailable");
    await audit(tx, { ...staff(ctx), action: "correspondent.updated", entityType: "correspondent", entityId: id, metadata: { kind: values.kind } });
    return id;
  });
}

/** Archives a correspondent (hidden from new referrals, kept for the old ones) or brings it back. */
export async function setCorrespondentActive(ctx: ClinicContext, id: string, isActive: boolean) {
  requirePermission(ctx, "clinical.write");
  idOf(id, "correspondentUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(correspondents)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(correspondents.id, id), eq(correspondents.isActive, !isActive)))
      .returning({ id: correspondents.id });
    if (!row) throw new CorrespondenceError("correspondentUnavailable");
    await audit(tx, {
      ...staff(ctx),
      action: isActive ? "correspondent.restored" : "correspondent.archived",
      entityType: "correspondent",
      entityId: id,
      metadata: {},
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Referrals

export type ReferralInput = {
  direction: string;
  urgency?: string | null;
  reason: string;
  referredOn?: string | null;
  /** Outgoing and incoming: a directory entry, or a name typed for a one-off correspondent. */
  correspondentId?: string | null;
  correspondentName?: string | null;
  /** Internal: the receiving specialty and, optionally, the colleague. */
  toSpecialty?: string | null;
  toProviderId?: string | null;
  /** Incoming: the clinic doctor who will see the patient (defaults to nobody in particular). */
  providerId?: string | null;
  letterDocumentId?: string | null;
  letterFileId?: string | null;
};

async function requireOpenPatient(tx: Tx, patientId: string) {
  const [patient] = await tx
    .select({ id: patients.id, status: patients.status, deceasedAt: patients.deceasedAt })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  if (!patient) throw new CorrespondenceError("patientUnavailable");
  if (patient.status === "archived") throw new CorrespondenceError("patientUnavailable");
  return patient;
}

async function requireMember(tx: Tx, membershipId: string, specialty?: PracticeSpecialty) {
  const [member] = await tx
    .select({ id: memberships.id, status: memberships.status, practiceSpecialties: memberships.practiceSpecialties })
    .from(memberships)
    .where(eq(memberships.id, membershipId))
    .limit(1);
  if (!member || member.status !== "active") throw new CorrespondenceError("providerUnavailable");
  if (specialty && member.practiceSpecialties.length && !member.practiceSpecialties.includes(specialty)) {
    throw new CorrespondenceError("providerSpecialty");
  }
  return member;
}

/** Records a referral. It is never changed afterwards: its follow-up is a series of events. */
export async function createReferral(ctx: ClinicContext, patientId: string, input: ReferralInput): Promise<string> {
  requirePermission(ctx, "clinical.write");
  const direction = oneOf(REFERRAL_DIRECTIONS, input.direction, "invalid");
  const urgency: Urgency = input.urgency ? oneOf(URGENCIES, input.urgency, "invalid") : "routine";
  const reason = cleanText(input.reason, L.reason);
  if (!reason) throw new CorrespondenceError("reasonRequired");
  const today = todayInZone(ctx.organization.timezone);
  const referredOn = input.referredOn || today;
  if (!isDate(referredOn) || referredOn > today) throw new CorrespondenceError("dateInvalid");
  idOf(input.correspondentId, "correspondentUnavailable");
  idOf(input.toProviderId, "providerUnavailable");
  idOf(input.providerId, "providerUnavailable");
  idOf(input.letterDocumentId, "documentUnavailable");
  idOf(input.letterFileId, "fileUnavailable");

  return tenantTx(ctx, async (tx) => {
    await requireOpenPatient(tx, patientId);
    let correspondentId: string | null = null;
    let correspondentName: string | null = null;
    let toSpecialty: PracticeSpecialty | null = null;
    let toProviderId: string | null = null;
    let providerId: string | null = ctx.membershipId;

    if (direction === "internal") {
      const [specialty] = parsePracticeSpecialties([input.toSpecialty]);
      if (!specialty || !ctx.organization.practiceSpecialties.includes(specialty)) {
        throw new CorrespondenceError("specialtyRequired");
      }
      toSpecialty = specialty;
      if (input.toProviderId) {
        if (input.toProviderId === ctx.membershipId) throw new CorrespondenceError("selfReferral");
        toProviderId = (await requireMember(tx, input.toProviderId, specialty)).id;
      }
    } else {
      if (input.correspondentId) {
        const [row] = await tx
          .select({ id: correspondents.id, name: correspondents.name, isActive: correspondents.isActive })
          .from(correspondents)
          .where(eq(correspondents.id, input.correspondentId))
          .limit(1);
        if (!row || !row.isActive) throw new CorrespondenceError("correspondentUnavailable");
        correspondentId = row.id;
        correspondentName = row.name;
      } else {
        correspondentName = cleanText(input.correspondentName, L.name);
      }
      if (!correspondentName) throw new CorrespondenceError("correspondentRequired");
      if (direction === "incoming") providerId = input.providerId ? (await requireMember(tx, input.providerId)).id : null;
    }

    let letterDocumentId: string | null = null;
    if (input.letterDocumentId && direction !== "incoming") {
      const [doc] = await tx
        .select({ id: medicalDocuments.id, patientId: medicalDocuments.patientId })
        .from(medicalDocuments)
        .where(eq(medicalDocuments.id, input.letterDocumentId))
        .limit(1);
      if (!doc || doc.patientId !== patientId) throw new CorrespondenceError("documentUnavailable");
      letterDocumentId = doc.id;
    }
    let letterFileId: string | null = null;
    if (input.letterFileId && direction === "incoming") {
      letterFileId = await requireFile(tx, ctx, input.letterFileId, patientId);
    }

    const [row] = await tx
      .insert(patientReferrals)
      .values({
        organizationId: ctx.organizationId,
        patientId,
        direction,
        correspondentId,
        correspondentName,
        toSpecialty,
        toProviderId,
        providerId,
        reason,
        urgency,
        referredOn,
        letterDocumentId,
        letterFileId,
        createdByUserId: ctx.userId,
      })
      .returning({ id: patientReferrals.id });
    await audit(tx, {
      ...staff(ctx),
      action: "patient_referral.created",
      entityType: "patient_referral",
      entityId: row!.id,
      patientId,
      metadata: { direction, urgency, toSpecialty, directory: correspondentId !== null },
    });
    return row!.id;
  });
}

async function requireFile(tx: Tx, ctx: ClinicContext, fileId: string, patientId: string) {
  requirePermission(ctx, "clinical.images.read");
  const [file] = await tx.select({ id: clinicalFiles.id, patientId: clinicalFiles.patientId }).from(clinicalFiles).where(eq(clinicalFiles.id, fileId)).limit(1);
  if (!file || file.patientId !== patientId) throw new CorrespondenceError("fileUnavailable");
  return file.id;
}

export type ReferralEventInput = {
  kind: string;
  occurredOn?: string | null;
  note?: string | null;
  fileId?: string | null;
  documentId?: string | null;
};

const EVENT_ACTIONS: Record<ReferralEventKind, string> = {
  sent: "patient_referral.sent",
  seen: "patient_referral.seen",
  report_received: "patient_referral.report_received",
  report_sent: "patient_referral.report_sent",
  cancelled: "patient_referral.cancelled",
};

/** Moves a referral forward (a step may be skipped, never undone) or cancels it with a reason. */
export async function recordReferralEvent(ctx: ClinicContext, referralId: string, input: ReferralEventInput) {
  requirePermission(ctx, "clinical.write");
  const kind = oneOf(Object.keys(EVENT_ACTIONS) as ReferralEventKind[], input.kind, "invalid");
  const today = todayInZone(ctx.organization.timezone);
  const occurredOn = input.occurredOn || today;
  if (!isDate(occurredOn) || occurredOn > today) throw new CorrespondenceError("dateInvalid");
  const note = cleanText(input.note, L.note);
  if (kind === "cancelled" && !note) throw new CorrespondenceError("reasonRequired");
  idOf(referralId, "referralUnavailable");
  idOf(input.fileId, "fileUnavailable");
  idOf(input.documentId, "documentUnavailable");

  return tenantTx(ctx, async (tx) => {
    await lock(tx, `patient-referral:${referralId}`);
    const [referral] = await tx.select().from(patientReferrals).where(eq(patientReferrals.id, referralId)).limit(1);
    if (!referral) throw new CorrespondenceError("referralUnavailable");
    if (occurredOn < referral.referredOn) throw new CorrespondenceError("dateBeforeReferral");
    const events = await tx
      .select({ kind: patientReferralEvents.kind })
      .from(patientReferralEvents)
      .where(eq(patientReferralEvents.referralId, referralId))
      .orderBy(asc(patientReferralEvents.recordedAt));
    if (!nextReferralSteps(referral.direction, events).includes(kind)) throw new CorrespondenceError("stepUnavailable");

    const reportStep = kind === "report_received" || kind === "report_sent";
    const fileId = reportStep && input.fileId ? await requireFile(tx, ctx, input.fileId, referral.patientId) : null;
    let documentId: string | null = null;
    if (kind === "report_sent" && input.documentId) {
      const [doc] = await tx
        .select({ id: medicalDocuments.id, patientId: medicalDocuments.patientId })
        .from(medicalDocuments)
        .where(eq(medicalDocuments.id, input.documentId))
        .limit(1);
      if (!doc || doc.patientId !== referral.patientId) throw new CorrespondenceError("documentUnavailable");
      documentId = doc.id;
    }
    await tx.insert(patientReferralEvents).values({
      organizationId: ctx.organizationId,
      referralId,
      kind,
      occurredOn,
      note,
      fileId,
      documentId,
      createdByUserId: ctx.userId,
    });
    await audit(tx, {
      ...staff(ctx),
      action: EVENT_ACTIONS[kind],
      entityType: "patient_referral",
      entityId: referralId,
      patientId: referral.patientId,
      metadata: { direction: referral.direction, attachment: fileId !== null || documentId !== null },
    });
  });
}

export type ReferralEventRow = {
  kind: ReferralEventKind;
  occurredOn: string;
  note: string | null;
  file: { id: string; title: string } | null;
  document: { id: string; number: string; title: string } | null;
};

export type ReferralRow = {
  id: string;
  patientId: string;
  direction: ReferralDirection;
  urgency: Urgency;
  reason: string;
  referredOn: string;
  correspondent: { id: string | null; name: string; kind: CorrespondentKind | null; specialty: string | null; phone: string | null } | null;
  toSpecialty: PracticeSpecialty | null;
  toProvider: string | null;
  provider: string | null;
  letterDocument: { id: string; number: string; title: string } | null;
  letterFile: { id: string; title: string } | null;
  status: ReferralStatus;
  events: ReferralEventRow[];
  nextSteps: ReferralEventKind[];
};

async function referralRows(tx: Tx, ctx: ClinicContext, rows: (typeof patientReferrals.$inferSelect)[]): Promise<ReferralRow[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const events = await tx.select().from(patientReferralEvents).where(inArray(patientReferralEvents.referralId, ids)).orderBy(asc(patientReferralEvents.recordedAt));
  const memberIds = [...new Set(rows.flatMap((r) => [r.providerId, r.toProviderId]).filter((x): x is string => !!x))];
  const correspondentIds = [...new Set(rows.map((r) => r.correspondentId).filter((x): x is string => !!x))];
  const documentIds = [...new Set([...rows.map((r) => r.letterDocumentId), ...events.map((e) => e.documentId)].filter((x): x is string => !!x))];
  // Scanned letters and reports are shown only to members who may open patient files.
  const showFiles = can(ctx, "clinical.images.read");
  const fileIds = showFiles ? [...new Set([...rows.map((r) => r.letterFileId), ...events.map((e) => e.fileId)].filter((x): x is string => !!x))] : [];
  const [members, people, documents, files] = await Promise.all([
    memberIds.length
      ? tx.select({ id: memberships.id, name: memberships.displayName, title: memberships.title }).from(memberships).where(inArray(memberships.id, memberIds))
      : [],
    correspondentIds.length
      ? tx.select({ id: correspondents.id, kind: correspondents.kind, specialty: correspondents.specialty, phone: correspondents.phone }).from(correspondents).where(inArray(correspondents.id, correspondentIds))
      : [],
    documentIds.length
      ? tx.select({ id: medicalDocuments.id, number: medicalDocuments.number, title: medicalDocuments.title }).from(medicalDocuments).where(inArray(medicalDocuments.id, documentIds))
      : [],
    fileIds.length
      ? tx.select({ id: clinicalFiles.id, title: clinicalFiles.title, filename: clinicalFiles.originalFilename }).from(clinicalFiles).where(inArray(clinicalFiles.id, fileIds))
      : [],
  ]);
  const memberName = new Map(members.map((m) => [m.id, withTitle(m.title, m.name)]));
  const person = new Map(people.map((p) => [p.id, p]));
  const document = new Map(documents.map((d) => [d.id, d]));
  const file = new Map(files.map((f) => [f.id, { id: f.id, title: f.title || f.filename }]));
  return rows.map((row) => {
    const own = events.filter((e) => e.referralId === row.id);
    const info = row.correspondentId ? person.get(row.correspondentId) : undefined;
    return {
      id: row.id,
      patientId: row.patientId,
      direction: row.direction,
      urgency: row.urgency,
      reason: row.reason,
      referredOn: row.referredOn,
      correspondent: row.correspondentName
        ? { id: row.correspondentId, name: row.correspondentName, kind: info?.kind ?? null, specialty: info?.specialty ?? null, phone: info?.phone ?? null }
        : null,
      toSpecialty: (row.toSpecialty as PracticeSpecialty | null) ?? null,
      toProvider: row.toProviderId ? memberName.get(row.toProviderId) ?? null : null,
      provider: row.providerId ? memberName.get(row.providerId) ?? null : null,
      letterDocument: row.letterDocumentId ? document.get(row.letterDocumentId) ?? null : null,
      letterFile: row.letterFileId ? file.get(row.letterFileId) ?? null : null,
      status: referralStatus(own),
      events: own.map((e) => ({
        kind: e.kind,
        occurredOn: e.occurredOn,
        note: e.note,
        file: e.fileId ? file.get(e.fileId) ?? null : null,
        document: e.documentId ? document.get(e.documentId) ?? null : null,
      })),
      nextSteps: nextReferralSteps(row.direction, own),
    };
  });
}

/** The patient's referrals, newest first, with their follow-up. */
export async function listPatientReferrals(ctx: ClinicContext, patientId: string): Promise<ReferralRow[]> {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const rows = await tx
      .select()
      .from(patientReferrals)
      .where(eq(patientReferrals.patientId, patientId))
      .orderBy(desc(patientReferrals.referredOn), desc(patientReferrals.createdAt));
    return referralRows(tx, ctx, rows);
  });
}

export type OpenReferral = ReferralRow & { patientName: string };

/**
 * Referrals still waiting on someone: internal ones addressed to one of my specialties (or to me) that were not
 * answered, and outgoing ones whose report has not come back.
 */
export async function listOpenReferrals(ctx: ClinicContext): Promise<{ toAnswer: OpenReferral[]; awaitingReport: OpenReferral[] }> {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const closed = sql`exists (select 1 from ${patientReferralEvents} e where e.referral_id = ${patientReferrals.id}
      and e.kind in ('cancelled', 'report_sent', 'report_received'))`;
    const specialties = ctx.practiceSpecialties as string[];
    const rows = await tx
      .select({ referral: patientReferrals, patient: patients })
      .from(patientReferrals)
      .innerJoin(patients, eq(patients.id, patientReferrals.patientId))
      .where(
        and(
          sql`not ${closed}`,
          sql`(
            (${patientReferrals.direction} = 'internal' and (${patientReferrals.toProviderId} = ${ctx.membershipId}
              or (${patientReferrals.toProviderId} is null and ${patientReferrals.toSpecialty} = any(${sql.param(specialties)}::text[])
                  and ${patientReferrals.providerId} is distinct from ${ctx.membershipId})))
            or ${patientReferrals.direction} = 'outgoing'
          )`,
        ),
      )
      .orderBy(desc(sql`${patientReferrals.urgency} = 'urgent'`), asc(patientReferrals.referredOn))
      .limit(200);
    const detailed = await referralRows(tx, ctx, rows.map((r) => r.referral));
    const names = new Map(rows.map((r) => [r.referral.id, patientDisplayName(r.patient)]));
    const withName = detailed.map((row) => ({ ...row, patientName: names.get(row.id) ?? "" }));
    return {
      toAnswer: withName.filter((r) => r.direction === "internal"),
      // Not yet sent stays on the patient file: the list is for what is out of the clinic's hands.
      awaitingReport: withName.filter((r) => r.direction === "outgoing" && r.status !== "created"),
    };
  });
}

/** Who can be named on an internal referral: active members of the clinic, with their specialties. */
export async function referralColleagues(ctx: ClinicContext) {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const rows = await tx
      .select({ id: memberships.id, name: memberships.displayName, title: memberships.title, specialties: memberships.practiceSpecialties })
      .from(memberships)
      .where(and(eq(memberships.status, "active"), eq(memberships.isProvider, true)))
      .orderBy(asc(memberships.displayName));
    return rows
      .filter((r) => r.id !== ctx.membershipId)
      .map((r) => ({ id: r.id, name: withTitle(r.title, r.name), specialties: normalizePracticeSpecialties(r.specialties) }));
  });
}
