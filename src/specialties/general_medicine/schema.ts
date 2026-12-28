import { sql } from "drizzle-orm";
import { boolean, check, date, index, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
// Relative imports: drizzle-kit loads the schema without the "@/" alias.
import { createdAt, id, organizationId, updatedAt, version } from "../../server/db/schema/_shared";
import { patients } from "../../server/db/schema/patients";
import { memberships, organizations, users } from "../../server/db/schema/platform";
import { CHECK_CODES, MAX_INTERVAL_MONTHS, MIN_INTERVAL_MONTHS } from "./codes";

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
