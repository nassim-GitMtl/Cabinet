import { sql } from "drizzle-orm";
import { boolean, check, date, index, numeric, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
// Relative imports: drizzle-kit loads the schema without the "@/" alias.
import { createdAt, id, organizationId, updatedAt, version } from "../../server/db/schema/_shared";
import { encounters } from "../../server/db/schema/clinical";
import { patients } from "../../server/db/schema/patients";
import { memberships, organizations, users } from "../../server/db/schema/platform";
import {
  BP_TARGET_MEASURES, CHECK_CODES, EDUCATION_TOPICS, EXACERBATION_SEVERITIES, HOME_BP_PERIODS, MAX_HOME_BP_READINGS, MAX_INTERVAL_MONTHS, MIN_INTERVAL_MONTHS,
  RAMADAN_DECISIONS, RAMADAN_RISK_CATEGORIES, SCREENING_CODES, SORE_THROAT_AGE_BANDS, TARGET_MEASURES,
} from "./codes";

const codes = (values: readonly string[]) => sql.raw(values.map((value) => `'${value}'`).join(", "));

export const monitoringCheckStatus = pgEnum("general_medicine_check_status", ["active", "stopped"]);

/**
 * A check scheduled on a chronic follow-up plan (`chronic_care_events.care_plan_id`): what to check and how often,
 * both chosen by the clinician. The interval can change while active; a stopped check is closed for good.
 */
export const monitoringChecks = pgTable("general_medicine_monitoring_checks", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  carePlanId: uuid("care_plan_id").notNull(),
  code: text("code").notNull(),
  customLabel: text("custom_label"),
  intervalMonths: smallint("interval_months").notNull(),
  startedOn: date("started_on", { mode: "string" }).notNull(),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  status: monitoringCheckStatus("status").notNull().default("active"),
  stoppedAt: timestamp("stopped_at", { withTimezone: true }),
  stoppedByUserId: uuid("stopped_by_user_id").references(() => users.id),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  version: version(),
}, (t) => [
  index("general_medicine_monitoring_checks_patient_idx").on(t.organizationId, t.patientId, t.carePlanId),
  uniqueIndex("general_medicine_monitoring_checks_active_uq").on(t.organizationId, t.carePlanId, t.code)
    .where(sql`${t.status} = 'active' and ${t.code} <> 'other'`),
  check("general_medicine_monitoring_checks_code_ck", sql`${t.code} in (${codes(CHECK_CODES)})`),
  check("general_medicine_monitoring_checks_label_ck", sql`(${t.code} = 'other') = (${t.customLabel} is not null)
    and (${t.customLabel} is null or length(trim(${t.customLabel})) between 1 and 120)`),
  check("general_medicine_monitoring_checks_interval_ck", sql`${t.intervalMonths} between ${sql.raw(String(MIN_INTERVAL_MONTHS))} and ${sql.raw(String(MAX_INTERVAL_MONTHS))}`),
  check("general_medicine_monitoring_checks_stopped_ck", sql`(${t.status} = 'stopped') = (${t.stoppedAt} is not null)
    and (${t.stoppedAt} is null) = (${t.stoppedByUserId} is null)`),
]);

