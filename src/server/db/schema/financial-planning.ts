import { sql } from "drizzle-orm";
import { bigint, check, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt, id, organizationId } from "./_shared";
import { paymentMethod } from "./finance";
import { legalEntities, organizations, users } from "./platform";

/**
 * Management planning is deliberately separate from the accounting subledger.
 * Budgets and ownership structures are immutable snapshots. A profit distribution
 * uses an amount explicitly approved outside the app; it never treats a dashboard
 * margin as legally distributable profit.
 */

export const financeBudgetVersions = pgTable(
  "finance_budget_versions",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    periodMonth: date("period_month", { mode: "string" }).notNull(),
    revision: integer("revision").notNull(),
    currency: text("currency").notNull(),
    revenueTargetMinor: bigint("revenue_target_minor", { mode: "number" }).notNull(),
    note: text("note"),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("finance_budget_versions_period_revision_uq").on(t.organizationId, t.periodMonth, t.revision),
    index("finance_budget_versions_period_idx").on(t.organizationId, t.periodMonth, t.createdAt),
    check("finance_budget_versions_month_start", sql`extract(day from ${t.periodMonth}) = 1`),
    check("finance_budget_versions_revenue_nonnegative", sql`${t.revenueTargetMinor} >= 0`),
    check("finance_budget_versions_revision_positive", sql`${t.revision} > 0`),
  ],
);

export const financeBudgetLines = pgTable(
  "finance_budget_lines",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    budgetVersionId: uuid("budget_version_id").notNull().references(() => financeBudgetVersions.id),
    category: text("category").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("finance_budget_lines_category_uq").on(t.budgetVersionId, t.category),
    check("finance_budget_lines_amount_nonnegative", sql`${t.amountMinor} >= 0`),
  ],
);

export const profitStructureVersions = pgTable(
  "profit_structure_versions",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    revision: integer("revision").notNull(),
    effectiveOn: date("effective_on", { mode: "string" }).notNull(),
    note: text("note"),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("profit_structure_versions_revision_uq").on(t.organizationId, t.revision),
    check("profit_structure_versions_revision_positive", sql`${t.revision} > 0`),
  ],
);

export const profitHolders = pgTable(
  "profit_holders",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    structureVersionId: uuid("structure_version_id").notNull().references(() => profitStructureVersions.id),
    displayName: text("display_name").notNull(),
    shareBp: integer("share_bp").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("profit_holders_name_uq").on(t.structureVersionId, sql`lower(${t.displayName})`),
    index("profit_holders_structure_idx").on(t.structureVersionId, t.createdAt),
    check("profit_holders_name_present", sql`length(trim(${t.displayName})) > 0`),
    check("profit_holders_share_valid", sql`${t.shareBp} between 1 and 10000`),
  ],
);

export const profitDistributions = pgTable(
  "profit_distributions",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    legalEntityId: uuid("legal_entity_id").notNull().references(() => legalEntities.id),
    structureVersionId: uuid("structure_version_id").notNull().references(() => profitStructureVersions.id),
    periodFrom: date("period_from", { mode: "string" }).notNull(),
    periodTo: date("period_to", { mode: "string" }).notNull(),
    approvedOn: date("approved_on", { mode: "string" }).notNull(),
    distributableMinor: bigint("distributable_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    approvalReference: text("approval_reference").notNull(),
    note: text("note"),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("profit_distributions_period_idx").on(t.organizationId, t.approvedOn),
    check("profit_distributions_period_valid", sql`${t.periodFrom} <= ${t.periodTo}`),
    check("profit_distributions_amount_positive", sql`${t.distributableMinor} > 0`),
    check("profit_distributions_reference_present", sql`length(trim(${t.approvalReference})) > 0`),
  ],
);

export const profitDistributionAllocations = pgTable(
  "profit_distribution_allocations",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    distributionId: uuid("distribution_id").notNull().references(() => profitDistributions.id),
    holderNameSnapshot: text("holder_name_snapshot").notNull(),
    shareBp: integer("share_bp").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("profit_distribution_allocations_distribution_idx").on(t.distributionId, t.createdAt),
    check("profit_distribution_allocations_share_valid", sql`${t.shareBp} between 1 and 10000`),
    check("profit_distribution_allocations_amount_nonnegative", sql`${t.amountMinor} >= 0`),
  ],
);

export const profitDistributionPayments = pgTable(
  "profit_distribution_payments",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    allocationId: uuid("allocation_id").notNull().references(() => profitDistributionAllocations.id),
    paidOn: date("paid_on", { mode: "string" }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    method: paymentMethod("method").notNull(),
    reference: text("reference"),
    note: text("note"),
    reversesPaymentId: uuid("reverses_payment_id").references((): AnyPgColumn => profitDistributionPayments.id),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("profit_distribution_payments_allocation_idx").on(t.allocationId, t.paidOn),
    uniqueIndex("profit_distribution_payments_reversal_uq").on(t.reversesPaymentId).where(sql`reverses_payment_id is not null`),
    check(
      "profit_distribution_payments_amount_valid",
      sql`(${t.reversesPaymentId} is null and ${t.amountMinor} > 0) or (${t.reversesPaymentId} is not null and ${t.amountMinor} < 0 and length(trim(coalesce(${t.note}, ''))) > 0)`,
    ),
  ],
);
