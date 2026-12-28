import { sql } from "drizzle-orm";
import { check, date, index, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt, id, organizationId } from "./_shared";
import { encounters } from "./clinical";
import { patients } from "./patients";
import { memberships, organizations, users } from "./platform";

export const vitalKind = pgEnum("vital_kind", [
  "blood_pressure",
  "heart_rate",
  "temperature",
  "weight",
  "height",
  "head_circumference",
  "oxygen_saturation",
  "respiratory_rate",
  "capillary_glucose",
  "pain_score",
]);

/** One immutable measurement. BMI is derived from the latest height and weight, never stored. */
export const vitalObservations = pgTable(
  "vital_observations",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    encounterId: uuid("encounter_id").references(() => encounters.id),
    kind: vitalKind("kind").notNull(),
    value: numeric("value", { precision: 10, scale: 3 }).notNull(),
    /** Diastolic pressure for blood-pressure observations; null for every other kind. */
    secondaryValue: numeric("secondary_value", { precision: 10, scale: 3 }),
    unit: text("unit").notNull(),
    method: text("method"),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    providerId: uuid("provider_id").notNull().references(() => memberships.id),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("vital_observations_values_ck", sql`${t.value} >= 0 and (${t.secondaryValue} is null or ${t.secondaryValue} >= 0)`),
    check("vital_observations_method_ck", sql`${t.method} is null or length(${t.method}) <= 200`),
    index("vital_observations_patient_time_idx").on(t.organizationId, t.patientId, t.observedAt),
    index("vital_observations_encounter_idx").on(t.encounterId),
  ],
);

export const problemEventKind = pgEnum("problem_event_kind", ["recorded", "corrected", "resolved", "reopened"]);
export const problemClinicalStatus = pgEnum("problem_clinical_status", ["active", "resolved"]);
export const diagnosisRole = pgEnum("diagnosis_role", ["problem", "primary", "secondary"]);

/**
 * Append-only problem/diagnosis history. Every event carries a full snapshot;
 * the current problem list is the latest event for each problem_id.
 */
export const patientProblemEvents = pgTable(
  "patient_problem_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    encounterId: uuid("encounter_id").references(() => encounters.id),
    problemId: uuid("problem_id").notNull(),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => patientProblemEvents.id),
    eventKind: problemEventKind("event_kind").notNull(),
    clinicalStatus: problemClinicalStatus("clinical_status").notNull(),
    diagnosisRole: diagnosisRole("diagnosis_role").notNull().default("problem"),
    label: text("label").notNull(),
    /** Optional code from a source explicitly entered by the clinic; no bundled ICD catalogue is implied. */
    codeSystem: text("code_system"),
    code: text("code"),
    onsetDate: date("onset_date", { mode: "string" }),
    resolvedDate: date("resolved_date", { mode: "string" }),
    note: text("note"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    providerId: uuid("provider_id").notNull().references(() => memberships.id),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("patient_problem_events_label_ck", sql`length(trim(${t.label})) between 1 and 300`),
    check("patient_problem_events_note_ck", sql`${t.note} is null or length(${t.note}) <= 4000`),
    index("patient_problem_events_patient_time_idx").on(t.organizationId, t.patientId, t.recordedAt),
    index("patient_problem_events_problem_idx").on(t.organizationId, t.problemId, t.recordedAt),
    index("patient_problem_events_encounter_idx").on(t.encounterId),
    uniqueIndex("patient_problem_events_one_successor_uq").on(t.supersedesId).where(sql`${t.supersedesId} is not null`),
  ],
);

export const chronicCareProgram = pgEnum("chronic_care_program", [
  "hypertension",
  "type2_diabetes",
  "asthma_copd",
  "dyslipidemia",
  "thyroid",
  "anticoagulation",
  "other",
]);
export const chronicCareStatus = pgEnum("chronic_care_status", ["active", "paused", "completed"]);
export const chronicCareEventKind = pgEnum("chronic_care_event_kind", ["started", "updated", "paused", "resumed", "completed"]);

/** Append-only chronic-care state; due dates are clinician-entered, not invented guideline advice. */
export const chronicCareEvents = pgTable(
  "chronic_care_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    carePlanId: uuid("care_plan_id").notNull(),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => chronicCareEvents.id),
    eventKind: chronicCareEventKind("event_kind").notNull(),
    program: chronicCareProgram("program").notNull(),
    customLabel: text("custom_label"),
    status: chronicCareStatus("status").notNull(),
    nextReviewDate: date("next_review_date", { mode: "string" }),
    goals: text("goals"),
    plan: text("plan"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    providerId: uuid("provider_id").notNull().references(() => memberships.id),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("chronic_care_events_custom_label_ck", sql`(${t.program} <> 'other' and ${t.customLabel} is null) or (${t.program} = 'other' and length(trim(${t.customLabel})) between 1 and 200)`),
    check("chronic_care_events_text_ck", sql`(${t.goals} is null or length(${t.goals}) <= 4000) and (${t.plan} is null or length(${t.plan}) <= 4000)`),
    index("chronic_care_events_patient_time_idx").on(t.organizationId, t.patientId, t.recordedAt),
    index("chronic_care_events_plan_idx").on(t.organizationId, t.carePlanId, t.recordedAt),
    uniqueIndex("chronic_care_events_one_successor_uq").on(t.supersedesId).where(sql`${t.supersedesId} is not null`),
  ],
);

