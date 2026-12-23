import { sql } from "drizzle-orm";
import { check, date, index, integer, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { DIAGNOSTIC_KINDS, ORDER_EVENT_KINDS, RESULT_EVENT_KINDS } from "../../../features/diagnostics/model";
import { createdAt, id, organizationId } from "./_shared";
import { clinicalFiles } from "./clinical-files";
import { correspondents } from "./correspondence";
import { patients } from "./patients";
import { memberships, organizations, users } from "./platform";
import { prescriptions } from "./prescriptions";

// Orders are laboratory and imaging prescriptions (numbered, printed, frozen). What happens to them, and the results
// that come back, are kept here. Every table is append-only: a correction is a new version pointing to the old one.

export const diagnosticOrderEventKind = pgEnum("diagnostic_order_event_kind", ORDER_EVENT_KINDS);

/** Sample taken or exam done, or closed without a result (with the reason). */
export const diagnosticOrderEvents = pgTable(
  "diagnostic_order_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    prescriptionId: uuid("prescription_id").notNull().references(() => prescriptions.id),
    kind: diagnosticOrderEventKind("kind").notNull(),
    occurredOn: date("occurred_on", { mode: "string" }).notNull(),
    note: text("note"),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("diagnostic_order_events_once_uq").on(t.prescriptionId, t.kind),
    check("diagnostic_order_events_note_ck", sql`coalesce(length(${t.note}), 0) <= 1000`),
    check("diagnostic_order_events_reason_ck", sql`${t.kind} <> 'closed' or coalesce(length(trim(${t.note})), 0) >= 1`),
  ],
);

export const diagnosticKind = pgEnum("diagnostic_kind", DIAGNOSTIC_KINDS);
export const diagnosticResultStatus = pgEnum("diagnostic_result_status", ["final", "entered_in_error"]);

/** A laboratory or imaging report, as received. Each correction is a new version of the same result. */
export const diagnosticResults = pgTable(
  "diagnostic_results",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    /** Same value for every version of one result. */
    resultId: uuid("result_id").notNull(),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => diagnosticResults.id),
    kind: diagnosticKind("kind").notNull(),
    /** The order it answers, when it was ordered here. */
    prescriptionId: uuid("prescription_id").references(() => prescriptions.id),
    performerId: uuid("performer_id").references(() => correspondents.id),
    performerName: text("performer_name"),
    title: text("title").notNull(),
    collectedOn: date("collected_on", { mode: "string" }),
    reportedOn: date("reported_on", { mode: "string" }).notNull(),
    conclusion: text("conclusion"),
    /** The paper report, scanned into the patient's documents. */
    fileId: uuid("file_id").references(() => clinicalFiles.id),
    status: diagnosticResultStatus("status").notNull().default("final"),
    statusReason: text("status_reason"),
    recordedByUserId: uuid("recorded_by_user_id").notNull().references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("diagnostic_results_one_successor_uq").on(t.supersedesId).where(sql`${t.supersedesId} is not null`),
    uniqueIndex("diagnostic_results_one_root_uq").on(t.resultId).where(sql`${t.supersedesId} is null`),
    index("diagnostic_results_patient_idx").on(t.organizationId, t.patientId, t.reportedOn),
    index("diagnostic_results_order_idx").on(t.prescriptionId).where(sql`${t.prescriptionId} is not null`),
    check("diagnostic_results_title_ck", sql`length(trim(${t.title})) between 1 and 160`),
    check(
      "diagnostic_results_text_ck",
      sql`coalesce(length(${t.conclusion}), 0) <= 4000 and coalesce(length(${t.performerName}), 0) <= 160 and coalesce(length(${t.statusReason}), 0) <= 500`,
    ),
    check("diagnostic_results_dates_ck", sql`${t.collectedOn} is null or ${t.collectedOn} <= ${t.reportedOn}`),
    check("diagnostic_results_error_ck", sql`${t.status} = 'final' or coalesce(length(trim(${t.statusReason})), 0) >= 1`),
  ],
);

/** One line of a laboratory report: the analysis, its value, unit and the laboratory's reference range. */
export const diagnosticResultValues = pgTable(
  "diagnostic_result_values",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    resultVersionId: uuid("result_version_id").notNull().references(() => diagnosticResults.id),
    position: integer("position").notNull(),
    /** Built-in analysis code (src/features/diagnostics/model.ts), so curves join reports typed in any language. */
    analyteCode: text("analyte_code"),
    analyte: text("analyte").notNull(),
    valueNumeric: numeric("value_numeric"),
    valueText: text("value_text"),
    unit: text("unit"),
    refLow: numeric("ref_low"),
    refHigh: numeric("ref_high"),
    refText: text("ref_text"),
    /** Informative mark: computed from the range, or set by hand for a text value. */
    flag: text("flag"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("diagnostic_result_values_position_uq").on(t.resultVersionId, t.position),
    check("diagnostic_result_values_analyte_ck", sql`length(trim(${t.analyte})) between 1 and 120`),
    check("diagnostic_result_values_value_ck", sql`${t.valueNumeric} is not null or coalesce(length(trim(${t.valueText})), 0) >= 1`),
    check(
      "diagnostic_result_values_text_ck",
      sql`coalesce(length(${t.valueText}), 0) <= 120 and coalesce(length(${t.unit}), 0) <= 40 and coalesce(length(${t.refText}), 0) <= 80`,
    ),
    check("diagnostic_result_values_flag_ck", sql`${t.flag} is null or ${t.flag} in ('low', 'high', 'abnormal')`),
    check("diagnostic_result_values_position_ck", sql`${t.position} between 1 and 60`),
  ],
);

export const diagnosticResultEventKind = pgEnum("diagnostic_result_event_kind", RESULT_EVENT_KINDS);

/** The doctor read the result; the patient was told. Tied to one version: a correction is read again. */
export const diagnosticResultEvents = pgTable(
  "diagnostic_result_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    resultVersionId: uuid("result_version_id").notNull().references(() => diagnosticResults.id),
    kind: diagnosticResultEventKind("kind").notNull(),
    note: text("note"),
    membershipId: uuid("membership_id").notNull().references(() => memberships.id),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("diagnostic_result_events_once_uq").on(t.resultVersionId, t.kind),
    check("diagnostic_result_events_note_ck", sql`coalesce(length(${t.note}), 0) <= 1000`),
  ],
);
