import { sql } from "drizzle-orm";
import { AnyPgColumn, boolean, check, customType, date, index, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
// Relative imports: drizzle-kit loads the schema without the "@/" alias.
import { createdAt, id, organizationId, updatedAt, version } from "../../server/db/schema/_shared";
import { performedProcedures } from "../../server/db/schema/clinical";
import { patients } from "../../server/db/schema/patients";
import { memberships, organizations, users } from "../../server/db/schema/platform";
import { treatmentPlanItems } from "../../server/db/schema/treatment";

export const odontogramFindingKind = pgEnum("odontogram_finding_kind", [
  "caries", "existing_filling", "crown", "bridge", "missing", "implant",
  "root_canal", "fracture", "mobility", "other", "unerupted", "erupting", "exfoliated",
]);
export const odontogramFindingStatus = pgEnum("odontogram_finding_status", ["active", "resolved", "entered_in_error"]);

/**
 * Append-only odontogram event. A resolution/correction inserts a new row that
 * supersedes the previous current row; the clinical observation is never edited.
 */
export const odontogramFindings = pgTable("odontogram_findings", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  toothNumber: text("tooth_number").notNull(),
  surfaces: text("surfaces").array().notNull().default(sql`'{}'::text[]`),
  kind: odontogramFindingKind("kind").notNull(),
  status: odontogramFindingStatus("status").notNull().default("active"),
  note: text("note"),
  observedOn: date("observed_on", { mode: "string" }).notNull(),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  treatmentPlanItemId: uuid("treatment_plan_item_id").references(() => treatmentPlanItems.id),
  performedProcedureId: uuid("performed_procedure_id").references(() => performedProcedures.id),
  supersedesId: uuid("supersedes_id").references((): AnyPgColumn => odontogramFindings.id),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("odontogram_findings_patient_idx").on(t.organizationId, t.patientId, t.toothNumber, t.createdAt),
  uniqueIndex("odontogram_findings_supersedes_uq").on(t.supersedesId),
  check("odontogram_findings_fdi_valid", sql`
    ${t.toothNumber} ~ '^[1-8][1-8]$' and (
      (substring(${t.toothNumber}, 1, 1)::int <= 4 and substring(${t.toothNumber}, 2, 1)::int <= 8)
      or (substring(${t.toothNumber}, 1, 1)::int >= 5 and substring(${t.toothNumber}, 2, 1)::int <= 5)
    )`),
  // A shed tooth is a primary tooth (quadrants 5–8). Compared as text: the value was added in the same migration.
  check("odontogram_findings_exfoliated_primary", sql`${t.kind}::text <> 'exfoliated' or substring(${t.toothNumber}, 1, 1)::int >= 5`),
  check("odontogram_findings_surfaces_valid", sql`${t.surfaces} <@ ARRAY['mesial','distal','occlusal','buccal','lingual','palatal','incisal']::text[]`),
]);

export const dentalDentition = pgEnum("dental_dentition", ["permanent", "mixed", "primary"]);

/**
 * The chart a patient's teeth are shown on, chosen by a practitioner. Without a row the chart follows the patient's age.
 * One row per patient, updated in place; every change is audited and kept in record_changes.
 */
export const patientDentitions = pgTable("patient_dentitions", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  dentition: dentalDentition("dentition").notNull(),
  setByUserId: uuid("set_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("patient_dentitions_patient_uq").on(t.organizationId, t.patientId),
]);

/** PostgreSQL array literal → items. The driver may hand over either a parsed array or the raw "{…}" text. */
function arrayItems(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  const text = String(value).trim();
  if (text === "{}") return [];
  return text.replace(/^\{|\}$/g, "").split(",").map((item) => (item === "NULL" ? null : item));
}

/** smallint[] with empty sites kept as null: the driver hands NULL items over as NaN. */
const siteNumbers = customType<{ data: (number | null)[]; driverData: string }>({
  dataType: () => "smallint[]",
  toDriver: (value) => `{${value.map((item) => (item === null ? "NULL" : String(item))).join(",")}}`,
  fromDriver: (value) => arrayItems(value).map((item) => {
    const n = item === null ? Number.NaN : Number(item);
    return Number.isFinite(n) ? n : null;
  }),
});

/** boolean[] decoded from "t"/"f" as well as true/false. */
const siteFlags = customType<{ data: boolean[]; driverData: string }>({
  dataType: () => "boolean[]",
  toDriver: (value) => `{${value.map((item) => (item ? "t" : "f")).join(",")}}`,
  fromDriver: (value) => arrayItems(value).map((item) => item === true || item === "t" || item === "true"),
});

