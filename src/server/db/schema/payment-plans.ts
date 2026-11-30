import { sql } from "drizzle-orm";
import { bigint, check, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt, id, organizationId, type LocalizedText } from "./_shared";
import { payments } from "./finance";
import { patients } from "./patients";
import { organizations, users } from "./platform";
import { treatmentPlans, treatmentPlanVersions } from "./treatment";

/** Immutable installment schedule for one exact, accepted estimate version. */
export const paymentSchedules = pgTable(
  "payment_schedules",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    planId: uuid("plan_id").notNull().references(() => treatmentPlans.id),
    versionId: uuid("version_id").notNull().references(() => treatmentPlanVersions.id),
    supersedesScheduleId: uuid("supersedes_schedule_id"),
    currency: text("currency").notNull(),
    totalMinor: bigint("total_minor", { mode: "number" }).notNull(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("payment_schedules_total_positive", sql`${t.totalMinor} > 0`),
    uniqueIndex("payment_schedules_supersedes_uq").on(t.supersedesScheduleId),
    index("payment_schedules_plan_idx").on(t.organizationId, t.planId, t.createdAt),
    index("payment_schedules_patient_idx").on(t.organizationId, t.patientId, t.createdAt),
  ],
);

export const paymentScheduleInstallments = pgTable(
  "payment_schedule_installments",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    scheduleId: uuid("schedule_id").notNull().references(() => paymentSchedules.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    installmentNumber: integer("installment_number").notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("payment_schedule_installments_number_positive", sql`${t.installmentNumber} > 0`),
    check("payment_schedule_installments_amount_positive", sql`${t.amountMinor} > 0`),
    uniqueIndex("payment_schedule_installments_order_uq").on(t.scheduleId, t.installmentNumber),
    index("payment_schedule_installments_due_idx").on(t.organizationId, t.dueDate),
  ],
);

/** Classifies a real receipt against an installment; cash remains in the payment ledger. */
export const paymentInstallmentReceipts = pgTable(
  "payment_installment_receipts",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    scheduleId: uuid("schedule_id").notNull().references(() => paymentSchedules.id),
    installmentId: uuid("installment_id").notNull().references(() => paymentScheduleInstallments.id),
    paymentId: uuid("payment_id").notNull().references(() => payments.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("payment_installment_receipts_payment_uq").on(t.paymentId),
    index("payment_installment_receipts_installment_idx").on(t.organizationId, t.installmentId),
  ],
);

/**
 * Append-only administrative events for a patient's promise to pay one
 * installment. A new promise or a withdrawal supersedes the current event;
 * receipts remain the only proof that money was actually received.
 */
export const paymentInstallmentCommitments = pgTable(
  "payment_installment_commitments",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    scheduleId: uuid("schedule_id").notNull().references(() => paymentSchedules.id),
    installmentId: uuid("installment_id").notNull().references(() => paymentScheduleInstallments.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    kind: text("kind").$type<"promised" | "withdrawn">().notNull(),
    promisedOn: date("promised_on", { mode: "string" }),
    amountMinor: bigint("amount_minor", { mode: "number" }),
    /** Administrative only; never clinical content. Required for withdrawal. */
    note: text("note"),
    supersedesCommitmentId: uuid("supersedes_commitment_id").references((): AnyPgColumn => paymentInstallmentCommitments.id),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("payment_installment_commitments_kind_check", sql`${t.kind} in ('promised', 'withdrawn')`),
    check("payment_installment_commitments_note_length", sql`${t.note} is null or char_length(${t.note}) <= 300`),
    check(
      "payment_installment_commitments_shape_check",
      sql`(${t.kind} = 'promised' and ${t.promisedOn} is not null and ${t.amountMinor} > 0)
       or (${t.kind} = 'withdrawn' and ${t.promisedOn} is null and ${t.amountMinor} is null and nullif(btrim(${t.note}), '') is not null)`,
    ),
    uniqueIndex("payment_installment_commitments_supersedes_uq").on(t.supersedesCommitmentId),
    index("payment_installment_commitments_installment_idx").on(t.organizationId, t.installmentId, t.createdAt),
  ],
);

export type PaymentScheduleAgreementSnapshot = {
  clinicName: string;
  patientName: string;
  recordedByName: string;
  planTitle: string;
  versionNumber: number;
  currency: string;
  totalMinor: number;
  installments: Array<{ number: number; dueDate: string; amountMinor: number }>;
};

/** Immutable patient signature over one exact schedule and its accepted estimate version. */
export const paymentScheduleAgreements = pgTable(
  "payment_schedule_agreements",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    scheduleId: uuid("schedule_id").notNull().references(() => paymentSchedules.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    planId: uuid("plan_id").notNull().references(() => treatmentPlans.id),
    versionId: uuid("version_id").notNull().references(() => treatmentPlanVersions.id),
    snapshot: jsonb("snapshot").$type<PaymentScheduleAgreementSnapshot>().notNull(),
    termsSnapshot: jsonb("terms_snapshot").$type<LocalizedText>().notNull(),
    language: text("language").notNull(),
    signerName: text("signer_name").notNull(),
    signerRelationship: text("signer_relationship"),
    witnessName: text("witness_name"),
    evidenceHash: text("evidence_hash").notNull(),
    recordedByUserId: uuid("recorded_by_user_id").notNull().references(() => users.id),
    signedAt: timestamp("signed_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("payment_schedule_agreements_schedule_uq").on(t.scheduleId),
    index("payment_schedule_agreements_patient_idx").on(t.organizationId, t.patientId, t.signedAt),
    check("payment_schedule_agreements_language_check", sql`${t.language} in ('fr', 'ar', 'bilingual')`),
    check("payment_schedule_agreements_hash_check", sql`${t.evidenceHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
