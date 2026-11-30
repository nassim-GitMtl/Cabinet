import { boolean, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt, id, organizationId, type LocalizedText } from "./_shared";
import { patients } from "./patients";
import { organizations, users } from "./platform";
import { appointments } from "./scheduling";

/**
 * Medical history questionnaires (§8).
 * - Questionnaire definitions are versioned; a published version never changes.
 * - Every submission is a new, append-only response (history preserved).
 * - "Unanswered" is distinct from "no"; "unknown" and "declined" are explicit.
 * - Clinician reviews (including "reviewed, no changes") are append-only events.
 * - Nothing here infers a diagnosis or contraindication; alerts are created by
 *   a clinician from an answer.
 */

export type QuestionKind = "yes_no" | "text";
export type Question = {
  id: string;
  kind: QuestionKind;
  label: LocalizedText;
  /** Follow-up prompt shown when the answer is "yes" (yes_no) — e.g. "Lesquels ?". */
  detailPrompt?: LocalizedText;
  /** Restricted information (e.g. infectious disease) — shown only to clinical roles. */
  sensitive?: boolean;
  /** Short label used when a clinician promotes the answer to an alert, e.g. "Allergie". */
  alertLabel?: LocalizedText;
  /** Suggested alert kind if a clinician promotes a "yes" answer to an alert. */
  alertKind?: "medical" | "allergy" | "medication";
};

export type AnswerValue = "yes" | "no" | "unknown" | "declined";
export type Answer = { value?: AnswerValue; text?: string; details?: string };
export type Answers = Record<string, Answer>;

export const questionnaireTemplateCategory = pgEnum("questionnaire_template_category", ["medical_history", "intake", "clinical", "consent"]);

export const questionnaireVersions = pgTable(
  "questionnaire_versions",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    /** Stable key of the questionnaire family, e.g. "medical_history". */
    key: text("key").notNull(),
    versionNo: integer("version_no").notNull(),
    title: jsonb("title").$type<LocalizedText>().notNull(),
    description: jsonb("description").$type<LocalizedText>().notNull().default({ fr: "" }),
    questions: jsonb("questions").$type<Question[]>().notNull(),
    category: questionnaireTemplateCategory("category").notNull().default("medical_history"),
    /** Exact consent wording frozen with this version. Required for consent templates. */
    consentText: jsonb("consent_text").$type<LocalizedText>(),
    isCurrent: boolean("is_current").notNull().default(true),
    /** Clinician who approved the wording (null for the starter version until a clinician approves it). */
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("questionnaire_versions_key_no_uq").on(t.organizationId, t.key, t.versionNo)],
);

export const questionnaireAssignmentStatus = pgEnum("questionnaire_assignment_status", ["assigned", "completed", "cancelled"]);

/** A published form version assigned to one patient. Completion is single-use and forward-only. */
export const questionnaireAssignments = pgTable(
  "questionnaire_assignments",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    questionnaireVersionId: uuid("questionnaire_version_id").notNull().references(() => questionnaireVersions.id),
    status: questionnaireAssignmentStatus("status").notNull().default("assigned"),
    dueDate: date("due_date"),
    note: text("note"),
    /** Prior immutable response this assignment is intended to correct. Guarded in SQL for tenant/patient/template. */
    correctsResponseId: uuid("corrects_response_id"),
    assignedByUserId: uuid("assigned_by_user_id").notNull().references(() => users.id),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledByUserId: uuid("cancelled_by_user_id").references(() => users.id),
    cancellationReason: text("cancellation_reason"),
    createdAt: createdAt(),
  },
  (t) => [index("questionnaire_assignments_patient_idx").on(t.organizationId, t.patientId, t.status, t.createdAt)],
);

export const responseSource = pgEnum("questionnaire_response_source", ["staff_entered", "patient_portal", "patient_tablet"]);

