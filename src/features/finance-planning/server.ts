import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { invoiceCreditedSql } from "@/features/billing/sql";
import { EXPENSE_CATEGORIES, type ExpenseCategory, type PayMethod } from "@/features/cash/server";
import { parseDateOnly, todayInZone } from "@/lib/dates";
import { audit } from "@/server/audit";
import { can, ForbiddenError, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import {
  creditNotes,
  expenses,
  financeBudgetLines,
  financeBudgetVersions,
  honorariumEntries,
  invoices,
  legalEntities,
  payments,
  profitDistributionAllocations,
  profitDistributionPayments,
  profitDistributions,
  profitHolders,
  profitStructureVersions,
  refunds,
} from "@/server/db/schema";

export class FinancePlanningError extends Error {
  constructor(public readonly code: string) { super(code); }
}

const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });

function monthRange(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month)) throw new FinancePlanningError("invalidMonth");
  const [year, m] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year!, m!, 0)).toISOString().slice(0, 10);
  return { from: month, to: end };
}

const safeAmount = (value: number, allowZero = true) =>
  Number.isSafeInteger(value) && (allowZero ? value >= 0 : value > 0);

export type BudgetInput = {
  month: string;
  revenueTargetMinor: number;
  expenses: Record<ExpenseCategory, number>;
  note: string | null;
};

