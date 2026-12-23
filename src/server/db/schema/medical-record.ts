import { sql } from "drizzle-orm";
import { boolean, check, date, index, numeric, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import {
  ALCOHOL_STATUSES,
  ALLERGY_CATEGORIES,
  ALLERGY_CERTAINTIES,
  ALLERGY_SEVERITIES,
  ALLERGY_TYPES,
  BENEFICIARY_RELATIONS,
  BLOOD_GROUPS,
  COVERAGE_HOLDERS,
  COVERAGE_PAYERS,
  FAMILY_RELATIVES,
  HISTORY_CATEGORIES,
  MEDICATION_ORIGINS,
  RECORD_SOURCES,
  RH_FACTORS,
  TOBACCO_STATUSES,
} from "../../../features/medical-record/model";
import { createdAt, id, organizationId } from "./_shared";
import { patients } from "./patients";
import { organizations, users } from "./platform";
import { prescriptionItems } from "./prescriptions";

// Every table here is append-only: the current state of an item is the latest event of its series, and a
// correction, a stop or an "entered in error" is a new event pointing to the one it replaces.

export const allergyType = pgEnum("allergy_type", ALLERGY_TYPES);
export const allergyCategory = pgEnum("allergy_category", ALLERGY_CATEGORIES);
export const allergySeverity = pgEnum("allergy_severity", ALLERGY_SEVERITIES);
export const allergyCertainty = pgEnum("allergy_certainty", ALLERGY_CERTAINTIES);
export const medicalRecordSource = pgEnum("medical_record_source", RECORD_SOURCES);
export const allergyEventKind = pgEnum("allergy_event_kind", ["recorded", "corrected", "inactivated", "reactivated", "entered_in_error"]);
export const allergyStatus = pgEnum("allergy_status", ["active", "inactive", "entered_in_error"]);

/** Allergies and intolerances: substance, reaction, severity, certainty, source and date. */
export const patientAllergyEvents = pgTable(
  "patient_allergy_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    allergyId: uuid("allergy_id").notNull(),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => patientAllergyEvents.id),
    eventKind: allergyEventKind("event_kind").notNull(),
    status: allergyStatus("status").notNull(),
    allergyType: allergyType("allergy_type").notNull(),
    category: allergyCategory("category").notNull(),
    substance: text("substance").notNull(),
    reaction: text("reaction"),
    severity: allergySeverity("severity").notNull(),
    certainty: allergyCertainty("certainty").notNull(),
    source: medicalRecordSource("source").notNull(),
    onsetDate: date("onset_date", { mode: "string" }),
    note: text("note"),
    /** Why it was switched off or marked as an error. */
    statusReason: text("status_reason"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("patient_allergy_events_text_ck", sql`length(trim(${t.substance})) between 1 and 200 and (${t.reaction} is null or length(${t.reaction}) <= 500) and (${t.note} is null or length(${t.note}) <= 2000) and (${t.statusReason} is null or length(${t.statusReason}) <= 500)`),
    check("patient_allergy_events_reason_ck", sql`${t.status} = 'active' or coalesce(length(trim(${t.statusReason})), 0) >= 1`),
    index("patient_allergy_events_patient_idx").on(t.organizationId, t.patientId, t.recordedAt),
    index("patient_allergy_events_series_idx").on(t.organizationId, t.allergyId, t.recordedAt),
    uniqueIndex("patient_allergy_events_one_successor_uq").on(t.supersedesId).where(sql`${t.supersedesId} is not null`),
    uniqueIndex("patient_allergy_events_one_root_uq").on(t.allergyId).where(sql`${t.supersedesId} is null`),
  ],
);

export const historyCategory = pgEnum("history_category", HISTORY_CATEGORIES);
export const familyRelative = pgEnum("family_relative", FAMILY_RELATIVES);
export const historyEventKind = pgEnum("history_event_kind", ["recorded", "corrected", "removed"]);

/** Antécédents: medical, surgical (with year or date), family (relative + condition), implants and devices. */
export const patientHistoryEvents = pgTable(
  "patient_history_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    historyId: uuid("history_id").notNull(),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => patientHistoryEvents.id),
    eventKind: historyEventKind("event_kind").notNull(),
    /** False once removed (entered by mistake or no longer relevant), with its reason. */
    isCurrent: boolean("is_current").notNull(),
    category: historyCategory("category").notNull(),
    label: text("label").notNull(),
    relative: familyRelative("relative"),
    occurredYear: smallint("occurred_year"),
    occurredOn: date("occurred_on", { mode: "string" }),
    /** Hospital, surgeon, implant brand, model and serial number, age at onset for a relative… */
    details: text("details"),
    source: medicalRecordSource("source").notNull(),
    statusReason: text("status_reason"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("patient_history_events_text_ck", sql`length(trim(${t.label})) between 1 and 300 and (${t.details} is null or length(${t.details}) <= 2000) and (${t.statusReason} is null or length(${t.statusReason}) <= 500)`),
    check("patient_history_events_relative_ck", sql`(${t.category} = 'family') = (${t.relative} is not null)`),
    check("patient_history_events_year_ck", sql`${t.occurredYear} is null or ${t.occurredYear} between 1900 and 2100`),
    check("patient_history_events_date_ck", sql`${t.occurredOn} is null or ${t.occurredYear} is null or extract(year from ${t.occurredOn}) = ${t.occurredYear}`),
    check("patient_history_events_reason_ck", sql`${t.isCurrent} or coalesce(length(trim(${t.statusReason})), 0) >= 1`),
    index("patient_history_events_patient_idx").on(t.organizationId, t.patientId, t.recordedAt),
    index("patient_history_events_series_idx").on(t.organizationId, t.historyId, t.recordedAt),
    uniqueIndex("patient_history_events_one_successor_uq").on(t.supersedesId).where(sql`${t.supersedesId} is not null`),
    uniqueIndex("patient_history_events_one_root_uq").on(t.historyId).where(sql`${t.supersedesId} is null`),
  ],
);

export const bloodGroup = pgEnum("blood_group", BLOOD_GROUPS);
export const rhFactor = pgEnum("rh_factor", RH_FACTORS);
export const tobaccoStatus = pgEnum("tobacco_status", TOBACCO_STATUSES);
export const alcoholStatus = pgEnum("alcohol_status", ALCOHOL_STATUSES);

/**
 * One series per patient: every save is a full snapshot (blood group, "no known allergies", lifestyle, occupation and
 * exposures, social situation, obstetric summary), the latest one is the profile.
 */
export const patientProfileEvents = pgTable(
  "patient_profile_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => patientProfileEvents.id),
    /** The section the save changed (blood, lifestyle…), for the history and the audit. */
    section: text("section").notNull(),
    bloodGroup: bloodGroup("blood_group"),
    rhFactor: rhFactor("rh_factor"),
    noKnownAllergies: boolean("no_known_allergies").notNull().default(false),
    tobaccoStatus: tobaccoStatus("tobacco_status"),
    tobaccoPackYears: numeric("tobacco_pack_years", { precision: 5, scale: 1 }),
    tobaccoQuitYear: smallint("tobacco_quit_year"),
    /** Chemma, snuff and other smokeless tobacco. */
    smokelessStatus: tobaccoStatus("smokeless_status"),
    alcoholStatus: alcoholStatus("alcohol_status"),
    physicalActivity: text("physical_activity"),
    diet: text("diet"),
    sleep: text("sleep"),
    occupation: text("occupation"),
    exposures: text("exposures"),
    livesAlone: boolean("lives_alone"),
    caregiver: text("caregiver"),
    socialNote: text("social_note"),
    gravidity: smallint("gravidity"),
    parity: smallint("parity"),
    caesareans: smallint("caesareans"),
    pregnancyLosses: smallint("pregnancy_losses"),
    livingChildren: smallint("living_children"),
    obstetricNote: text("obstetric_note"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("patient_profile_events_section_ck", sql`${t.section} in ('blood', 'allergyStatement', 'lifestyle', 'occupation', 'social', 'obstetric')`),
    check("patient_profile_events_tobacco_ck", sql`(${t.tobaccoPackYears} is null or (${t.tobaccoPackYears} between 0 and 200 and ${t.tobaccoStatus} in ('former', 'current'))) and (${t.tobaccoQuitYear} is null or (${t.tobaccoQuitYear} between 1900 and 2100 and ${t.tobaccoStatus} = 'former'))`),
    check("patient_profile_events_counts_ck", sql`coalesce(${t.gravidity}, 0) between 0 and 30 and coalesce(${t.parity}, 0) between 0 and 30 and coalesce(${t.caesareans}, 0) between 0 and 30 and coalesce(${t.pregnancyLosses}, 0) between 0 and 30 and coalesce(${t.livingChildren}, 0) between 0 and 30`),
    check("patient_profile_events_text_ck", sql`coalesce(length(${t.physicalActivity}), 0) <= 300 and coalesce(length(${t.diet}), 0) <= 300 and coalesce(length(${t.sleep}), 0) <= 300 and coalesce(length(${t.occupation}), 0) <= 200 and coalesce(length(${t.exposures}), 0) <= 1000 and coalesce(length(${t.caregiver}), 0) <= 200 and coalesce(length(${t.socialNote}), 0) <= 1000 and coalesce(length(${t.obstetricNote}), 0) <= 1000`),
    index("patient_profile_events_patient_idx").on(t.organizationId, t.patientId, t.recordedAt),
    uniqueIndex("patient_profile_events_one_successor_uq").on(t.supersedesId).where(sql`${t.supersedesId} is not null`),
    uniqueIndex("patient_profile_events_one_root_uq").on(t.patientId).where(sql`${t.supersedesId} is null`),
  ],
);

export const medicationOrigin = pgEnum("medication_origin", MEDICATION_ORIGINS);
export const medicationEventKind = pgEnum("medication_event_kind", ["recorded", "corrected", "stopped", "resumed", "entered_in_error"]);
export const medicationStatus = pgEnum("medication_status", ["active", "stopped", "entered_in_error"]);

/** Current treatments: lines of this clinic's prescriptions taken into the list, and treatments from other doctors. */
export const patientMedicationEvents = pgTable(
  "patient_medication_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    medicationId: uuid("medication_id").notNull(),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => patientMedicationEvents.id),
    eventKind: medicationEventKind("event_kind").notNull(),
    status: medicationStatus("status").notNull(),
    name: text("name").notNull(),
    dosage: text("dosage"),
    indication: text("indication"),
    origin: medicationOrigin("origin").notNull(),
    /** The doctor who prescribed it, as written (this clinic's doctor for a line taken from a prescription). */
    prescriber: text("prescriber"),
    /** The line of this clinic's prescription the treatment comes from. */
    prescriptionItemId: uuid("prescription_item_id").references(() => prescriptionItems.id),
    startDate: date("start_date", { mode: "string" }),
    stopDate: date("stop_date", { mode: "string" }),
    statusReason: text("status_reason"),
    note: text("note"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("patient_medication_events_text_ck", sql`length(trim(${t.name})) between 1 and 200 and coalesce(length(${t.dosage}), 0) <= 300 and coalesce(length(${t.indication}), 0) <= 200 and coalesce(length(${t.prescriber}), 0) <= 200 and coalesce(length(${t.statusReason}), 0) <= 500 and coalesce(length(${t.note}), 0) <= 1000`),
    check("patient_medication_events_origin_ck", sql`${t.prescriptionItemId} is null or ${t.origin} = 'this_clinic'`),
    check("patient_medication_events_dates_ck", sql`${t.stopDate} is null or ${t.startDate} is null or ${t.stopDate} >= ${t.startDate}`),
    check("patient_medication_events_status_ck", sql`(${t.status} = 'active' and ${t.stopDate} is null) or (${t.status} = 'stopped' and ${t.stopDate} is not null) or (${t.status} = 'entered_in_error' and coalesce(length(trim(${t.statusReason})), 0) >= 1)`),
    index("patient_medication_events_patient_idx").on(t.organizationId, t.patientId, t.recordedAt),
    index("patient_medication_events_series_idx").on(t.organizationId, t.medicationId, t.recordedAt),
    uniqueIndex("patient_medication_events_one_successor_uq").on(t.supersedesId).where(sql`${t.supersedesId} is not null`),
    uniqueIndex("patient_medication_events_one_root_uq").on(t.medicationId).where(sql`${t.supersedesId} is null`),
    // A prescription line is taken into the list once.
    uniqueIndex("patient_medication_events_item_uq").on(t.prescriptionItemId).where(sql`${t.prescriptionItemId} is not null and ${t.supersedesId} is null`),
  ],
);

export const coveragePayer = pgEnum("coverage_payer", COVERAGE_PAYERS);
export const coverageHolder = pgEnum("coverage_holder", COVERAGE_HOLDERS);
export const beneficiaryRelation = pgEnum("beneficiary_relation", BENEFICIARY_RELATIONS);
export const coverageEventKind = pgEnum("coverage_event_kind", ["recorded", "corrected", "ended"]);

/**
 * Social security and insurance cover (administrative): fund or insurer, insured number, Chifa card, insured person
 * or beneficiary (ayant droit), 100 % cover for a chronic disease with its end date. No number format is assumed.
 */
export const patientCoverageEvents = pgTable(
  "patient_coverage_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    coverageId: uuid("coverage_id").notNull(),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => patientCoverageEvents.id),
    eventKind: coverageEventKind("event_kind").notNull(),
    isActive: boolean("is_active").notNull(),
    payer: coveragePayer("payer").notNull(),
    payerName: text("payer_name"),
    insuredNumber: text("insured_number"),
    chifaCardNumber: text("chifa_card_number"),
    holder: coverageHolder("holder").notNull(),
    insuredName: text("insured_name"),
    beneficiaryRelation: beneficiaryRelation("beneficiary_relation"),
    fullCoverage: boolean("full_coverage").notNull().default(false),
    fullCoverageUntil: date("full_coverage_until", { mode: "string" }),
    validUntil: date("valid_until", { mode: "string" }),
    note: text("note"),
    statusReason: text("status_reason"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("patient_coverage_events_payer_name_ck", sql`(${t.payer} in ('cnas', 'casnos', 'military') and ${t.payerName} is null) or coalesce(length(trim(${t.payerName})), 0) between 1 and 200`),
    check("patient_coverage_events_holder_ck", sql`(${t.holder} = 'self' and ${t.insuredName} is null and ${t.beneficiaryRelation} is null) or (${t.holder} = 'beneficiary' and coalesce(length(trim(${t.insuredName})), 0) between 1 and 200 and ${t.beneficiaryRelation} is not null)`),
    check("patient_coverage_events_full_ck", sql`${t.fullCoverage} or ${t.fullCoverageUntil} is null`),
    check("patient_coverage_events_numbers_ck", sql`(${t.insuredNumber} is null or ${t.insuredNumber} ~ '^[0-9A-Za-z][0-9A-Za-z /.-]{0,39}$') and (${t.chifaCardNumber} is null or ${t.chifaCardNumber} ~ '^[0-9A-Za-z][0-9A-Za-z /.-]{0,39}$')`),
    check("patient_coverage_events_text_ck", sql`coalesce(length(${t.note}), 0) <= 1000 and coalesce(length(${t.statusReason}), 0) <= 500 and (${t.isActive} or coalesce(length(trim(${t.statusReason})), 0) >= 1)`),
    index("patient_coverage_events_patient_idx").on(t.organizationId, t.patientId, t.recordedAt),
    index("patient_coverage_events_series_idx").on(t.organizationId, t.coverageId, t.recordedAt),
    uniqueIndex("patient_coverage_events_one_successor_uq").on(t.supersedesId).where(sql`${t.supersedesId} is not null`),
    uniqueIndex("patient_coverage_events_one_root_uq").on(t.coverageId).where(sql`${t.supersedesId} is null`),
  ],
);
