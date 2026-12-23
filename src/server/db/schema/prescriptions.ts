import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt, id, organizationId, updatedAt } from "./_shared";
import { encounters } from "./clinical";
import { correspondents } from "./correspondence";
import type { IssuerSnapshot } from "./finance";
import { patients } from "./patients";
import { memberships, organizations, users } from "./platform";

/** Medicines, or one of the typed prescriptions (tests, imaging, sessions, devices). */
export const prescriptionKind = pgEnum("prescription_kind", [
  "medication",
  "laboratory",
  "imaging",
  "physiotherapy",
  "nursing",
  "glasses",
  "contact_lenses",
  "hearing_aid",
  "medical_device",
  "oxygen",
  "speech_therapy",
]);

export type PrescriptionDoctor = { name: string; title: string | null; specialty: string | null };
/** Who the prescription was for, as printed on the day: a reprint never shows a newer weight. */
export type PrescriptionPatient = { name: string; age: number | null; weightKg: number | null; weighedOn: string | null };
/** Safety notices the prescriber saw when issuing (they never block). */
export type PrescriptionWarning = { code: string; value?: string };

/**
 * An issued prescription: numbered, frozen (lines, clinic identity, doctor, patient details) and never changed.
 * A mistake is corrected by cancelling it and issuing a new one; a renewal is a new prescription pointing to the old.
 */
export const prescriptions = pgTable(
  "prescriptions",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    encounterId: uuid("encounter_id").references(() => encounters.id),
    providerId: uuid("provider_id").notNull().references(() => memberships.id),
    kind: prescriptionKind("kind").notNull(),
    language: text("language").notNull(),
    sequence: integer("sequence").notNull(),
    number: text("number").notNull(),
    /** Advice printed under the lines. */
    notes: text("notes"),
    warnings: jsonb("warnings").$type<PrescriptionWarning[]>().notNull().default([]),
    patient: jsonb("patient").$type<PrescriptionPatient>().notNull(),
    issuer: jsonb("issuer").$type<IssuerSnapshot | null>(),
    doctor: jsonb("doctor").$type<PrescriptionDoctor>().notNull(),
    issuedOn: date("issued_on").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    renewsId: uuid("renews_id").references((): AnyPgColumn => prescriptions.id),
    /** Laboratory and imaging orders: urgency, what the doctor tells the laboratory, and who is asked to do it. */
    urgency: text("urgency"),
    clinicalInfo: text("clinical_info"),
    performerId: uuid("performer_id").references(() => correspondents.id),
    /** Name printed on the order (the directory entry may change later). */
    performerName: text("performer_name"),
    /** Unguessable value behind the QR code of the printout; the public check shows no patient data and no content. */
    verificationToken: text("verification_token").notNull(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("prescriptions_number_uq").on(t.organizationId, t.number),
    uniqueIndex("prescriptions_token_uq").on(t.verificationToken),
    index("prescriptions_patient_idx").on(t.organizationId, t.patientId, t.issuedAt),
    check("prescriptions_language_ck", sql`${t.language} in ('fr', 'ar', 'en')`),
    check("prescriptions_notes_ck", sql`${t.notes} is null or length(${t.notes}) <= 2000`),
    check("prescriptions_token_ck", sql`length(${t.verificationToken}) >= 32`),
    check(
      "prescriptions_order_ck",
      sql`(${t.urgency} is null or ${t.urgency} in ('routine', 'urgent')) and coalesce(length(${t.clinicalInfo}), 0) <= 1000 and coalesce(length(${t.performerName}), 0) <= 160
        and ((${t.urgency} is null and ${t.clinicalInfo} is null and ${t.performerId} is null and ${t.performerName} is null) or ${t.kind} in ('laboratory', 'imaging'))`,
    ),
  ],
);