/** Saves a complete immutable monthly budget revision. */
export async function saveMonthlyBudget(ctx: ClinicContext, input: BudgetInput) {
  requirePermission(ctx, "finance.budget.manage");
  monthRange(input.month);
  if (!safeAmount(input.revenueTargetMinor) || EXPENSE_CATEGORIES.some((c) => !safeAmount(input.expenses[c]))) {
    throw new FinancePlanningError("invalidAmount");
  }
  if ((input.note?.length ?? 0) > 500) throw new FinancePlanningError("noteTooLong");
  return tenantTx(ctx, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`budget:${ctx.organizationId}:${input.month}`}, 0))`);
    const [last] = await tx
      .select({ revision: financeBudgetVersions.revision })
      .from(financeBudgetVersions)
      .where(eq(financeBudgetVersions.periodMonth, input.month))
      .orderBy(desc(financeBudgetVersions.revision)).limit(1);
    const [version] = await tx.insert(financeBudgetVersions).values({
      organizationId: ctx.organizationId,
      periodMonth: input.month,
      revision: (last?.revision ?? 0) + 1,
      currency: ctx.organization.defaultCurrency,
      revenueTargetMinor: input.revenueTargetMinor,
      note: input.note?.trim() || null,
      createdByUserId: ctx.userId,
    }).returning({ id: financeBudgetVersions.id, revision: financeBudgetVersions.revision });
    await tx.insert(financeBudgetLines).values(EXPENSE_CATEGORIES.map((category) => ({
      organizationId: ctx.organizationId,
      budgetVersionId: version!.id,
      category,
      amountMinor: input.expenses[category],
    })));
    await audit(tx, { ...staff(ctx), action: "finance.budget.saved", entityType: "finance_budget", entityId: version!.id, metadata: { month: input.month, revision: version!.revision } });
    return version!;
  });
}

/** Real ledger values compared with the latest budget revision for one month. */
export async function getBudgetDashboard(ctx: ClinicContext, month: string) {
  requirePermission(ctx, "finance.budget.read");
  const period = monthRange(month);
  return tenantTx(ctx, async (tx) => {
    const [version] = await tx.select().from(financeBudgetVersions)
      .where(eq(financeBudgetVersions.periodMonth, month))
      .orderBy(desc(financeBudgetVersions.revision)).limit(1);
    const budgetLines = version
      ? await tx.select().from(financeBudgetLines).where(eq(financeBudgetLines.budgetVersionId, version.id)).orderBy(asc(financeBudgetLines.category))
      : [];
    const [issued, credited, received, refunded, expenseRows, fees] = await Promise.all([
      tx.select({ total: sql<number>`coalesce(sum(${invoices.totalMinor}), 0)::bigint` }).from(invoices)
        .where(and(eq(invoices.status, "issued"), gte(invoices.documentDate, period.from), lte(invoices.documentDate, period.to), eq(invoices.currency, ctx.organization.defaultCurrency))),
      tx.select({ total: sql<number>`coalesce(sum(${creditNotes.amountMinor}), 0)::bigint` }).from(creditNotes)
        .where(and(gte(creditNotes.documentDate, period.from), lte(creditNotes.documentDate, period.to), eq(creditNotes.currency, ctx.organization.defaultCurrency))),
      tx.select({ total: sql<number>`coalesce(sum(${payments.amountMinor}), 0)::bigint` }).from(payments)
        .where(and(eq(payments.status, "posted"), gte(payments.receivedOn, period.from), lte(payments.receivedOn, period.to), eq(payments.currency, ctx.organization.defaultCurrency))),
      tx.select({ total: sql<number>`coalesce(sum(${refunds.amountMinor}), 0)::bigint` }).from(refunds).innerJoin(payments, eq(payments.id, refunds.paymentId))
        .where(and(gte(refunds.refundedOn, period.from), lte(refunds.refundedOn, period.to), eq(payments.currency, ctx.organization.defaultCurrency))),
      tx.select({ category: expenses.category, total: sql<number>`coalesce(sum(${expenses.amountMinor}), 0)::bigint` }).from(expenses)
        .where(and(ne(expenses.status, "void"), gte(expenses.expenseDate, period.from), lte(expenses.expenseDate, period.to), eq(expenses.currency, ctx.organization.defaultCurrency)))
        .groupBy(expenses.category),
      tx.select({ total: sql<number>`coalesce(sum(case when ${invoices.totalMinor} > 0
          then round(${honorariumEntries.physicianShareMinor}::numeric * greatest(${invoices.totalMinor} - ${invoiceCreditedSql}, 0) / ${invoices.totalMinor})
          else ${honorariumEntries.physicianShareMinor} end), 0)::bigint` })
        .from(honorariumEntries).innerJoin(invoices, eq(invoices.id, honorariumEntries.invoiceId))
        .where(and(eq(invoices.status, "issued"), gte(honorariumEntries.effectiveDate, period.from), lte(honorariumEntries.effectiveDate, period.to), eq(honorariumEntries.currency, ctx.organization.defaultCurrency))),
    ]);
    const actualByCategory = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, 0])) as Record<ExpenseCategory, number>;
    for (const row of expenseRows) if ((EXPENSE_CATEGORIES as readonly string[]).includes(row.category)) actualByCategory[row.category as ExpenseCategory] = Number(row.total);
    const budgetByCategory = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, 0])) as Record<ExpenseCategory, number>;
    for (const row of budgetLines) if ((EXPENSE_CATEGORIES as readonly string[]).includes(row.category)) budgetByCategory[row.category as ExpenseCategory] = row.amountMinor;
    const netRevenueMinor = Number(issued[0]?.total ?? 0) - Number(credited[0]?.total ?? 0);
    const expenseMinor = Object.values(actualByCategory).reduce((sum, value) => sum + value, 0);
    const honorariaMinor = Number(fees[0]?.total ?? 0);
    return {
      period,
      version,
      budgetByCategory,
      actualByCategory,
      budgetExpenseMinor: Object.values(budgetByCategory).reduce((sum, value) => sum + value, 0),
      netRevenueMinor,
      netCollectionsMinor: Number(received[0]?.total ?? 0) - Number(refunded[0]?.total ?? 0),
      expenseMinor,
      honorariaMinor,
      managementResultMinor: netRevenueMinor - expenseMinor - honorariaMinor,
    };
  });
}

export type HolderInput = { name: string; shareBp: number };

/** Replaces the current capital structure by adding a complete immutable version. */
export async function saveProfitStructure(ctx: ClinicContext, input: { effectiveOn: string; holders: HolderInput[]; note: string | null }) {
  requirePermission(ctx, "finance.distribution.manage");
  if (!parseDateOnly(input.effectiveOn)) throw new FinancePlanningError("invalidDate");
  const holders = input.holders.map((h) => ({ name: h.name.trim(), shareBp: h.shareBp })).filter((h) => h.name);
  if (!holders.length || holders.length > 20 || holders.some((h) => h.name.length > 120 || !Number.isInteger(h.shareBp) || h.shareBp <= 0)) throw new FinancePlanningError("invalidHolders");
  if (new Set(holders.map((h) => h.name.toLocaleLowerCase())).size !== holders.length) throw new FinancePlanningError("duplicateHolder");
  if (holders.reduce((sum, h) => sum + h.shareBp, 0) !== 10_000) throw new FinancePlanningError("sharesMustTotal100");
  return tenantTx(ctx, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`holders:${ctx.organizationId}`}, 0))`);
    const [last] = await tx.select({ revision: profitStructureVersions.revision }).from(profitStructureVersions).orderBy(desc(profitStructureVersions.revision)).limit(1);
    const [version] = await tx.insert(profitStructureVersions).values({
      organizationId: ctx.organizationId, revision: (last?.revision ?? 0) + 1, effectiveOn: input.effectiveOn,
      note: input.note?.trim() || null, createdByUserId: ctx.userId,
    }).returning({ id: profitStructureVersions.id, revision: profitStructureVersions.revision });
    await tx.insert(profitHolders).values(holders.map((holder) => ({
      organizationId: ctx.organizationId, structureVersionId: version!.id, displayName: holder.name, shareBp: holder.shareBp,
    })));
    await audit(tx, { ...staff(ctx), action: "finance.structure.saved", entityType: "profit_structure", entityId: version!.id, metadata: { revision: version!.revision, holderCount: holders.length } });
    return version!;
  });
}

