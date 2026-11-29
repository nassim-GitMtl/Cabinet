import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { PrintButton } from "@/components/print/print-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pageFormat } from "@/features/billing/page-format";
import { ApproveCashButton, CloseCashForm, MovementButton, OpenCashForm } from "@/features/cash/components/cash-forms";
import { getCashDay, listCashSessions } from "@/features/cash/server";
import { formatDateOnly, formatDateTime, parseDateOnly, todayInZone } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("cash"))("title") };
}

export default async function CashPage({ searchParams }: PageProps<"/cash">) {
  const ctx = await requireClinicContext();
  const t = await getTranslations();
  if (!can(ctx, "cash.manage")) return <ForbiddenState message={t("errors.forbiddenPage")} />;
  const sp = await searchParams;
  const today = todayInZone(ctx.organization.timezone);
  const date = parseDateOnly(typeof sp.date === "string" ? sp.date : "") ?? today;
  const [day, history, fmt] = await Promise.all([getCashDay(ctx, date), listCashSessions(ctx, 14), pageFormat(ctx)]);
  const m = (v: number) => fmt.money(v, ctx.organization.defaultCurrency);
  const s = day.session;
  const b = day.breakdown;
  const siteName = ctx.sites.length > 1 ? ctx.sites.find((x) => x.id === day.siteId)?.name ?? "" : "";
  const statusDot = (status: string) => cn(
    "size-2 shrink-0 rounded-full",
    status === "approved" ? "bg-success" : status === "open" ? "bg-warning" : "bg-muted-foreground",
  );
  const rows: [string, number, string?][] = s
    ? [
        [t("cash.openingFloat"), s.openingFloatMinor],
        [t("cash.cashReceipts", { count: b.cashReceiptCount }), b.cashReceiptsMinor, "+"],
        [t("cash.cashRefunds"), -b.cashRefundsMinor, "−"],
        [t("cash.cashExpenses"), -b.cashExpensesMinor, "−"],
        ...(b.cashHonorariaMinor ? [[t("cash.cashHonoraria"), -b.cashHonorariaMinor, "−"] as [string, number, string]] : []),
        [t("cash.transfersIn"), b.transfersInMinor, "+"],
        [t("cash.transfersOut"), -b.transfersOutMinor, "−"],
      ]
    : [];

  return (
    <>
      <PageHeader
        title={t("cash.title")}
        description={<><bdi dir="ltr">{formatDateOnly(date)}</bdi>{siteName ? <> · <bdi>{siteName}</bdi></> : null}</>}
        actions={
          <form method="get" className="no-print flex items-end gap-2">
            <Input type="date" name="date" defaultValue={date} max={today} aria-label={t("reports.day")} />
            <Button type="submit" variant="outline">{t("reports.show")}</Button>
            {s && s.status !== "open" ? <PrintButton variant="outline" /> : null}
          </form>
        }
      />
      {!s ? (
        <section className="border-y bg-card px-4 py-5 sm:rounded-xl sm:border sm:p-5">
          <p className="mb-3 text-sm text-muted-foreground">{t("cash.notOpened")}</p>
          <OpenCashForm date={date} symbol={fmt.symbol} />
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section className="overflow-hidden rounded-xl border bg-card">
            <div className="flex items-center justify-between gap-4 border-b px-4 py-3 sm:px-5">
              <h2 className="font-medium">{t("cash.expected")}</h2>
              <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <span className={statusDot(s.status)} aria-hidden />
                {t(`cash.status.${s.status}`)}
              </span>
            </div>
            <div className="px-4 py-5 sm:px-5">
              <p className="text-sm text-muted-foreground">{t("cash.expected")}</p>
              <p className="mt-2 text-3xl font-medium tabular-nums"><bdi dir="ltr">{m(s.status === "open" ? day.liveExpectedMinor! : s.expectedMinor!)}</bdi></p>
            </div>
            <dl className="border-t text-sm">
              {rows.map(([label, v]) => (
                <div key={label} className="flex justify-between gap-4 px-4 py-2 sm:px-5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="tabular-nums"><bdi dir="ltr">{m(v)}</bdi></dd>
                </div>
              ))}
            </dl>
            {s.status !== "open" ? (
              <dl className="mt-2 grid grid-cols-2 border-t text-sm">
                <div className="p-4 sm:p-5">
                  <dt>{t("cash.counted")}</dt>
                  <dd className="mt-2 text-xl font-medium tabular-nums"><bdi dir="ltr">{m(s.countedMinor!)}</bdi></dd>
                </div>
                <div className={cn("border-s p-4 sm:p-5", s.countedMinor !== s.expectedMinor && "text-destructive")}>
                  <dt>{t("cash.discrepancy")}</dt>
                  <dd className="mt-2 text-xl font-medium tabular-nums"><bdi dir="ltr">{m(s.countedMinor! - s.expectedMinor!)}</bdi></dd>
                </div>
                {s.discrepancyReason ? (
                  <div className="col-span-2 flex flex-wrap gap-x-2 border-t px-4 py-3 text-sm sm:px-5">
                    <dt className="text-muted-foreground">{t("cash.discrepancyReason")}</dt>
                    <dd><bdi>{s.discrepancyReason}</bdi></dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {b.nonCash.length ? (
              <div className="border-t px-4 py-4 text-sm sm:px-5">
                <p className="mb-2 text-muted-foreground">{t("cash.nonCash")}</p>
                {b.nonCash.map((n) => (
                  <p key={n.method} className="flex justify-between gap-4 py-1 tabular-nums">
                    <span>{t(`billing.methods.${n.method}`)}</span>
                    <bdi dir="ltr">{m(n.totalMinor)}</bdi>
                  </p>
                ))}
              </div>
            ) : null}
            {b.movements.length ? (
              <ul className="divide-y border-t px-4 text-sm sm:px-5">
                {b.movements.map((mv) => (
                  <li key={mv.id} className="flex justify-between gap-3 py-3">
                    <span>{t(`cash.${mv.direction}`)} · <bdi>{mv.reason}</bdi></span>
                    <span className="tabular-nums"><bdi dir="ltr">{mv.direction === "out" ? "−" : "+"}{m(mv.amountMinor)}</bdi></span>
                  </li>
                ))}
              </ul>
            ) : null}
            <ul className="space-y-1 border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">
              <li><bdi>{t("cash.openedBy", { name: day.names[s.openedByUserId] ?? "", date: formatDateTime(s.openedAt, ctx.organization.timezone, fmt.intl) })}</bdi></li>
              {s.closedByUserId && s.closedAt ? <li><bdi>{t("cash.closedBy", { name: day.names[s.closedByUserId] ?? "", date: formatDateTime(s.closedAt, ctx.organization.timezone, fmt.intl) })}</bdi></li> : null}
              {s.approvedByUserId && s.approvedAt ? <li><bdi>{t("cash.approvedBy", { name: day.names[s.approvedByUserId] ?? "", date: formatDateTime(s.approvedAt, ctx.organization.timezone, fmt.intl) })}</bdi></li> : null}
            </ul>
            {day.changedSinceClose ? (
              <Alert variant="destructive" className="m-4 sm:m-5">
                <AlertDescription>{t("cash.changedSinceClose")}</AlertDescription>
              </Alert>
            ) : null}
          </section>
          <aside className="no-print space-y-4">
            {s.status === "open" ? (
              <>
                <MovementButton sessionId={s.id} symbol={fmt.symbol} />
                {can(ctx, "cash.close") ? (
                  <section className="rounded-xl border bg-card p-4">
                    <h2 className="mb-3 font-medium">{t("cash.close")}</h2>
                    <CloseCashForm sessionId={s.id} symbol={fmt.symbol} />
                  </section>
                ) : null}
              </>
            ) : s.status === "closed" && can(ctx, "cash.close.approve") ? (
              <section className="rounded-xl border bg-card p-4">
                <p className="mb-3 text-sm text-muted-foreground">{t("cash.approveHint")}</p>
                <ApproveCashButton sessionId={s.id} />
              </section>
            ) : null}
          </aside>
        </div>
      )}

      <section className="no-print mt-8 overflow-hidden border-y bg-card sm:rounded-xl sm:border">
        <h2 className="border-b px-4 py-3 text-sm font-medium sm:px-5">{t("cash.history")}</h2>
        <ul className="divide-y text-sm">
          {history.map((h) => (
            <li key={h.id}>
              <Link href={`/cash?date=${h.businessDate}`} className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted/50 sm:px-5">
                <bdi dir="ltr" className="tabular-nums">{formatDateOnly(h.businessDate)}</bdi>
                <span className="flex items-center gap-4">
                  {h.countedMinor !== null && h.expectedMinor !== null && h.countedMinor !== h.expectedMinor ? (
                    <bdi dir="ltr" className="text-xs text-destructive tabular-nums">{m(h.countedMinor - h.expectedMinor)}</bdi>
                  ) : null}
                  <span className="inline-flex items-center gap-2 text-muted-foreground">
                    <span className={statusDot(h.status)} aria-hidden />
                    {t(`cash.status.${h.status}`)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