/** One line of an issued prescription, with its structured dosage and the sentence printed for it. */
export const prescriptionItems = pgTable(
  "prescription_items",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    prescriptionId: uuid("prescription_id").notNull().references(() => prescriptions.id),
    position: integer("position").notNull(),
    /** Medicine as typed (name, strength, form) or the test, exam or device asked for. */
    label: text("label").notNull(),
    dose: text("dose"),
    frequencyCount: integer("frequency_count"),
    frequencyUnit: text("frequency_unit"),
    asNeeded: boolean("as_needed").notNull().default(false),
    timing: text("timing"),
    route: text("route"),
    durationValue: integer("duration_value"),
    durationUnit: text("duration_unit"),
    quantity: text("quantity"),
    nonSubstitutable: boolean("non_substitutable").notNull().default(false),
    renewals: integer("renewals").notNull().default(0),
    sessions: integer("sessions"),
    instructions: text("instructions"),
    /** The dosage sentence as printed, in the prescription's language. */
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("prescription_items_position_uq").on(t.prescriptionId, t.position),
    check("prescription_items_label_ck", sql`length(trim(${t.label})) between 1 and 200`),
    check("prescription_items_frequency_ck", sql`${t.frequencyUnit} is null or ${t.frequencyUnit} in ('day', 'week', 'hours', 'once')`),
    check("prescription_items_timing_ck", sql`${t.timing} is null or ${t.timing} in ('before_meal', 'with_meal', 'after_meal', 'fasting', 'bedtime')`),
    check("prescription_items_route_ck", sql`${t.route} is null or ${t.route} in ('oral', 'sublingual', 'topical', 'inhaled', 'ophthalmic', 'otic', 'nasal', 'rectal', 'vaginal', 'intramuscular', 'subcutaneous', 'intravenous')`),
    check("prescription_items_duration_ck", sql`${t.durationUnit} is null or ${t.durationUnit} in ('days', 'weeks', 'months', 'ongoing')`),
    check("prescription_items_numbers_ck", sql`${t.renewals} between 0 and 12 and (${t.frequencyCount} is null or ${t.frequencyCount} between 1 and 48) and (${t.durationValue} is null or ${t.durationValue} between 1 and 365) and (${t.sessions} is null or ${t.sessions} between 1 and 200)`),
    check("prescription_items_text_ck", sql`length(${t.text}) between 1 and 1500 and (${t.instructions} is null or length(${t.instructions}) <= 500) and (${t.dose} is null or length(${t.dose}) <= 80) and (${t.quantity} is null or length(${t.quantity}) <= 80)`),
  ],
);

export const prescriptionEventKind = pgEnum("prescription_event_kind", ["cancelled"]);

/** What happened to an issued prescription afterwards (cancellation with its reason). */
export const prescriptionEvents = pgTable(
  "prescription_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    prescriptionId: uuid("prescription_id").notNull().references(() => prescriptions.id),
    kind: prescriptionEventKind("kind").notNull(),
    reason: text("reason").notNull(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("prescription_events_one_cancel_uq").on(t.prescriptionId).where(sql`${t.kind} = 'cancelled'`),
    check("prescription_events_reason_ck", sql`length(trim(${t.reason})) between 1 and 500`),
  ],
);

/** Structured line as saved in a favourite (no printed sentence: it is rebuilt in the language of each use). */
export type PrescriptionTemplateItem = {
  label: string;
  dose: string | null;
  frequencyCount: number | null;
  frequencyUnit: string | null;
  asNeeded: boolean;
  timing: string | null;
  route: string | null;
  durationValue: number | null;
  durationUnit: string | null;
  quantity: string | null;
  nonSubstitutable: boolean;
  renewals: number;
  sessions: number | null;
  instructions: string | null;
};

/** A practitioner's favourite prescriptions ("Angine adulte", "HTA initiale"). Switched off, never deleted. */
export const prescriptionTemplates = pgTable(
  "prescription_templates",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    membershipId: uuid("membership_id").notNull().references(() => memberships.id),
    name: text("name").notNull(),
    kind: prescriptionKind("kind").notNull(),
    items: jsonb("items").$type<PrescriptionTemplateItem[]>().notNull(),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("prescription_templates_name_uq").on(t.organizationId, t.membershipId, t.name),
    check("prescription_templates_name_ck", sql`length(trim(${t.name})) between 1 and 120`),
    check("prescription_templates_items_ck", sql`jsonb_typeof(${t.items}) = 'array' and jsonb_array_length(${t.items}) between 1 and 30`),
  ],
);
