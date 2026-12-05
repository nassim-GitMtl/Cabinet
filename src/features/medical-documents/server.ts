import "server-only";

import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { createTranslator } from "next-intl";
import arMessages from "../../../messages/ar.json";
import enMessages from "../../../messages/en.json";
import frMessages from "../../../messages/fr.json";
import { patientArabicName, patientDisplayName } from "@/features/patients/display";
import { visitEncounterFor } from "@/features/clinical-core/visit-encounter";
import { ageOn, formatDateOnly, parseDateOnly, todayInZone } from "@/lib/dates";
import { audit } from "@/server/audit";
import { can, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import { db } from "@/server/db/client";
import {
  legalEntities,
  medicalDocumentEvents,
  medicalDocumentTemplates,
  medicalDocuments,
  memberships,
  patients,
  type IssuerSnapshot,
} from "@/server/db/schema";
import { nextCounter } from "@/server/db/tenant";
import {
  builtinTemplateId,
  documentNumber,
  KIND_FIELDS,
  leaveEndDate,
  MEDICAL_DOCUMENT_KINDS,
  MEDICAL_DOCUMENT_LANGUAGES,
  renderTemplate,
  type DocumentFieldKey,
  type MedicalDocumentKind,
  type MedicalDocumentLanguage,
  type Placeholder,
} from "./model";
import { withTitle } from "@/lib/person-name";

export class MedicalDocumentError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });

const translators = {
  fr: createTranslator({ locale: "fr", messages: frMessages }),
  ar: createTranslator({ locale: "ar", messages: arMessages }),
  en: createTranslator({ locale: "en", messages: enMessages }),
};

/** The text Cuspide ships for a kind, in the language of the document (not the staff member's screen). */
export function builtinTemplate(kind: MedicalDocumentKind, language: MedicalDocumentLanguage) {
  const t = translators[language];
  return {
    title: t.raw(`medicalDocuments.builtin.${kind}.title` as never) as string,
    body: t.raw(`medicalDocuments.builtin.${kind}.body` as never) as string,
  };
}

export type TemplateOption = {
  id: string;
  kind: MedicalDocumentKind;
  language: MedicalDocumentLanguage;
  /** Null for the built-in text. */
  name: string | null;
  title: string;
  body: string;
  isActive: boolean;
};

function isKind(value: unknown): value is MedicalDocumentKind {
  return (MEDICAL_DOCUMENT_KINDS as readonly unknown[]).includes(value);
}
function isLanguage(value: unknown): value is MedicalDocumentLanguage {
  return (MEDICAL_DOCUMENT_LANGUAGES as readonly unknown[]).includes(value);
}

/** Built-in texts for every kind and language, then the clinic's own copies (active first). */
export async function listTemplates(ctx: ClinicContext, options: { includeInactive?: boolean } = {}): Promise<TemplateOption[]> {
  requirePermission(ctx, "clinical.read");
  const own = await tenantTx(ctx, (tx) =>
    tx
      .select()
      .from(medicalDocumentTemplates)
      .where(options.includeInactive ? undefined : eq(medicalDocumentTemplates.isActive, true))
      .orderBy(desc(medicalDocumentTemplates.isActive), asc(medicalDocumentTemplates.name)),
  );
  const builtins = MEDICAL_DOCUMENT_KINDS.flatMap((kind) =>
    MEDICAL_DOCUMENT_LANGUAGES.map((language) => ({ id: builtinTemplateId(kind), kind, language, name: null, ...builtinTemplate(kind, language), isActive: true })),
  );
  return [
    ...builtins,
    ...own.map((row) => ({ id: row.id, kind: row.kind, language: row.language as MedicalDocumentLanguage, name: row.name, title: row.title, body: row.body, isActive: row.isActive })),
  ];
}

export type TemplateInput = { kind: MedicalDocumentKind; language: MedicalDocumentLanguage; name: string; title: string; body: string; isActive: boolean };

