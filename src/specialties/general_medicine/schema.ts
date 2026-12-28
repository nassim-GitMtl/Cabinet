import { sql } from "drizzle-orm";
import { boolean, check, date, index, numeric, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
// Relative imports: drizzle-kit loads the schema without the "@/" alias.
import { createdAt, id, organizationId, updatedAt, version } from "../../server/db/schema/_shared";
import { patients } from "../../server/db/schema/patients";
import { memberships, organizations, users } from "../../server/db/schema/platform";
import {
  BP_TARGET_MEASURES, CHECK_CODES, HOME_BP_PERIODS, MAX_HOME_BP_READINGS, MAX_INTERVAL_MONTHS, MIN_INTERVAL_MONTHS, TARGET_MEASURES,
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