export type DistributionInput = {
  periodFrom: string; periodTo: string; approvedOn: string; amountMinor: number; approvalReference: string; note: string | null;
};

/** Records an externally approved distributable amount and freezes each holder allocation. */
export async function createProfitDistribution(ctx: ClinicContext, input: DistributionInput) {
  requirePermission(ctx, "finance.distribution.manage");
  if (!parseDateOnly(input.periodFrom) || !parseDateOnly(input.periodTo) || !parseDateOnly(input.approvedOn) || input.periodFrom > input.periodTo) throw new FinancePlanningError("invalidPeriod");
  if (input.approvedOn > todayInZone(ctx.organization.timezone)) throw new FinancePlanningError("futureDate");
  if (!safeAmount(input.amountMinor, false)) throw new FinancePlanningError("invalidAmount");
  if (!input.approvalReference.trim()) throw new FinancePlanningError("approvalRequired");
  return tenantTx(ctx, async (tx) => {
    const [structure] = await tx.select().from(profitStructureVersions)
      .where(lte(profitStructureVersions.effectiveOn, input.approvedOn))
      .orderBy(desc(profitStructureVersions.effectiveOn), desc(profitStructureVersions.revision)).limit(1);
    if (!structure) throw new FinancePlanningError("structureRequired");
    const holders = await tx.select().from(profitHolders).where(eq(profitHolders.structureVersionId, structure.id)).orderBy(desc(profitHolders.shareBp), asc(profitHolders.createdAt));
    if (!holders.length || holders.reduce((sum, h) => sum + h.shareBp, 0) !== 10_000) throw new FinancePlanningError("invalidHolders");
    const [entity] = await tx.select().from(legalEntities).orderBy(desc(legalEntities.isDefault), asc(legalEntities.createdAt)).limit(1);
    if (!entity) throw new FinancePlanningError("legalEntityRequired");
    const [distribution] = await tx.insert(profitDistributions).values({
      organizationId: ctx.organizationId, legalEntityId: entity.id, structureVersionId: structure.id,
      periodFrom: input.periodFrom, periodTo: input.periodTo, approvedOn: input.approvedOn,
      distributableMinor: input.amountMinor, currency: entity.currency, approvalReference: input.approvalReference.trim(),
      note: input.note?.trim() || null, createdByUserId: ctx.userId,
    }).returning({ id: profitDistributions.id });
    const allocations = holders.map((holder) => ({ holder, amount: Number(BigInt(input.amountMinor) * BigInt(holder.shareBp) / BigInt(10_000)) }));
    const allocated = allocations.reduce((sum, row) => sum + row.amount, 0);
    allocations[0]!.amount += input.amountMinor - allocated;
    await tx.insert(profitDistributionAllocations).values(allocations.map(({ holder, amount }) => ({
      organizationId: ctx.organizationId, distributionId: distribution!.id, holderNameSnapshot: holder.displayName, shareBp: holder.shareBp, amountMinor: amount,
    })));
    await audit(tx, { ...staff(ctx), action: "finance.distribution.created", entityType: "profit_distribution", entityId: distribution!.id, metadata: { periodFrom: input.periodFrom, periodTo: input.periodTo, amountMinor: input.amountMinor, holderCount: holders.length } });
    return distribution!.id;
  });
}

