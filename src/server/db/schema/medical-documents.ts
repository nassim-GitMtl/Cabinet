import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt, id, organizationId, updatedAt } from "./_shared";
import { encounters } from "./clinical";
import type { IssuerSnapshot } from "./finance";
import { patients } from "./patients";
import { memberships, organizations, users } from "./platform";

export const medicalDocumentKind = pgEnum("medical_document_kind", [
  "sick_leave",
  "fitness",
  "sport",
  "school",
  "work_aptitude",
  "injury",
  "pregnancy",
  "attendance",
  "vaccination",
  "referral_letter",
  "report",
  "other",
]);

/** Clinic copies of the built-in certificate and letter texts (the built-ins live in the message files). */
export const medicalDocumentTemplates = pgTable(
  "medical_document_templates",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    kind: medicalDocumentKind("kind").notNull(),
    language: text("language").notNull(),
    name: text("name").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("medical_document_templates_name_uq").on(t.organizationId, t.kind, t.language, t.name),
    check("medical_document_templates_language_ck", sql`${t.language} in ('fr', 'ar', 'en')`),
    check("medical_document_templates_text_ck", sql`length(trim(${t.name})) between 1 and 120 and length(trim(${t.title})) between 1 and 160 and length(trim(${t.body})) between 1 and 8000`),
  ],
);

export type MedicalDocumentDoctor = { name: string; title: string | null };

/**
 * An issued certificate or letter: numbered, frozen (text, clinic identity, doctor) and never changed. A mistake is
 * corrected by cancelling it or issuing a replacement that points to it.
 */
export const medicalDocuments = pgTable(
  "medical_documents",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    encounterId: uuid("encounter_id").references(() => encounters.id),
    providerId: uuid("provider_id").notNull().references(() => memberships.id),
    kind: medicalDocumentKind("kind").notNull(),
    language: text("language").notNull(),
    templateId: uuid("template_id").references(() => medicalDocumentTemplates.id),
    templateName: text("template_name").notNull(),
    sequence: integer("sequence").notNull(),
    number: text("number").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** Structured values typed in the dialog (days off, ITT days, dates…), kept for registers and statistics. */
    fields: jsonb("fields").$type<Record<string, string | number | boolean>>().notNull().default({}),
    issuer: jsonb("issuer").$type<IssuerSnapshot | null>(),
    doctor: jsonb("doctor").$type<MedicalDocumentDoctor>().notNull(),
    issuedOn: date("issued_on").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    replacesId: uuid("replaces_id").references((): AnyPgColumn => medicalDocuments.id),
    /** Unguessable value behind the QR code of the printout; the public check shows no patient data. */
    verificationToken: text("verification_token").notNull(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("medical_documents_number_uq").on(t.organizationId, t.number),
    uniqueIndex("medical_documents_token_uq").on(t.verificationToken),
    uniqueIndex("medical_documents_one_replacement_uq").on(t.replacesId).where(sql`${t.replacesId} is not null`),
    index("medical_documents_patient_idx").on(t.organizationId, t.patientId, t.issuedAt),
    check("medical_documents_language_ck", sql`${t.language} in ('fr', 'ar', 'en')`),
    check("medical_documents_text_ck", sql`length(trim(${t.title})) between 1 and 160 and length(trim(${t.body})) between 1 and 8000`),
    check("medical_documents_token_ck", sql`length(${t.verificationToken}) >= 32`),
  ],
);

export const medicalDocumentEventKind = pgEnum("medical_document_event_kind", ["cancelled"]);

/** What happened to an issued document after issue (cancellation with its reason). */
export const medicalDocumentEvents = pgTable(
  "medical_document_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    documentId: uuid("document_id").notNull().references(() => medicalDocuments.id),
    kind: medicalDocumentEventKind("kind").notNull(),
    reason: text("reason").notNull(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("medical_document_events_one_cancel_uq").on(t.documentId).where(sql`${t.kind} = 'cancelled'`),
    check("medical_document_events_reason_ck", sql`length(trim(${t.reason})) between 1 and 500`),
  ],
);