/** One time a check was done, with a short result. Never edited: a wrong record is marked entered in error. */
export const monitoringRecords = pgTable("general_medicine_monitoring_records", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  checkId: uuid("check_id").notNull().references(() => monitoringChecks.id),
  doneOn: date("done_on", { mode: "string" }).notNull(),
  result: text("result"),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("general_medicine_monitoring_records_check_idx").on(t.checkId, t.doneOn),
  check("general_medicine_monitoring_records_result_ck", sql`${t.result} is null or length(${t.result}) <= 500`),
  check("general_medicine_monitoring_records_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);

export const targetStatus = pgEnum("general_medicine_target_status", ["active", "ended"]);

/**
 * A target set by the clinician on a follow-up plan. Blood pressures keep upper limits (`high_value` systolic,
 * `diastolic_high`); other measures a lower limit, an upper limit or both. A target is never edited: changing it ends
 * it and starts a new one, so the file keeps which target applied when.
 */
export const followUpTargets = pgTable("general_medicine_targets", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  carePlanId: uuid("care_plan_id").notNull(),
  measure: text("measure").notNull(),
  lowValue: numeric("low_value", { precision: 6, scale: 2 }),
  highValue: numeric("high_value", { precision: 6, scale: 2 }),
  diastolicHigh: smallint("diastolic_high"),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  status: targetStatus("status").notNull().default("active"),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  endedByUserId: uuid("ended_by_user_id").references(() => users.id),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  version: version(),
}, (t) => [
  index("general_medicine_targets_patient_idx").on(t.organizationId, t.patientId, t.carePlanId),
  uniqueIndex("general_medicine_targets_active_uq").on(t.organizationId, t.carePlanId, t.measure).where(sql`${t.status} = 'active'`),
  check("general_medicine_targets_measure_ck", sql`${t.measure} in (${codes(TARGET_MEASURES)})`),
  check("general_medicine_targets_bounds_ck", sql`case when ${t.measure} in (${codes(BP_TARGET_MEASURES)})
    then ${t.lowValue} is null and ${t.highValue} between 60 and 250 and ${t.diastolicHigh} between 30 and 150 and ${t.highValue} > ${t.diastolicHigh}
    else ${t.diastolicHigh} is null and (${t.lowValue} is not null or ${t.highValue} is not null)
      and coalesce(${t.lowValue}, 1) > 0 and coalesce(${t.highValue}, 1) > 0
      and (${t.lowValue} is null or ${t.highValue} is null or ${t.lowValue} < ${t.highValue}) end`),
  check("general_medicine_targets_ended_ck", sql`(${t.status} = 'ended') = (${t.endedAt} is not null)
    and (${t.endedAt} is null) = (${t.endedByUserId} is null)`),
]);

/** Home blood-pressure readings the patient brought, entered together. Never edited: marked entered in error. */
export const homeBpSeries = pgTable("general_medicine_home_bp_series", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  note: text("note"),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("general_medicine_home_bp_series_patient_idx").on(t.organizationId, t.patientId, t.createdAt),
  check("general_medicine_home_bp_series_note_ck", sql`${t.note} is null or length(${t.note}) <= 500`),
  check("general_medicine_home_bp_series_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);

/** One reading of a home series, added with the series and never changed. */
export const homeBpReadings = pgTable("general_medicine_home_bp_readings", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  seriesId: uuid("series_id").notNull().references(() => homeBpSeries.id),
  position: smallint("position").notNull(),
  measuredOn: date("measured_on", { mode: "string" }).notNull(),
  period: text("period").notNull(),
  systolic: smallint("systolic").notNull(),
  diastolic: smallint("diastolic").notNull(),
  pulse: smallint("pulse"),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("general_medicine_home_bp_readings_position_uq").on(t.seriesId, t.position),
  check("general_medicine_home_bp_readings_position_ck", sql`${t.position} between 1 and ${sql.raw(String(MAX_HOME_BP_READINGS))}`),
  check("general_medicine_home_bp_readings_period_ck", sql`${t.period} in (${codes(HOME_BP_PERIODS)})`),
  check("general_medicine_home_bp_readings_values_ck", sql`${t.systolic} between 50 and 300 and ${t.diastolic} between 20 and 200
    and ${t.systolic} > ${t.diastolic} and (${t.pulse} is null or ${t.pulse} between 20 and 250)`),
]);

/**
 * One INR of a patient on a vitamin K antagonist, on a follow-up plan: the value, the dose decided, the next INR date
 * chosen by the clinician, and the plan's INR range at that moment (kept so the history reads as it did then).
 */
export const inrEntries = pgTable("general_medicine_inr_entries", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  carePlanId: uuid("care_plan_id").notNull(),
  measuredOn: date("measured_on", { mode: "string" }).notNull(),
  inr: numeric("inr", { precision: 4, scale: 2 }).notNull(),
  targetLow: numeric("target_low", { precision: 6, scale: 2 }),
  targetHigh: numeric("target_high", { precision: 6, scale: 2 }),
  dose: text("dose"),
  nextInrOn: date("next_inr_on", { mode: "string" }),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("general_medicine_inr_entries_plan_idx").on(t.organizationId, t.carePlanId, t.measuredOn),
  index("general_medicine_inr_entries_patient_idx").on(t.organizationId, t.patientId, t.measuredOn),
  check("general_medicine_inr_entries_inr_ck", sql`${t.inr} between 0.5 and 20`),
  check("general_medicine_inr_entries_dose_ck", sql`${t.dose} is null or length(${t.dose}) <= 300`),
  check("general_medicine_inr_entries_next_ck", sql`${t.nextInrOn} is null or ${t.nextInrOn} >= ${t.measuredOn}`),
  check("general_medicine_inr_entries_range_ck", sql`${t.targetLow} is null or ${t.targetHigh} is null or ${t.targetLow} < ${t.targetHigh}`),
  check("general_medicine_inr_entries_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);

/**
 * A McIsaac score for a sore throat: the four signs and the age band the clinician entered, and the total they give,
 * kept with the visit when it was taken during one. The database recomputes the total. Never edited: marked entered in
 * error.
 */
export const soreThroatScores = pgTable("general_medicine_sore_throat_scores", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  encounterId: uuid("encounter_id").references(() => encounters.id),
  scoredOn: date("scored_on", { mode: "string" }).notNull(),
  fever: boolean("fever").notNull(),
  noCough: boolean("no_cough").notNull(),
  tenderNodes: boolean("tender_nodes").notNull(),
  tonsils: boolean("tonsils").notNull(),
  ageBand: text("age_band").notNull(),
  /** True when the band comes from an exact birth date, false when the clinician chose it. */
  ageFromBirthDate: boolean("age_from_birth_date").notNull(),
  total: smallint("total").notNull(),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("general_medicine_sore_throat_scores_patient_idx").on(t.organizationId, t.patientId, t.scoredOn),
  index("general_medicine_sore_throat_scores_encounter_idx").on(t.encounterId),
  check("general_medicine_sore_throat_scores_age_ck", sql`${t.ageBand} in (${codes(SORE_THROAT_AGE_BANDS)})`),
  check("general_medicine_sore_throat_scores_total_ck", sql`${t.total} = ${t.fever}::int + ${t.noCough}::int + ${t.tenderNodes}::int
    + ${t.tonsils}::int + case ${t.ageBand} when '3_14' then 1 when '15_44' then 0 else -1 end`),
  check("general_medicine_sore_throat_scores_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);

/**
 * An asthma or COPD exacerbation on a follow-up plan, as the clinician records it: when it started, its severity, what
 * set it off, the treatment, and whether it needed oral corticosteroids, an emergency visit or a hospital stay. Never
 * edited: marked entered in error.
 */
export const exacerbations = pgTable("general_medicine_exacerbations", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  carePlanId: uuid("care_plan_id").notNull(),
  startedOn: date("started_on", { mode: "string" }).notNull(),
  severity: text("severity").notNull(),
  triggers: text("triggers"),
  treatment: text("treatment"),
  oralCorticosteroids: boolean("oral_corticosteroids").notNull(),
  emergencyVisit: boolean("emergency_visit").notNull(),
  hospitalised: boolean("hospitalised").notNull(),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("general_medicine_exacerbations_plan_idx").on(t.organizationId, t.carePlanId, t.startedOn),
  index("general_medicine_exacerbations_patient_idx").on(t.organizationId, t.patientId, t.startedOn),
  check("general_medicine_exacerbations_severity_ck", sql`${t.severity} in (${codes(EXACERBATION_SEVERITIES)})`),
  check("general_medicine_exacerbations_text_ck", sql`(${t.triggers} is null or length(${t.triggers}) <= 300)
    and (${t.treatment} is null or length(${t.treatment}) <= 500)`),
  check("general_medicine_exacerbations_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);

/**
 * A diabetes education session given on a follow-up plan: the date, the topics covered and a short note. Never edited:
 * marked entered in error.
 */
export const educationSessions = pgTable("general_medicine_education_sessions", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  carePlanId: uuid("care_plan_id").notNull(),
  givenOn: date("given_on", { mode: "string" }).notNull(),
  topics: text("topics").array().notNull(),
  otherTopic: text("other_topic"),
  note: text("note"),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("general_medicine_education_sessions_plan_idx").on(t.organizationId, t.carePlanId, t.givenOn),
  check("general_medicine_education_sessions_topics_ck", sql`cardinality(${t.topics}) between 1 and ${sql.raw(String(EDUCATION_TOPICS.length))}
    and ${t.topics} <@ array[${codes(EDUCATION_TOPICS)}]::text[]`),
  check("general_medicine_education_sessions_other_ck", sql`('other' = any(${t.topics})) = (coalesce(length(trim(${t.otherTopic})), 0) > 0)
    and (${t.otherTopic} is null or length(${t.otherTopic}) <= 120)`),
  check("general_medicine_education_sessions_note_ck", sql`${t.note} is null or length(${t.note}) <= 500`),
  check("general_medicine_education_sessions_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);

/**
 * The fasting plan of one Ramadan (Hijri year) on a diabetes follow-up plan, decided by the practitioner: the risk
 * category they chose and the reference they used, their advice, the treatment changes, the monitoring, and when to break
 * the fast. Never edited: a new plan for the same Ramadan replaces it, a wrong one is marked entered in error.
 */
export const ramadanPlans = pgTable("general_medicine_ramadan_plans", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  carePlanId: uuid("care_plan_id").notNull(),
  hijriYear: smallint("hijri_year").notNull(),
  discussedOn: date("discussed_on", { mode: "string" }).notNull(),
  riskCategory: text("risk_category").notNull(),
  riskSource: text("risk_source").notNull(),
  decision: text("decision").notNull(),
  treatmentChanges: text("treatment_changes"),
  monitoring: text("monitoring"),
  breakFast: text("break_fast"),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("general_medicine_ramadan_plans_plan_idx").on(t.organizationId, t.carePlanId, t.hijriYear),
  check("general_medicine_ramadan_plans_year_ck", sql`${t.hijriYear} between 1440 and 1600`),
  check("general_medicine_ramadan_plans_risk_ck", sql`${t.riskCategory} in (${codes(RAMADAN_RISK_CATEGORIES)})
    and length(trim(${t.riskSource})) between 1 and 300`),
  check("general_medicine_ramadan_plans_decision_ck", sql`${t.decision} in (${codes(RAMADAN_DECISIONS)})`),
  check("general_medicine_ramadan_plans_text_ck", sql`(${t.treatmentChanges} is null or length(${t.treatmentChanges}) <= 1000)
    and (${t.monitoring} is null or length(${t.monitoring}) <= 500) and (${t.breakFast} is null or length(${t.breakFast}) <= 500)`),
  check("general_medicine_ramadan_plans_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);

/**
 * A screening or preventive check the patient had, here or elsewhere: what, when (approximate when the patient only
 * remembers roughly), and the result as reported. The latest valid record of each test is its last date. Never edited:
 * marked entered in error.
 */
export const screeningRecords = pgTable("general_medicine_screening_records", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  code: text("code").notNull(),
  customLabel: text("custom_label"),
  doneOn: date("done_on", { mode: "string" }).notNull(),
  approximate: boolean("approximate").notNull().default(false),
  result: text("result"),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("general_medicine_screening_records_patient_idx").on(t.organizationId, t.patientId, t.code, t.doneOn),
  check("general_medicine_screening_records_code_ck", sql`${t.code} in (${codes(SCREENING_CODES)})`),
  check("general_medicine_screening_records_label_ck", sql`(${t.code} = 'other') = (coalesce(length(trim(${t.customLabel})), 0) > 0)
    and (${t.customLabel} is null or length(${t.customLabel}) <= 120)`),
  check("general_medicine_screening_records_result_ck", sql`${t.result} is null or length(${t.result}) <= 300`),
  check("general_medicine_screening_records_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);

/**
 * A review of the patient's current treatments by a practitioner: the date, how many medicines were current then
 * (counted by the server), what was changed, and the next review date the practitioner chose. Never edited: marked
 * entered in error.
 */
export const medicationReviews = pgTable("general_medicine_medication_reviews", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  reviewedOn: date("reviewed_on", { mode: "string" }).notNull(),
  medicineCount: smallint("medicine_count").notNull(),
  changes: text("changes"),
  nextReviewOn: date("next_review_on", { mode: "string" }),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("general_medicine_medication_reviews_patient_idx").on(t.organizationId, t.patientId, t.reviewedOn),
  check("general_medicine_medication_reviews_count_ck", sql`${t.medicineCount} between 0 and 200`),
  check("general_medicine_medication_reviews_changes_ck", sql`${t.changes} is null or length(${t.changes}) <= 1000`),
  check("general_medicine_medication_reviews_next_ck", sql`${t.nextReviewOn} is null or ${t.nextReviewOn} > ${t.reviewedOn}`),
  check("general_medicine_medication_reviews_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);
