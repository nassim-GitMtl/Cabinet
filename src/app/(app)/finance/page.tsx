import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LandmarkIcon, ScaleIcon, TrendingDownIcon, TrendingUpIcon, UsersRoundIcon, WalletCardsIcon } from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BudgetButton,
  DistributionButton,
  PayAllocationButton,
  ReverseDistributionPaymentButton,
  StructureButton,
} from "@/features/finance-planning/components/finance-forms";
import { canSeeFinancePlanning, getBudgetDashboard, getDistributionDashboard } from "@/features/finance-planning/server";
import { pageFormat } from "@/features/billing/page-format";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";
import { EXPENSE_CATEGORIES } from "@/features/cash/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("financePlanning"))("title") };
}

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ month?: string | string[] }> }) {
  const ctx = await requireClinicContext();
  const t = await getTranslations("financePlanning");
  const te = await getTranslations("expenses");
  if (!canSeeFinancePlanning(ctx)) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const params = await searchParams;
  const today = todayInZone(ctx.organization.timezone);
  const requestedMonth = typeof params.month === "string" ? params.month : "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? `${requestedMonth}-01` : `${today.slice(0, 7)}-01`;
  const [budget, distributions, fmt] = await Promise.all([
    can(ctx, "finance.budget.read") ? getBudgetDashboard(ctx, month) : null,
    can(ctx, "finance.distribution.read") ? getDistributionDashboard(ctx) : null,
    pageFormat(ctx),
  ]);
  const money = (amount: number) => fmt.money(amount, ctx.organization.defaultCurrency);
  const budgetManage = can(ctx, "finance.budget.manage");
  const distributionManage = can(ctx, "finance.distribution.manage");
  const distributionPay = can(ctx, "finance.distribution.pay");

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      {budget ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-card p-3">
            <form method="get" className="flex items-end gap-2">
              <label className="grid gap-1 text-xs text-muted-foreground">{t("budget.month")}<Input name="month" type="month" defaultValue={month.slice(0, 7)} /></label>
              <Button type="submit" variant="outline">{t("common.apply")}</Button>
            </form>
            {budgetManage ? <BudgetButton month={month} currency={ctx.organization.defaultCurrency} symbol={fmt.symbol} revenue={budget.version?.revenueTargetMinor ?? 0} expenses={budget.budgetByCategory} /> : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Metric icon={TrendingUpIcon} label={t("metrics.netBilled")} value={money(budget.netRevenueMinor)} hint={t("metrics.netBilledBasis")} />
            <Metric icon={WalletCardsIcon} label={t("metrics.collections")} value={money(budget.netCollectionsMinor)} hint={t("metrics.collectionsBasis")} />
            <Metric icon={TrendingDownIcon} label={t("metrics.expenses")} value={money(budget.expenseMinor)} hint={t("metrics.expensesBasis")} />
            <Metric icon={UsersRoundIcon} label={t("metrics.honoraria")} value={money(budget.honorariaMinor)} hint={t("metrics.honorariaBasis")} />
            <Metric icon={ScaleIcon} label={t("metrics.managementResult")} value={money(budget.managementResultMinor)} hint={t("metrics.managementResultBasis")} tone={budget.managementResultMinor < 0 ? "danger" : "positive"} />
          </div>

          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <div>
                <h2 className="font-semibold">{t("budget.title")}</h2>
                <p className="text-xs text-muted-foreground">{budget.version ? t("budget.revision", { revision: budget.version.revision }) : t("budget.none")}</p>
              </div>
              {budget.version ? <Badge variant="outline">{formatDateOnly(budget.version.periodMonth)}</Badge> : null}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-start">{t("budget.category")}</th><th className="px-4 py-2 text-end">{t("budget.planned")}</th><th className="px-4 py-2 text-end">{t("budget.actual")}</th><th className="px-4 py-2 text-end">{t("budget.variance")}</th></tr></thead>
                <tbody className="divide-y">
                  <tr className="font-medium"><td className="px-4 py-3">{t("budget.revenue")}</td><td className="px-4 py-3 text-end tabular">{money(budget.version?.revenueTargetMinor ?? 0)}</td><td className="px-4 py-3 text-end tabular">{money(budget.netRevenueMinor)}</td><Variance value={budget.netRevenueMinor - (budget.version?.revenueTargetMinor ?? 0)} money={money} goodWhenPositive /></tr>
                  {EXPENSE_CATEGORIES.map((category) => (
                    <tr key={category}><td className="px-4 py-3">{te(`categories.${category}`)}</td><td className="px-4 py-3 text-end tabular">{money(budget.budgetByCategory[category])}</td><td className="px-4 py-3 text-end tabular">{money(budget.actualByCategory[category])}</td><Variance value={budget.actualByCategory[category] - budget.budgetByCategory[category]} money={money} /></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t bg-amber-50/60 px-4 py-3 text-xs text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">{t("legal.managementOnly")}</p>
          </div>
        </section>
      ) : null}

      {distributions ? (
        <section className="mt-8 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border bg-card p-4">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold"><LandmarkIcon className="size-5 text-primary" aria-hidden />{t("holders.title")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t("holders.description")}</p>
              {distributions.structure ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {distributions.structure.holders.map((holder) => <Badge key={holder.id} variant="secondary"><bdi>{holder.displayName}</bdi> · {(holder.shareBp / 100).toLocaleString()}%</Badge>)}
                </div>
              ) : <p className="mt-3 text-sm font-medium text-amber-700">{t("holders.none")}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {distributionManage ? <StructureButton today={today} holders={distributions.structure?.holders.map((holder) => ({ name: holder.displayName, shareBp: holder.shareBp })) ?? []} /> : null}
              {distributionManage ? <DistributionButton today={today} monthStart={month} symbol={fmt.symbol} disabled={!distributions.structure} /> : null}
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-lg font-semibold">{t("distributions.title")}</h2>
            {distributions.distributions.length === 0 ? <div className="rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">{t("distributions.empty")}</div> : distributions.distributions.map((distribution) => (
              <article key={distribution.id} className="overflow-hidden rounded-xl border bg-card">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b p-4">
                  <div><p className="font-semibold">{t("distributions.period", { from: formatDateOnly(distribution.periodFrom), to: formatDateOnly(distribution.periodTo) })}</p><p className="text-xs text-muted-foreground">{t("distributions.approved", { date: formatDateOnly(distribution.approvedOn), reference: distribution.approvalReference })}</p></div>
                  <p className="text-xl font-semibold tabular">{money(distribution.distributableMinor)}</p>
                </div>
                <ul className="divide-y">
                  {distribution.allocations.map((allocation) => {
                    const remaining = allocation.amountMinor - allocation.paidMinor;
                    return (
                      <li key={allocation.id} className="p-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="min-w-0 flex-1"><p className="font-medium"><bdi>{allocation.holderNameSnapshot}</bdi> · {(allocation.shareBp / 100).toLocaleString()}%</p><p className="text-xs text-muted-foreground">{t("payments.paidOf", { paid: money(allocation.paidMinor), total: money(allocation.amountMinor) })}</p></div>
                          <Badge variant={remaining === 0 ? "secondary" : "outline"}>{remaining === 0 ? t("payments.paid") : t("payments.remaining", { amount: money(remaining) })}</Badge>
                          {distributionPay && remaining > 0 ? <PayAllocationButton allocationId={allocation.id} remainingMinor={remaining} currency={distribution.currency} symbol={fmt.symbol} today={today} /> : null}
                        </div>
                        {allocation.payments.length ? <div className="mt-3 space-y-1 border-s ps-3 text-xs text-muted-foreground">{allocation.payments.map((payment) => (
                          <div key={payment.id} className={cn("flex flex-wrap items-center gap-2", payment.amountMinor < 0 && "text-destructive", payment.reversed && "line-through opacity-60")}><span>{formatDateOnly(payment.paidOn)}</span><span className="tabular">{money(payment.amountMinor)}</span><span>{t(`methods.${payment.method as "other"}`)}</span>{payment.reference ? <bdi>{payment.reference}</bdi> : null}{distributionPay && payment.amountMinor > 0 && !payment.reversed ? <ReverseDistributionPaymentButton paymentId={payment.id} /> : null}</div>
                        ))}</div> : null}
                      </li>
                    );
                  })}
                </ul>
              </article>
            ))}
          </div>
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">{t("legal.distributionWarning")}</p>
        </section>
      ) : null}
    </>
  );
}

function Metric({ icon: Icon, label, value, hint, tone }: { icon: typeof TrendingUpIcon; label: string; value: string; hint: string; tone?: "positive" | "danger" }) {
  return <div className="rounded-xl border bg-card p-4"><Icon className={cn("mb-3 size-5 text-primary", tone === "danger" && "text-destructive")} aria-hidden /><p className="text-sm text-muted-foreground">{label}</p><p className={cn("mt-1 text-xl font-semibold tabular", tone === "positive" && "text-emerald-700", tone === "danger" && "text-destructive")}>{value}</p><p className="mt-2 text-[11px] leading-4 text-muted-foreground">{hint}</p></div>;
}

function Variance({ value, money, goodWhenPositive = false }: { value: number; money: (value: number) => string; goodWhenPositive?: boolean }) {
  const good = goodWhenPositive ? value >= 0 : value <= 0;
  return <td className={cn("px-4 py-3 text-end font-medium tabular", good ? "text-emerald-700" : "text-destructive")}>{value > 0 ? "+" : ""}{money(value)}</td>;
}
