import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createExpense } from "@/features/cash/server";
import {
  createProfitDistribution,
  getBudgetDashboard,
  getDistributionDashboard,
  recordDistributionPayment,
  reverseDistributionPayment,
  saveMonthlyBudget,
  saveProfitStructure,
} from "@/features/finance-planning/server";
import { todayInZone } from "@/lib/dates";
import { ForbiddenError } from "@/server/auth/context";
import { profitHolders } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const emptyExpenses = {
  rent: 0, salaries: 0, lab: 0, supplies: 0, equipment: 0,
  maintenance: 0, utilities: 0, taxes: 0, bank_fees: 0, other: 0,
};

describe("clinic budgets and partner distributions", () => {
  it("versions a monthly budget and compares it with real expense-ledger values", async () => {
    const owner = await makeClinic("Cabinet Budget");
    const accountant = contextFor(owner, "accountant");
    const today = todayInZone(owner.organization.timezone);
    const month = `${today.slice(0, 7)}-01`;
    await saveMonthlyBudget(accountant, {
      month, revenueTargetMinor: 10_000_000,
      expenses: { ...emptyExpenses, rent: 2_000_000, supplies: 500_000 }, note: "Prévision initiale",
    });
    await createExpense(accountant, {
      category: "rent", supplierName: "Bailleur", reference: null, description: "Loyer",
      expenseDate: today, amountMinor: 1_900_000, paid: false, paidOn: null, paymentMethod: null,
    });
    let dashboard = await getBudgetDashboard(accountant, month);
    expect(dashboard.version).toMatchObject({ revision: 1, revenueTargetMinor: 10_000_000 });
    expect(dashboard.actualByCategory.rent).toBe(1_900_000);
    expect(dashboard.budgetExpenseMinor).toBe(2_500_000);

    await saveMonthlyBudget(accountant, {
      month, revenueTargetMinor: 12_000_000,
      expenses: { ...emptyExpenses, rent: 2_100_000 }, note: "Révision",
    });
    dashboard = await getBudgetDashboard(accountant, month);
    expect(dashboard.version).toMatchObject({ revision: 2, revenueTargetMinor: 12_000_000 });
    await expect(getBudgetDashboard(contextFor(owner, "dentist"), month)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("freezes 100% partner shares, allocates an approved amount, and records reversible partial payments", async () => {
    const ctx = await makeClinic("Cabinet Associés");
    const today = todayInZone(ctx.organization.timezone);
    await saveProfitStructure(ctx, {
      effectiveOn: today,
      holders: [{ name: "Associé A", shareBp: 6667 }, { name: "Associé B", shareBp: 3333 }],
      note: "Décision constitutive",
    });
    const distributionId = await createProfitDistribution(ctx, {
      periodFrom: `${today.slice(0, 4)}-01-01`, periodTo: today, approvedOn: today,
      amountMinor: 1_000_001, approvalReference: "PV-2026-01", note: null,
    });
    let dashboard = await getDistributionDashboard(ctx);
    const distribution = dashboard.distributions.find((row) => row.id === distributionId)!;
    expect(distribution.allocations.map((row) => row.amountMinor)).toEqual([666_701, 333_300]);
    expect(distribution.allocations.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(1_000_001);

    const allocation = distribution.allocations[0]!;
    const paymentId = await recordDistributionPayment(ctx, {
      allocationId: allocation.id, paidOn: today, amountMinor: 200_000, method: "bank_transfer", reference: "VIR-1",
    });
    await expect(recordDistributionPayment(ctx, {
      allocationId: allocation.id, paidOn: today, amountMinor: allocation.amountMinor, method: "bank_transfer", reference: null,
    })).rejects.toThrow();
    await reverseDistributionPayment(ctx, paymentId, "Virement rejeté");
    dashboard = await getDistributionDashboard(ctx);
    const refreshed = dashboard.distributions.find((row) => row.id === distributionId)!.allocations.find((row) => row.id === allocation.id)!;
    expect(refreshed.paidMinor).toBe(0);
    expect(refreshed.payments).toHaveLength(2);
    await expect(recordDistributionPayment(ctx, {
      allocationId: allocation.id, paidOn: today, amountMinor: 1, method: "cash", reference: null,
    })).rejects.toMatchObject({ code: "traceableMethodRequired" });
    await expect(createProfitDistribution(contextFor(ctx, "accountant"), {
      periodFrom: today, periodTo: today, approvedOn: today, amountMinor: 1, approvalReference: "x", note: null,
    })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects invalid totals, immutable edits, and cross-tenant holder links", async () => {
    const first = await makeClinic("Cabinet Parts A");
    const second = await makeClinic("Cabinet Parts B");
    const today = todayInZone(first.organization.timezone);
    await expect(saveProfitStructure(first, { effectiveOn: today, holders: [{ name: "A", shareBp: 9999 }], note: null }))
      .rejects.toMatchObject({ code: "sharesMustTotal100" });
    const structure = await saveProfitStructure(second, { effectiveOn: today, holders: [{ name: "B", shareBp: 10_000 }], note: null });
    const secondDashboard = await getDistributionDashboard(second);
    const holder = secondDashboard.structure!.holders[0]!;
    const firstDb = { organizationId: first.organizationId, userId: first.userId, actorType: "staff" as const };
    await expectDbError(withDbContext(firstDb, (tx) => tx.insert(profitHolders).values({
      organizationId: first.organizationId, structureVersionId: structure.id, displayName: "Intrus", shareBp: 10_000,
    })), /cross-tenant/);
    const secondDb = { organizationId: second.organizationId, userId: second.userId, actorType: "staff" as const };
    await expectDbError(withDbContext(secondDb, (tx) => tx.update(profitHolders).set({ shareBp: 5000 }).where(eq(profitHolders.id, holder.id))), /immutable|permission denied/);
  });
});