export async function recordDistributionPayment(ctx: ClinicContext, input: { allocationId: string; paidOn: string; amountMinor: number; method: PayMethod; reference: string | null }) {
  requirePermission(ctx, "finance.distribution.pay");
  if (!parseDateOnly(input.paidOn) || input.paidOn > todayInZone(ctx.organization.timezone)) throw new FinancePlanningError("invalidDate");
  if (!safeAmount(input.amountMinor, false)) throw new FinancePlanningError("invalidAmount");
  if (!["bank_transfer", "cheque", "other"].includes(input.method)) throw new FinancePlanningError("traceableMethodRequired");
  return tenantTx(ctx, async (tx) => {
    const [allocation] = await tx.select({ id: profitDistributionAllocations.id, currency: profitDistributions.currency })
      .from(profitDistributionAllocations).innerJoin(profitDistributions, eq(profitDistributions.id, profitDistributionAllocations.distributionId))
      .where(eq(profitDistributionAllocations.id, input.allocationId)).limit(1);
    if (!allocation) throw new FinancePlanningError("notFound");
    const [payment] = await tx.insert(profitDistributionPayments).values({
      organizationId: ctx.organizationId, allocationId: allocation.id, paidOn: input.paidOn, amountMinor: input.amountMinor,
      currency: allocation.currency, method: input.method, reference: input.reference?.trim() || null, createdByUserId: ctx.userId,
    }).returning({ id: profitDistributionPayments.id });
    await audit(tx, { ...staff(ctx), action: "finance.distribution.paid", entityType: "profit_distribution_payment", entityId: payment!.id, metadata: { allocationId: allocation.id, amountMinor: input.amountMinor, method: input.method } });
    return payment!.id;
  });
}

export async function reverseDistributionPayment(ctx: ClinicContext, paymentId: string, reason: string) {
  requirePermission(ctx, "finance.distribution.pay");
  if (!reason.trim()) throw new FinancePlanningError("reasonRequired");
  return tenantTx(ctx, async (tx) => {
    const [payment] = await tx.select().from(profitDistributionPayments).where(eq(profitDistributionPayments.id, paymentId)).limit(1);
    if (!payment || payment.reversesPaymentId) throw new FinancePlanningError("notFound");
    const [reversal] = await tx.insert(profitDistributionPayments).values({
      organizationId: ctx.organizationId, allocationId: payment.allocationId, paidOn: todayInZone(ctx.organization.timezone),
      amountMinor: -payment.amountMinor, currency: payment.currency, method: payment.method, reference: payment.reference,
      note: reason.trim(), reversesPaymentId: payment.id, createdByUserId: ctx.userId,
    }).returning({ id: profitDistributionPayments.id });
    await audit(tx, { ...staff(ctx), action: "finance.distribution.payment_reversed", entityType: "profit_distribution_payment", entityId: reversal!.id, metadata: { paymentId } });
  });
}

export async function getDistributionDashboard(ctx: ClinicContext) {
  requirePermission(ctx, "finance.distribution.read");
  return tenantTx(ctx, async (tx) => {
    const [structure] = await tx.select().from(profitStructureVersions).orderBy(desc(profitStructureVersions.effectiveOn), desc(profitStructureVersions.revision)).limit(1);
    const holders = structure ? await tx.select().from(profitHolders).where(eq(profitHolders.structureVersionId, structure.id)).orderBy(desc(profitHolders.shareBp), asc(profitHolders.createdAt)) : [];
    const distributions = await tx.select().from(profitDistributions).orderBy(desc(profitDistributions.approvedOn), desc(profitDistributions.createdAt)).limit(24);
    const distributionIds = distributions.map((d) => d.id);
    const allocations = distributionIds.length ? await tx.select().from(profitDistributionAllocations).where(inArray(profitDistributionAllocations.distributionId, distributionIds)).orderBy(asc(profitDistributionAllocations.createdAt)) : [];
    const allocationIds = allocations.map((a) => a.id);
    const paymentRows = allocationIds.length ? await tx.select().from(profitDistributionPayments).where(inArray(profitDistributionPayments.allocationId, allocationIds)).orderBy(desc(profitDistributionPayments.paidOn), desc(profitDistributionPayments.createdAt)) : [];
    const reversed = new Set(paymentRows.map((p) => p.reversesPaymentId).filter(Boolean));
    return {
      structure: structure ? { ...structure, holders } : null,
      distributions: distributions.map((distribution) => ({
        ...distribution,
        allocations: allocations.filter((a) => a.distributionId === distribution.id).map((allocation) => {
          const paymentsForAllocation = paymentRows.filter((p) => p.allocationId === allocation.id);
          return {
            ...allocation,
            paidMinor: paymentsForAllocation.reduce((sum, p) => sum + p.amountMinor, 0),
            payments: paymentsForAllocation.map((p) => ({ ...p, reversed: reversed.has(p.id) })),
          };
        }),
      })),
    };
  });
}

export function canSeeFinancePlanning(ctx: ClinicContext) {
  return can(ctx, "finance.budget.read") || can(ctx, "finance.distribution.read");
}

export function requireAnyFinancePlanning(ctx: ClinicContext) {
  if (!canSeeFinancePlanning(ctx)) throw new ForbiddenError("finance.budget.read");
}