function cleanTemplate(input: TemplateInput) {
  if (!isKind(input.kind) || !isLanguage(input.language)) throw new MedicalDocumentError("invalid");
  const name = input.name.trim();
  const title = input.title.trim();
  const body = input.body.trim();
  if (!name || name.length > 120) throw new MedicalDocumentError("nameLength");
  if (!title || title.length > 160) throw new MedicalDocumentError("titleLength");
  if (!body || body.length > 8000) throw new MedicalDocumentError("bodyLength");
  return { kind: input.kind, language: input.language, name, title, body, isActive: input.isActive };
}

type PgError = { code?: string; constraint_name?: string; cause?: { code?: string; constraint_name?: string } };
const isUniqueViolation = (error: unknown) => (error as PgError).code === "23505" || (error as PgError).cause?.code === "23505";
/** Two people withdrawing or replacing the same document at once: the database keeps one cancellation and one replacement. */
const isDoubleWithdrawal = (error: unknown) => {
  const name = (error as PgError).constraint_name ?? (error as PgError).cause?.constraint_name;
  return isUniqueViolation(error) && (name === "medical_document_events_one_cancel_uq" || name === "medical_documents_one_replacement_uq");
};

/** Creates (id null) or edits a clinic template. Templates are never deleted: they are switched off. */
export async function saveTemplate(ctx: ClinicContext, id: string | null, input: TemplateInput): Promise<string> {
  requirePermission(ctx, "clinical.sign");
  const values = cleanTemplate(input);
  try {
    return await tenantTx(ctx, async (tx) => {
      if (id) {
        const [row] = await tx
          .update(medicalDocumentTemplates)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(medicalDocumentTemplates.id, id))
          .returning({ id: medicalDocumentTemplates.id });
        if (!row) throw new MedicalDocumentError("templateUnavailable");
        await audit(tx, { ...staff(ctx), action: "medical_document_template.updated", entityType: "medical_document_template", entityId: row.id, metadata: { kind: values.kind, language: values.language, isActive: values.isActive } });
        return row.id;
      }
      const [row] = await tx
        .insert(medicalDocumentTemplates)
        .values({ organizationId: ctx.organizationId, ...values, createdByUserId: ctx.userId })
        .returning({ id: medicalDocumentTemplates.id });
      await audit(tx, { ...staff(ctx), action: "medical_document_template.created", entityType: "medical_document_template", entityId: row!.id, metadata: { kind: values.kind, language: values.language } });
      return row!.id;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new MedicalDocumentError("duplicateName");
    throw error;
  }
}

export type DocumentFields = Partial<Record<DocumentFieldKey, string>>;
type StoredFields = Record<string, string | number | boolean>;

const integerIn = (value: string, min: number, max: number) => {
  if (!/^\d{1,4}$/.test(value.trim())) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
};

/** Checks the values a kind asks for and turns them into stored values plus the text shown in the template. */
export function readFields(kind: MedicalDocumentKind, input: DocumentFields): { stored: StoredFields; shown: Partial<Record<Placeholder, string>> } {
  const allowed = KIND_FIELDS[kind];
  const stored: StoredFields = {};
  const shown: Partial<Record<Placeholder, string>> = {};
  const value = (key: DocumentFieldKey) => (allowed.includes(key) ? input[key]?.trim() ?? "" : "");
  const date = (key: "startDate" | "factsDate" | "dueDate") => {
    const raw = value(key);
    if (!raw) return null;
    const iso = parseDateOnly(raw);
    if (!iso) throw new MedicalDocumentError("invalidDate");
    stored[key] = iso;
    shown[key] = formatDateOnly(iso);
    return iso;
  };
  const text = (key: "purpose" | "recipient") => {
    const raw = value(key);
    if (!raw) return;
    if (raw.length > 300) throw new MedicalDocumentError("fieldLength");
    stored[key] = raw;
    shown[key] = raw;
  };

  const startDate = date("startDate");
  date("factsDate");
  date("dueDate");
  text("purpose");
  text("recipient");

  if (value("days")) {
    const days = integerIn(value("days"), 1, 365);
    if (days === null) throw new MedicalDocumentError("invalidDays");
    stored.days = days;
    shown.days = String(days);
  }
  if (value("ittDays")) {
    const days = integerIn(value("ittDays"), 0, 365);
    if (days === null) throw new MedicalDocumentError("invalidDays");
    stored.ittDays = days;
    shown.ittDays = String(days);
  }
  if (value("gestationWeeks")) {
    const weeks = integerIn(value("gestationWeeks"), 1, 45);
    if (weeks === null) throw new MedicalDocumentError("invalidWeeks");
    stored.gestationWeeks = weeks;
    shown.gestationWeeks = String(weeks);
  }
  if (value("time")) {
    const time = value("time");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new MedicalDocumentError("invalidTime");
    stored.time = time;
    shown.time = time;
  }
  if (allowed.includes("extension") && input.extension === "true") stored.extension = true;

  // A sick leave and an injury certificate are useless without their numbers: they feed the register.
  if (kind === "sick_leave") {
    if (!startDate || typeof stored.days !== "number") throw new MedicalDocumentError("leaveRequired");
    const end = leaveEndDate(startDate, stored.days);
    stored.endDate = end;
    shown.endDate = formatDateOnly(end);
  }
  if (kind === "injury" && typeof stored.ittDays !== "number") throw new MedicalDocumentError("ittRequired");
  return { stored, shown };
}

export type IssueInput = {
  kind: MedicalDocumentKind;
  language: MedicalDocumentLanguage;
  /** `builtin:<kind>` or a clinic template id: where the text came from. */
  templateId: string;
  title: string;
  /** The text as the clinician left it; placeholders still in it are filled in. */
  body: string;
  fields: DocumentFields;
  appointmentId?: string | null;
  replacesId?: string | null;
  replaceReason?: string | null;
};

const doctorLabel = (doctor: { name: string; title: string | null }) => withTitle(doctor.title, doctor.name);

async function issuerSnapshot(tx: Tx): Promise<IssuerSnapshot | null> {
  const [entity] = await tx.select({ id: legalEntities.id }).from(legalEntities).orderBy(desc(legalEntities.isDefault), asc(legalEntities.createdAt)).limit(1);
  if (!entity) return null;
  const [row] = await tx.execute<{ s: IssuerSnapshot }>(sql`select app_private.issuer_snapshot_for(${entity.id}) as s`);
  return row?.s ?? null;
}

/**
 * Issues a certificate or letter in the name of the signed-in practitioner: numbered in the clinic's yearly register,
 * frozen with the clinic identity and doctor of the day, and checkable through the QR code of the printout.
 */
export async function issueDocument(ctx: ClinicContext, patientId: string, input: IssueInput): Promise<{ id: string; number: string }> {
  requirePermission(ctx, "clinical.sign");
  if (!isKind(input.kind) || !isLanguage(input.language)) throw new MedicalDocumentError("invalid");
  const title = input.title.trim();
  if (!title || title.length > 160) throw new MedicalDocumentError("titleLength");
  const { stored, shown } = readFields(input.kind, input.fields ?? {});
  const reason = input.replaceReason?.trim() ?? "";
  if (input.replacesId && (!reason || reason.length > 500)) throw new MedicalDocumentError("reasonRequired");

  return tenantTx(ctx, async (tx) => {
    const [[doctor], [patient]] = await Promise.all([
      tx
        .select({ name: memberships.displayName, title: memberships.title })
        .from(memberships)
        .where(and(eq(memberships.id, ctx.membershipId), eq(memberships.status, "active"), eq(memberships.isProvider, true)))
        .limit(1),
      tx.select().from(patients).where(eq(patients.id, patientId)).limit(1),
    ]);
    if (!doctor) throw new MedicalDocumentError("notPractitioner");
    if (!patient || patient.status === "archived" || patient.status === "deceased" || patient.deceasedAt) throw new MedicalDocumentError("patientUnavailable");

    let templateId: string | null = null;
    let templateName: string;
    if (input.templateId === builtinTemplateId(input.kind)) {
      templateName = input.templateId;
    } else {
      const [template] = await tx
        .select({ id: medicalDocumentTemplates.id, name: medicalDocumentTemplates.name, kind: medicalDocumentTemplates.kind })
        .from(medicalDocumentTemplates)
        .where(eq(medicalDocumentTemplates.id, input.templateId))
        .limit(1);
      if (!template || template.kind !== input.kind) throw new MedicalDocumentError("templateUnavailable");
      templateId = template.id;
      templateName = template.name;
    }

    if (input.replacesId) {
      const [original] = await tx
        .select({ id: medicalDocuments.id, patientId: medicalDocuments.patientId, createdByUserId: medicalDocuments.createdByUserId })
        .from(medicalDocuments)
        .where(eq(medicalDocuments.id, input.replacesId))
        .limit(1);
      if (!original || original.patientId !== patientId) throw new MedicalDocumentError("documentUnavailable");
      if (original.createdByUserId !== ctx.userId) requirePermission(ctx, "org.settings.manage");
      const [[cancelled], [replaced]] = await Promise.all([
        tx.select({ id: medicalDocumentEvents.id }).from(medicalDocumentEvents).where(and(eq(medicalDocumentEvents.documentId, original.id), eq(medicalDocumentEvents.kind, "cancelled"))).limit(1),
        tx.select({ id: medicalDocuments.id }).from(medicalDocuments).where(eq(medicalDocuments.replacesId, original.id)).limit(1),
      ]);
      if (cancelled || replaced) throw new MedicalDocumentError("alreadyCancelled");
    }

    const encounterId = input.appointmentId ? await visitEncounterFor(tx, ctx, input.appointmentId, patientId) : null;
    if (input.appointmentId && !encounterId) throw new MedicalDocumentError("appointmentUnavailable");

    const issuer = await issuerSnapshot(tx);
    const issuedOn = todayInZone(ctx.organization.timezone);
    const doctorSnapshot = { name: doctor.name, title: doctor.title?.trim() || null };
    const age = patient.birthDate ? ageOn(patient.birthDate, issuedOn) : null;
    const patientName = input.language === "ar" ? patientArabicName(patient) ?? patientDisplayName(patient) : patientDisplayName(patient);
    const body = renderTemplate(input.body, {
      patient: patientName,
      birthDate: patient.birthDate ? formatDateOnly(patient.birthDate) : null,
      age: age === null ? null : String(age),
      date: formatDateOnly(issuedOn),
      doctor: doctorLabel(doctorSnapshot),
      clinic: issuer?.clinicName || ctx.organization.name,
      ...shown,
    }).trim();
    if (!body || body.length > 8000) throw new MedicalDocumentError("bodyLength");

    const year = issuedOn.slice(0, 4);
    const sequence = await nextCounter(tx, ctx.organizationId, `medical_document:${year}`);
    const number = documentNumber(year, sequence);
    const [row] = await tx
      .insert(medicalDocuments)
      .values({
        organizationId: ctx.organizationId,
        patientId,
        encounterId,
        providerId: ctx.membershipId,
        kind: input.kind,
        language: input.language,
        templateId,
        templateName,
        sequence,
        number,
        title,
        body,
        fields: stored,
        issuer,
        doctor: doctorSnapshot,
        issuedOn,
        replacesId: input.replacesId || null,
        verificationToken: randomBytes(32).toString("base64url"),
        createdByUserId: ctx.userId,
      })
      .returning({ id: medicalDocuments.id });

    if (input.replacesId) {
      await tx.insert(medicalDocumentEvents).values({ organizationId: ctx.organizationId, documentId: input.replacesId, kind: "cancelled", reason, createdByUserId: ctx.userId });
      await audit(tx, { ...staff(ctx), action: "medical_document.cancelled", entityType: "medical_document", entityId: input.replacesId, patientId, metadata: { replacedBy: number } });
    }
    await audit(tx, { ...staff(ctx), action: "medical_document.issued", entityType: "medical_document", entityId: row!.id, patientId, metadata: { kind: input.kind, number } });
    return { id: row!.id, number };
  }).catch((error: unknown) => {
    if (isDoubleWithdrawal(error)) throw new MedicalDocumentError("alreadyCancelled");
    throw error;
  });
}

/** Withdraws an issued document. It stays in the register, marked cancelled, and its QR check says so. */
export async function cancelDocument(ctx: ClinicContext, documentId: string, reasonInput: string) {
  requirePermission(ctx, "clinical.read");
  const reason = reasonInput.trim();
  if (!reason || reason.length > 500) throw new MedicalDocumentError("reasonRequired");
  return tenantTx(ctx, async (tx) => {
    const [doc] = await tx
      .select({ id: medicalDocuments.id, patientId: medicalDocuments.patientId, number: medicalDocuments.number, createdByUserId: medicalDocuments.createdByUserId })
      .from(medicalDocuments)
      .where(eq(medicalDocuments.id, documentId))
      .limit(1);
    if (!doc) throw new MedicalDocumentError("documentUnavailable");
    // The author withdraws their own document; anyone else's needs the clinic owner.
    requirePermission(ctx, doc.createdByUserId === ctx.userId ? "clinical.sign" : "org.settings.manage");
    const [[cancelled], [replaced]] = await Promise.all([
      tx.select({ id: medicalDocumentEvents.id }).from(medicalDocumentEvents).where(and(eq(medicalDocumentEvents.documentId, doc.id), eq(medicalDocumentEvents.kind, "cancelled"))).limit(1),
      tx.select({ id: medicalDocuments.id }).from(medicalDocuments).where(eq(medicalDocuments.replacesId, doc.id)).limit(1),
    ]);
    if (cancelled || replaced) throw new MedicalDocumentError("alreadyCancelled");
    await tx.insert(medicalDocumentEvents).values({ organizationId: ctx.organizationId, documentId: doc.id, kind: "cancelled", reason, createdByUserId: ctx.userId });
    await audit(tx, { ...staff(ctx), action: "medical_document.cancelled", entityType: "medical_document", entityId: doc.id, patientId: doc.patientId, metadata: { number: doc.number } });
  }).catch((error: unknown) => {
    if (isDoubleWithdrawal(error)) throw new MedicalDocumentError("alreadyCancelled");
    throw error;
  });
}

export type DocumentStatus = "valid" | "cancelled" | "replaced";

export type PatientDocumentRow = {
  id: string;
  kind: MedicalDocumentKind;
  language: MedicalDocumentLanguage;
  number: string;
  title: string;
  issuedOn: string;
  doctor: string;
  authoredByMe: boolean;
  status: DocumentStatus;
  replacedByNumber: string | null;
  replacesNumber: string | null;
  cancelReason: string | null;
  fields: StoredFields;
  body: string;
  templateId: string | null;
  templateName: string;
};

async function statusesOf(tx: Tx, ids: string[]) {
  if (!ids.length) return { cancelled: new Map<string, string>(), replacedBy: new Map<string, string>() };
  const [events, replacements] = await Promise.all([
    tx.select({ documentId: medicalDocumentEvents.documentId, reason: medicalDocumentEvents.reason }).from(medicalDocumentEvents).where(and(inArray(medicalDocumentEvents.documentId, ids), eq(medicalDocumentEvents.kind, "cancelled"))),
    tx.select({ replacesId: medicalDocuments.replacesId, number: medicalDocuments.number }).from(medicalDocuments).where(inArray(medicalDocuments.replacesId, ids)),
  ]);
  return {
    cancelled: new Map(events.map((e) => [e.documentId, e.reason])),
    replacedBy: new Map(replacements.filter((r) => r.replacesId).map((r) => [r.replacesId!, r.number])),
  };
}

const statusOf = (id: string, s: Awaited<ReturnType<typeof statusesOf>>): DocumentStatus => (s.replacedBy.has(id) ? "replaced" : s.cancelled.has(id) ? "cancelled" : "valid");

/** The patient's register of certificates and letters, newest first. */
export async function listPatientDocuments(ctx: ClinicContext, patientId: string): Promise<PatientDocumentRow[]> {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const rows = await tx.select().from(medicalDocuments).where(eq(medicalDocuments.patientId, patientId)).orderBy(desc(medicalDocuments.issuedAt));
    const statuses = await statusesOf(tx, rows.map((r) => r.id));
    const numbers = new Map(rows.map((r) => [r.id, r.number]));
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      language: row.language as MedicalDocumentLanguage,
      number: row.number,
      title: row.title,
      issuedOn: row.issuedOn,
      doctor: doctorLabel(row.doctor),
      authoredByMe: row.createdByUserId === ctx.userId,
      status: statusOf(row.id, statuses),
      replacedByNumber: statuses.replacedBy.get(row.id) ?? null,
      replacesNumber: row.replacesId ? numbers.get(row.replacesId) ?? null : null,
      cancelReason: statuses.cancelled.get(row.id) ?? null,
      fields: row.fields,
      body: row.body,
      templateId: row.templateId,
      templateName: row.templateName,
    }));
  });
}

