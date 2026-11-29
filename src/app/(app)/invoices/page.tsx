import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FileTextIcon } from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StateBadge } from "@/features/billing/components/state-badge";
import { pageFormat } from "@/features/billing/page-format";
import { listInvoices, listPatientsReadyToInvoice } from "@/features/billing/server";
import { formatDateOnly, parseDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("billing"))("title") };
}

const STATES = ["all", "open", "paid", "draft", "void"] as const;

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const ctx = await requireClinicContext();
  const t = await getTranslations();
  if (!can(ctx, "invoice.read")) return <ForbiddenState message={t("errors.forbiddenPage")} />;
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const state = STATES.find((s) => s === sp.state) ?? "all";
  const from = parseDateOnly(str(sp.from)) ?? "";
  const to = parseDateOnly(str(sp.to)) ?? "";
  const q = str(sp.q);
  const page = Math.max(1, Number(sp.page) || 1);
  const [result, fmt, ready] = await Promise.all([
    listInvoices(ctx, { state, from: from || null, to: to || null, q, page, pageSize: 25 }),
    pageFormat(ctx),
    can(ctx, "invoice.create") ? listPatientsReadyToInvoice(ctx) : Promise.resolve([]),
  ]);
  const currency = ctx.organization.defaultCurrency;
  const m = (v: number) => fmt.money(v, currency);
  const href = (patch: Record<string, string | number | null>) => {
    const merged: Record<string, string | number | null> = { state, from, to, q, page, ...patch };
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(merged)) if (v && !(k === "state" && v === "all") && !(k === "page" && v === 1)) p.set(k, String(v));
    return `/invoices${p.size ? `?${p}` : ""}`;
  };

  return (
    <>
      <PageHeader title={t("billing.title")} description={t("common.results", { count: result.count })} />

      {ready.length ? (
        <section className="mb-8 overflow-hidden border-y bg-card sm:rounded-xl sm:border">
          <div className="border-b px-4 py-4 sm:px-5">
            <div>
              <h2 className="font-medium">{t("billing.readyToInvoice")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t("billing.readyToInvoiceHint", { count: ready.length })}</p>
            </div>
          </div>
          <ul className="divide-y">
            {ready.map((row) => (
              <li key={row.patientId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-5">
                <div className="row-span-2 min-w-0 sm:row-span-1">
                  <p className="font-medium">
                    <bdi>{`${row.lastName.toUpperCase()} ${row.firstName}`}</bdi>{" "}
                    <bdi dir="ltr" className="text-xs font-normal text-muted-foreground">{row.patientNumber}</bdi>
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("billing.readySummary", {
                      count: row.procedureCount,
                      from: formatDateOnly(row.oldestDate),
                      to: formatDateOnly(row.newestDate),
                    })}
                  </p>
                </div>
                <p className="text-lg font-medium tabular-nums"><bdi dir="ltr">{m(row.amountMinor)}</bdi></p>
                <ButtonLink href={`/patients/${row.patientId}/billing/new`} size="sm" className="w-fit justify-self-end">
                  {t("billing.invoiceNow")}
                </ButtonLink>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form method="get" className="mb-5 grid gap-3 border-y py-4 sm:grid-cols-[minmax(14rem,1fr)_auto_auto_auto] sm:items-end sm:rounded-xl sm:border sm:bg-card sm:p-4">
        <input type="hidden" name="state" value={state} />
        <label className="grid gap-1 text-xs text-muted-foreground">
          {t("common.search")}
          <Input name="q" type="search" defaultValue={q} placeholder={t("billing.searchPlaceholder")} />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {t("billing.from")}
          <Input name="from" type="date" defaultValue={from} />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {t("billing.to")}
          <Input name="to" type="date" defaultValue={to} />
        </label>
        <Button type="submit" variant="outline">{t("billing.apply")}</Button>
      </form>

      <nav aria-label={t("billing.status")} className="mb-5 flex gap-6 overflow-x-auto border-b text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {STATES.map((s) => (
          <Link
            key={s}
            href={href({ state: s, page: null })}
            aria-current={state === s ? "page" : undefined}
            className={cn(
              "shrink-0 border-b-2 px-0.5 py-3 font-medium transition-colors",
              state === s ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            {t(`billing.filter.${s}`)}
          </Link>
        ))}
      </nav>

      <section aria-label={t("billing.totalsFiltered")} className="mb-6 overflow-hidden rounded-xl border bg-card">
        <p className="border-b px-4 py-3 text-xs text-muted-foreground sm:px-5">{t("billing.totalsFiltered")}</p>
        <div className="grid grid-cols-2 sm:grid-cols-4">
          {(
            [
              ["billing.total", result.totals.totalMinor],
              ["billing.paid", result.totals.paidMinor],
              ["billing.credited", result.totals.creditedMinor],
              ["billing.balance", result.totals.balanceMinor],
            ] as const
          ).map(([k, v], index) => (
            <div key={k} className={cn("min-w-0 p-4 sm:p-5", index % 2 === 1 && "border-s", index >= 2 && "border-t sm:border-t-0", index > 0 && "sm:border-s")}>
              <p className="text-xs text-muted-foreground sm:text-sm">{t(k)}</p>
              <p className={cn("mt-2 tabular-nums", k === "billing.balance" ? "text-xl font-medium" : "text-base font-medium")}>
                <bdi dir="ltr">{m(v)}</bdi>
              </p>
            </div>
          ))}
        </div>
      </section>

      {result.rows.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center">
          <FileTextIcon className="mx-auto mb-3 size-8 text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground">{t("billing.empty")}</p>
        </div>
      ) : (
        <>
          <ul className="divide-y border-y bg-card sm:rounded-xl sm:border md:hidden">
            {result.rows.map((r) => (
              <li key={r.id}>
                <Link href={`/invoices/${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 p-4 transition-colors hover:bg-muted/50 active:bg-muted">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium tabular-nums"><bdi dir="ltr">{r.number ?? t("billing.draftNumber")}</bdi></p>
                    <p className="mt-1 truncate text-sm">
                      <bdi>{`${r.lastName.toUpperCase()} ${r.firstName}`}</bdi>
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground tabular-nums"><bdi dir="ltr">{formatDateOnly(r.documentDate) || formatDateOnly(r.createdAt.toISOString().slice(0, 10))}</bdi></p>
                  </div>
                  <div className="space-y-2 text-end">
                    <p className="font-medium tabular-nums"><bdi dir="ltr">{m(r.totalMinor)}</bdi></p>
                    <div><StateBadge state={r.state} label={t(`billing.state.${r.state}`)} /></div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("billing.number")}</TableHead>
                  <TableHead>{t("billing.date")}</TableHead>
                  <TableHead>{t("billing.patient")}</TableHead>
                  <TableHead className="text-end">{t("billing.total")}</TableHead>
                  <TableHead className="text-end">{t("billing.paid")}</TableHead>
                  <TableHead className="text-end">{t("billing.balance")}</TableHead>
                  <TableHead>{t("billing.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.rows.map((r) => (
                  <TableRow key={r.id} className="relative">
                    <TableCell className="tabular-nums">
                      <Link href={`/invoices/${r.id}`} className="font-medium after:absolute after:inset-0 hover:underline">
                        <bdi dir="ltr">{r.number ?? t("billing.draftNumber")}</bdi>
                      </Link>
                    </TableCell>
                    <TableCell className="tabular-nums"><bdi dir="ltr">{formatDateOnly(r.documentDate)}</bdi></TableCell>
                    <TableCell>
                      <bdi>{`${r.lastName.toUpperCase()} ${r.firstName}`}</bdi>
                      <bdi dir="ltr" className="ms-1 text-xs text-muted-foreground">{r.patientNumber}</bdi>
                    </TableCell>
                    <TableCell className="text-end tabular-nums"><bdi dir="ltr">{m(r.totalMinor)}</bdi></TableCell>
                    <TableCell className="text-end tabular-nums"><bdi dir="ltr">{m(r.paidMinor)}</bdi></TableCell>
                    <TableCell className="text-end font-medium tabular-nums"><bdi dir="ltr">{m(r.balanceMinor)}</bdi></TableCell>
                    <TableCell>
                      <StateBadge state={r.state} label={t(`billing.state.${r.state}`)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={result.page} pageSize={result.pageSize} total={result.count} hrefFor={(n) => href({ page: n })} />
        </>
      )}
    </>
  );
}
