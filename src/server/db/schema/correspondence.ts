import { sql } from "drizzle-orm";
import { boolean, check, date, index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { CORRESPONDENT_KINDS, REFERRAL_DIRECTIONS, REFERRAL_EVENT_KINDS, URGENCIES } from "../../../features/correspondence/model";
import { createdAt, id, organizationId, updatedAt } from "./_shared";
import { clinicalFiles } from "./clinical-files";
import { medicalDocuments } from "./medical-documents";
import { patients } from "./patients";
import { memberships, organizations, users } from "./platform";

export const correspondentKind = pgEnum("correspondent_kind", CORRESPONDENT_KINDS);

/**
 * The clinic's private address book of doctors, hospitals, laboratories and imaging centres it refers to or receives
 * patients from. Distinct from the paid professional directory. Archived, never deleted: referrals point to it.
 */
export const correspondents = pgTable(
  "correspondents",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    kind: correspondentKind("kind").notNull(),
    name: text("name").notNull(),
    specialty: text("specialty"),
    /** Two-digit wilaya code (src/lib/wilayas.ts). */
    wilayaCode: text("wilaya_code"),
    address: text("address"),
    phone: text("phone"),
    email: text("email"),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("correspondents_org_name_idx").on(t.organizationId, t.isActive, t.name),
    check("correspondents_name_ck", sql`length(trim(${t.name})) between 1 and 160`),
    check("correspondents_wilaya_ck", sql`${t.wilayaCode} is null or ${t.wilayaCode} ~ '^[0-9]{2}$'`),
    check(
      "correspondents_text_ck",
      sql`coalesce(length(${t.specialty}), 0) <= 120 and coalesce(length(${t.address}), 0) <= 300 and coalesce(length(${t.phone}), 0) <= 40 and coalesce(length(${t.email}), 0) <= 160 and coalesce(length(${t.notes}), 0) <= 1000`,
    ),
  ],
);

export const referralDirection = pgEnum("referral_direction", REFERRAL_DIRECTIONS);
export const referralUrgency = pgEnum("referral_urgency", URGENCIES);
export const referralEventKind = pgEnum("referral_event_kind", REFERRAL_EVENT_KINDS);

/**
 * A referral of one patient: to an outside correspondent (outgoing), from one (incoming), or to another specialty of
 * the same clinic (internal). Never changed once written; what happens next is in its events.
 */
export const patientReferrals = pgTable(
  "patient_referrals",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    direction: referralDirection("direction").notNull(),
    /** Outgoing: who the patient is sent to. Incoming: who sent the patient. */
    correspondentId: uuid("correspondent_id").references(() => correspondents.id),
    /** Name as recorded on the day (the directory entry may be renamed or archived later). */
    correspondentName: text("correspondent_name"),
    /** Internal: the receiving specialty, and the colleague when one is named. */
    toSpecialty: text("to_specialty"),
    toProviderId: uuid("to_provider_id").references(() => memberships.id),
    /** The clinic's doctor in charge: who refers (outgoing, internal) or who receives the patient (incoming). */
    providerId: uuid("provider_id").references(() => memberships.id),
    reason: text("reason").notNull(),
    urgency: referralUrgency("urgency").notNull().default("routine"),
    referredOn: date("referred_on", { mode: "string" }).notNull(),
    /** The referral letter issued from the clinic (outgoing, internal). */
    letterDocumentId: uuid("letter_document_id").references(() => medicalDocuments.id),
    /** The scanned letter received with the patient (incoming). */
    letterFileId: uuid("letter_file_id").references(() => clinicalFiles.id),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("patient_referrals_patient_idx").on(t.organizationId, t.patientId, t.referredOn),
    index("patient_referrals_internal_idx").on(t.organizationId, t.toSpecialty).where(sql`${t.direction} = 'internal'`),
    check("patient_referrals_reason_ck", sql`length(trim(${t.reason})) between 1 and 2000`),
    check("patient_referrals_name_ck", sql`coalesce(length(${t.correspondentName}), 0) <= 160`),
    check(
      "patient_referrals_target_ck",
      sql`(${t.direction} = 'internal' and ${t.toSpecialty} is not null and ${t.correspondentId} is null)
        or (${t.direction} <> 'internal' and ${t.toSpecialty} is null and ${t.toProviderId} is null
            and coalesce(length(trim(${t.correspondentName})), 0) >= 1)`,
    ),
  ],
);

/** What happened to a referral, forward only: sent, seen, report received or sent back, or cancelled. */
export const patientReferralEvents = pgTable(
  "patient_referral_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    referralId: uuid("referral_id").notNull().references(() => patientReferrals.id),
    kind: referralEventKind("kind").notNull(),
    occurredOn: date("occurred_on", { mode: "string" }).notNull(),
    note: text("note"),
    /** The report received (scanned) or sent back (issued from the clinic). */
    fileId: uuid("file_id").references(() => clinicalFiles.id),
    documentId: uuid("document_id").references(() => medicalDocuments.id),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("patient_referral_events_once_uq").on(t.referralId, t.kind),
    check("patient_referral_events_note_ck", sql`coalesce(length(${t.note}), 0) <= 1000`),
    check("patient_referral_events_reason_ck", sql`${t.kind} <> 'cancelled' or coalesce(length(trim(${t.note})), 0) >= 1`),
  ],
);