export const questionnaireResponses = pgTable(
  "questionnaire_responses",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    questionnaireVersionId: uuid("questionnaire_version_id")
      .notNull()
      .references(() => questionnaireVersions.id),
    assignmentId: uuid("assignment_id").references(() => questionnaireAssignments.id),
    correctsResponseId: uuid("corrects_response_id").references((): AnyPgColumn => questionnaireResponses.id),
    answers: jsonb("answers").$type<Answers>().notNull(),
    source: responseSource("source").notNull(),
    /** Staff member who entered it (null when the patient submitted it). */
    recordedByUserId: uuid("recorded_by_user_id").references(() => users.id),
    /** The patient (or representative) confirmed the answers. */
    patientAcknowledged: boolean("patient_acknowledged").notNull().default(false),
    language: text("language"),
    /** SHA-256 over the immutable version, answers, assignment and correction link. */
    contentHash: text("content_hash"),
    appointmentId: uuid("appointment_id").references(() => appointments.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("questionnaire_responses_patient_idx").on(t.organizationId, t.patientId, t.recordedAt),
    uniqueIndex("questionnaire_responses_assignment_uq").on(t.assignmentId),
    uniqueIndex("questionnaire_responses_corrects_uq").on(t.correctsResponseId),
  ],
);

export const questionnaireSignatureRole = pgEnum("questionnaire_signature_role", ["patient", "staff", "witness"]);

/** Typed-name electronic signatures. The signed statement and evidence hash are frozen with every signature. */
export const questionnaireSignatures = pgTable(
  "questionnaire_signatures",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    responseId: uuid("response_id").notNull().references(() => questionnaireResponses.id),
    role: questionnaireSignatureRole("role").notNull(),
    signerName: text("signer_name").notNull(),
    signerUserId: uuid("signer_user_id").references(() => users.id),
    statement: jsonb("statement").$type<LocalizedText>().notNull(),
    language: text("language").notNull(),
    evidenceHash: text("evidence_hash").notNull(),
    signedAt: timestamp("signed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("questionnaire_signatures_response_role_uq").on(t.responseId, t.role)],
);

export const questionnaireResponseEventKind = pgEnum("questionnaire_response_event_kind", ["withdrawn", "corrected"]);

/** Append-only withdrawal/correction evidence; the signed response itself is never rewritten. */
export const questionnaireResponseEvents = pgTable(
  "questionnaire_response_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    responseId: uuid("response_id").notNull().references(() => questionnaireResponses.id),
    kind: questionnaireResponseEventKind("kind").notNull(),
    reason: text("reason").notNull(),
    linkedResponseId: uuid("linked_response_id").references(() => questionnaireResponses.id),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("questionnaire_response_events_response_idx").on(t.organizationId, t.responseId, t.occurredAt),
    uniqueIndex("questionnaire_response_events_kind_uq").on(t.responseId, t.kind),
  ],
);

/** Short-lived, single-use handoff for a patient completing the form on a clinic tablet. */
export const questionnaireTabletSessions = pgTable(
  "questionnaire_tablet_sessions",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    questionnaireVersionId: uuid("questionnaire_version_id").notNull().references(() => questionnaireVersions.id),
    assignmentId: uuid("assignment_id").references(() => questionnaireAssignments.id),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("questionnaire_tablet_sessions_token_uq").on(t.tokenHash),
    index("questionnaire_tablet_sessions_patient_idx").on(t.organizationId, t.patientId, t.createdAt),
  ],
);

export const historyReviewOutcome = pgEnum("health_history_review_outcome", ["reviewed", "no_changes"]);

export const healthHistoryReviews = pgTable(
  "health_history_reviews",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    responseId: uuid("response_id")
      .notNull()
      .references(() => questionnaireResponses.id),
    outcome: historyReviewOutcome("outcome").notNull(),
    note: text("note"),
    appointmentId: uuid("appointment_id").references(() => appointments.id),
    reviewedByUserId: uuid("reviewed_by_user_id")
      .notNull()
      .references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("health_reviews_patient_idx").on(t.organizationId, t.patientId, t.reviewedAt)],
);
