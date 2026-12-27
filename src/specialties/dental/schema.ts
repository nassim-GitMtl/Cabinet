import { sql } from "drizzle-orm";
import { AnyPgColumn, boolean, check, customType, date, index, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
// Relative imports: drizzle-kit loads the schema without the "@/" alias.
import { createdAt, id, organizationId, updatedAt, version } from "../../server/db/schema/_shared";
import { performedProcedures } from "../../server/db/schema/clinical";
import { patients } from "../../server/db/schema/patients";
import { memberships, organizations, users } from "../../server/db/schema/platform";
import { treatmentPlanItems } from "../../server/db/schema/treatment";
import {
  APICAL_DIAGNOSES, CANAL_NAMES, ENDO_KINDS, IRRIGANTS, LENGTH_METHODS, MAX_LENGTH_TENTHS, MAX_TAPER, MEDICATIONS,
  MIN_LENGTH_TENTHS, MIN_TAPER, ISO_SIZES, LENGTH_STEP_TENTHS, OBTURATION_TECHNIQUES, PULP_DIAGNOSES, SEALERS, SESSION_STEPS,
} from "./endo";

/** A SQL list literal ('a', 'b') from one of the module's code lists. */
const codes = (values: readonly (string | number)[]) =>
  sql.raw(values.map((value) => (typeof value === "number" ? String(value) : `'${value}'`)).join(", "));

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

export const endoStatus = pgEnum("dentistry_endo_status", ["open", "completed", "abandoned", "entered_in_error"]);
export const endoKind = pgEnum("dentistry_endo_kind", ENDO_KINDS);
export const pulpDiagnosis = pgEnum("dentistry_pulp_diagnosis", PULP_DIAGNOSES);
export const apicalDiagnosis = pgEnum("dentistry_apical_diagnosis", APICAL_DIAGNOSES);

/**
 * A root canal treatment of one tooth, from the first session to the obturation. Open while sessions are recorded;
 * completed by a signer, after which the database refuses changes (a mistaken record is marked entered in error with a
 * reason). An open treatment can be abandoned with a reason (extraction, referral). One open treatment per tooth.
 */
export const endoTreatments = pgTable("dentistry_endo_treatments", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  patientId: uuid("patient_id").notNull().references(() => patients.id),
  toothNumber: text("tooth_number").notNull(),
  kind: endoKind("kind").notNull(),
  pulpDiagnosis: pulpDiagnosis("pulp_diagnosis"),
  apicalDiagnosis: apicalDiagnosis("apical_diagnosis"),
  startedOn: date("started_on", { mode: "string" }).notNull(),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  status: endoStatus("status").notNull().default("open"),
  note: text("note"),
  completedOn: date("completed_on", { mode: "string" }),
  completedByUserId: uuid("completed_by_user_id").references(() => users.id),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  closingReason: text("closing_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  version: version(),
}, (t) => [
  index("dentistry_endo_treatments_patient_idx").on(t.organizationId, t.patientId, t.toothNumber, t.startedOn),
  uniqueIndex("dentistry_endo_treatments_open_uq").on(t.organizationId, t.patientId, t.toothNumber).where(sql`${t.status} = 'open'`),
  check("dentistry_endo_treatments_tooth_ck", sql`${t.toothNumber} ~ '^([1-4][1-8]|[5-8][1-5])$'`),
  check("dentistry_endo_treatments_note_ck", sql`${t.note} is null or length(${t.note}) <= 2000`),
  check("dentistry_endo_treatments_completed_ck", sql`(${t.status} in ('completed', 'entered_in_error')) = (${t.completedByUserId} is not null)
    and (${t.completedByUserId} is null) = (${t.completedAt} is null) and (${t.completedByUserId} is null) = (${t.completedOn} is null)`),
  check("dentistry_endo_treatments_dates_ck", sql`${t.completedOn} is null or ${t.completedOn} >= ${t.startedOn}`),
  check("dentistry_endo_treatments_reason_ck", sql`(${t.status} in ('abandoned', 'entered_in_error')) = (coalesce(length(trim(${t.closingReason})), 0) > 0)`),
]);

/**
 * A canal of a treatment: working length from a named reference point, how it was measured, master apical file.
 * Changed only while the treatment is open; a canal added by mistake is marked removed.
 */
export const endoCanals = pgTable("dentistry_endo_canals", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  treatmentId: uuid("treatment_id").notNull().references(() => endoTreatments.id),
  name: text("name").notNull(),
  referencePoint: text("reference_point"),
  workingLengthTenths: smallint("working_length_tenths"),
  lengthMethod: text("length_method"),
  masterFileSize: smallint("master_file_size"),
  masterTaper: smallint("master_taper"),
  removed: boolean("removed").notNull().default(false),
  updatedByUserId: uuid("updated_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("dentistry_endo_canals_name_uq").on(t.treatmentId, t.name),
  check("dentistry_endo_canals_name_ck", sql`${t.name} in (${codes(CANAL_NAMES)})`),
  check("dentistry_endo_canals_reference_ck", sql`${t.referencePoint} is null or length(${t.referencePoint}) between 1 and 60`),
  check("dentistry_endo_canals_length_ck", sql`${t.workingLengthTenths} is null or (${t.workingLengthTenths} between ${sql.raw(String(MIN_LENGTH_TENTHS))} and ${sql.raw(String(MAX_LENGTH_TENTHS))}
    and ${t.workingLengthTenths} % ${sql.raw(String(LENGTH_STEP_TENTHS))} = 0)`),
  check("dentistry_endo_canals_method_ck", sql`${t.lengthMethod} is null or ${t.lengthMethod} in (${codes(LENGTH_METHODS)})`),
  check("dentistry_endo_canals_file_ck", sql`(${t.masterFileSize} is null or ${t.masterFileSize} in (${codes(ISO_SIZES)}))
    and (${t.masterTaper} is null or (${t.masterFileSize} is not null and ${t.masterTaper} between ${sql.raw(String(MIN_TAPER))} and ${sql.raw(String(MAX_TAPER))}))`),
]);

/**
 * One session of a treatment: what was done, irrigants, intracanal medication, obturation technique and sealer, and
 * the performed procedure it belongs to. Never edited; a session recorded by mistake is marked entered in error while
 * the treatment is open.
 */
export const endoSessions = pgTable("dentistry_endo_sessions", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  treatmentId: uuid("treatment_id").notNull().references(() => endoTreatments.id),
  performedOn: date("performed_on", { mode: "string" }).notNull(),
  providerId: uuid("provider_id").notNull().references(() => memberships.id),
  performedProcedureId: uuid("performed_procedure_id").references(() => performedProcedures.id),
  steps: text("steps").array().notNull(),
  irrigants: text("irrigants").array().notNull().default(sql`'{}'::text[]`),
  medication: text("medication"),
  obturationTechnique: text("obturation_technique"),
  sealer: text("sealer"),
  note: text("note"),
  enteredInError: boolean("entered_in_error").notNull().default(false),
  errorReason: text("error_reason"),
  createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("dentistry_endo_sessions_treatment_idx").on(t.treatmentId, t.performedOn),
  check("dentistry_endo_sessions_steps_ck", sql`cardinality(${t.steps}) > 0 and ${t.steps} <@ ARRAY[${codes(SESSION_STEPS)}]::text[]`),
  check("dentistry_endo_sessions_irrigants_ck", sql`${t.irrigants} <@ ARRAY[${codes(IRRIGANTS)}]::text[]`),
  check("dentistry_endo_sessions_medication_ck", sql`${t.medication} is null or (${t.medication} in (${codes(MEDICATIONS)}) and 'medication' = any(${t.steps}))`),
  // An obturation names its technique; sealer and technique only come with an obturation.
  check("dentistry_endo_sessions_obturation_ck", sql`('obturation' = any(${t.steps})) = (${t.obturationTechnique} is not null)
    and (${t.obturationTechnique} is null or ${t.obturationTechnique} in (${codes(OBTURATION_TECHNIQUES)}))
    and (${t.sealer} is null or (${t.obturationTechnique} is not null and ${t.sealer} in (${codes(SEALERS)})))`),
  check("dentistry_endo_sessions_note_ck", sql`${t.note} is null or length(${t.note}) <= 1000`),
  check("dentistry_endo_sessions_error_ck", sql`${t.enteredInError} = (coalesce(length(trim(${t.errorReason})), 0) > 0)`),
]);