export const perioChartStatus = pgEnum("dentistry_perio_chart_status", ["draft", "signed", "discarded", "entered_in_error"]);

/**
 * A periodontal examination. Filled tooth by tooth while draft; once signed it never changes (the database refuses it),
 * a mistaken chart is marked entered in error with a reason. A draft can be discarded.
 */
export const perioCharts = pgTable("dentistry_perio_charts", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  examinedOn: date("examined_on", { mode: "string" }).notNull(),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  status: perioChartStatus("status").notNull().default("draft"),
  note: text("note"),
  signedByUserId: uuid("signed_by_user_id").references(() => users.id),
  signedAt: timestamp("signed_at", { withTimezone: true }),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  version: version(),
}, (t) => [
  index("dentistry_perio_charts_patient_idx").on(t.organizationId, t.patientId, t.examinedOn),
  check("dentistry_perio_charts_note_ck", sql`${t.note} is null or length(${t.note}) <= 2000`),
  check("dentistry_perio_charts_signed_ck", sql`${t.status} not in ('signed', 'entered_in_error') or (${t.signedByUserId} is not null and ${t.signedAt} is not null)`),
  check("dentistry_perio_charts_error_ck", sql`(${t.status} = 'entered_in_error') = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);

/**
 * One tooth of a periodontal chart. Six sites, always in the same order: buccal distal, buccal middle, buccal mesial,
 * lingual/palatal distal, middle, mesial. Probing depth and recession in millimetres (recession below zero = gingival
 * margin above the enamel-cement junction); clinical attachment is computed, never stored.
 */
export const perioTeeth = pgTable("dentistry_perio_teeth", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  chartId: uuid("chart_id").notNull().references(() => perioCharts.id),
  toothNumber: text("tooth_number").notNull(),
  missing: boolean("missing").notNull().default(false),
  implant: boolean("implant").notNull().default(false),
  mobility: smallint("mobility"),
  furcationBuccal: smallint("furcation_buccal"),
  furcationLingual: smallint("furcation_lingual"),
  probing: siteNumbers("probing").notNull().default(sql`'{NULL,NULL,NULL,NULL,NULL,NULL}'::smallint[]`),
  recession: siteNumbers("recession").notNull().default(sql`'{NULL,NULL,NULL,NULL,NULL,NULL}'::smallint[]`),
  bleeding: siteFlags("bleeding").notNull().default(sql`'{f,f,f,f,f,f}'::boolean[]`),
  plaque: siteFlags("plaque").notNull().default(sql`'{f,f,f,f,f,f}'::boolean[]`),
  suppuration: siteFlags("suppuration").notNull().default(sql`'{f,f,f,f,f,f}'::boolean[]`),
  updatedByUserId: uuid("updated_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("dentistry_perio_teeth_tooth_uq").on(t.chartId, t.toothNumber),
  check("dentistry_perio_teeth_tooth_ck", sql`${t.toothNumber} ~ '^[1-4][1-8]$'`),
  check("dentistry_perio_teeth_mobility_ck", sql`${t.mobility} is null or ${t.mobility} between 0 and 3`),
  check("dentistry_perio_teeth_furcation_ck", sql`(${t.furcationBuccal} is null or ${t.furcationBuccal} between 0 and 3) and (${t.furcationLingual} is null or ${t.furcationLingual} between 0 and 3)`),
  check("dentistry_perio_teeth_sites_ck", sql`cardinality(${t.probing}) = 6 and cardinality(${t.recession}) = 6 and cardinality(${t.bleeding}) = 6
    and cardinality(${t.plaque}) = 6 and cardinality(${t.suppuration}) = 6
    and array_position(${t.bleeding}, null) is null and array_position(${t.plaque}, null) is null and array_position(${t.suppuration}, null) is null`),
  check("dentistry_perio_teeth_values_ck", sql`0 <= all(${t.probing}) and 15 >= all(${t.probing}) and -5 <= all(${t.recession}) and 15 >= all(${t.recession})`),
  // A missing tooth carries no measurement.
  check("dentistry_perio_teeth_missing_ck", sql`not ${t.missing} or (not ${t.implant} and ${t.mobility} is null and ${t.furcationBuccal} is null and ${t.furcationLingual} is null
    and array_remove(${t.probing}, null) = '{}' and array_remove(${t.recession}, null) = '{}'
    and not (true = any(${t.bleeding})) and not (true = any(${t.plaque})) and not (true = any(${t.suppuration})))`),
]);