/** Everything the printout needs: the frozen document, who it is for, and what happened to it since. */
export async function getDocumentForPrint(ctx: ClinicContext, documentId: string) {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const [doc] = await tx.select().from(medicalDocuments).where(eq(medicalDocuments.id, documentId)).limit(1);
    if (!doc) return null;
    const [[patient], statuses] = await Promise.all([
      tx
        .select({ firstName: patients.firstName, lastName: patients.lastName, firstNameAr: patients.firstNameAr, lastNameAr: patients.lastNameAr, patientNumber: patients.patientNumber, birthDate: patients.birthDate })
        .from(patients)
        .where(eq(patients.id, doc.patientId))
        .limit(1),
      statusesOf(tx, [doc.id]),
    ]);
    return {
      document: { ...doc, language: doc.language as MedicalDocumentLanguage, doctorLabel: doctorLabel(doc.doctor) },
      patient: patient!,
      status: statusOf(doc.id, statuses),
      replacedByNumber: statuses.replacedBy.get(doc.id) ?? null,
    };
  });
}

export type VerificationResult = {
  clinicName: string;
  kind: MedicalDocumentKind;
  number: string;
  issuedOn: string;
  doctor: string;
  status: DocumentStatus;
  replacedByNumber: string | null;
};

/** Public QR check: who issued which document, when, and whether it still stands. Never anything about the patient. */
export async function verifyMedicalDocument(token: string): Promise<VerificationResult | null> {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return null;
  const [row] = await db.execute<{
    clinic_name: string;
    kind: MedicalDocumentKind;
    number: string;
    issued_on: string;
    doctor_name: string;
    doctor_title: string | null;
    cancelled_at: string | null;
    replaced_by_number: string | null;
  }>(sql`select clinic_name, kind, number, issued_on::text as issued_on, doctor_name, doctor_title, cancelled_at::text as cancelled_at, replaced_by_number
           from app_private.verify_medical_document(${token})`);
  if (!row) return null;
  return {
    clinicName: row.clinic_name,
    kind: row.kind,
    number: row.number,
    issuedOn: row.issued_on,
    doctor: doctorLabel({ name: row.doctor_name, title: row.doctor_title }),
    status: row.replaced_by_number ? "replaced" : row.cancelled_at ? "cancelled" : "valid",
    replacedByNumber: row.replaced_by_number,
  };
}

/** Printout labels in the document's own language, whatever the staff member's screen language is. */
export function documentText(language: MedicalDocumentLanguage, key: string, values?: Record<string, string | number>): string {
  return translators[language](`medicalDocuments.printout.${key}` as never, values as never) as string;
}

/** The signed-in member as they appear on a document they would issue, or null if they cannot issue one. */
export async function issuingDoctor(ctx: ClinicContext): Promise<string | null> {
  requirePermission(ctx, "clinical.read");
  if (!can(ctx, "clinical.sign")) return null;
  const [doctor] = await tenantTx(ctx, (tx) =>
    tx
      .select({ name: memberships.displayName, title: memberships.title })
      .from(memberships)
      .where(and(eq(memberships.id, ctx.membershipId), eq(memberships.status, "active"), eq(memberships.isProvider, true)))
      .limit(1),
  );
  return doctor ? doctorLabel({ name: doctor.name, title: doctor.title?.trim() || null }) : null;
}
