import { getFormatter, getTranslations } from "next-intl/server";
import { FunnelIcon } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FUNNEL_MONTHS, type FunnelCounts, type FunnelSummary } from "../funnel";

type Step = "requests" | "created" | "active" | "paying";
const STEPS: Step[] = ["requests", "created", "active", "paying"];
/** Each step's base: clinics created out of requests; active and paying out of clinics created. */
const BASE: Record<Step, Step | null> = { requests: null, created: "requests", active: "created", paying: "created" };

/** Console funnel: request → clinic created → active → paying, by month of request and by source. Counts only. */
export async function ConversionFunnel({ funnel }: { funnel: FunnelSummary }) {
  const [t, tSource, format] = await Promise.all([getTranslations("platform.funnel"), getTranslations("trial.sources"), getFormatter()]);
  const rate = (counts: FunnelCounts, step: Step) => {
    const base = BASE[step];
    return base && counts[base] > 0 ? format.number(counts[step] / counts[base], { style: "percent", maximumFractionDigits: 0 }) : null;
  };
  const cell = (counts: FunnelCounts, step: Step, noRequests = false) => {
    if (noRequests && step === "requests") return <span className="text-muted-foreground">—</span>;
    const share = noRequests && step === "created" ? null : rate(counts, step);
    return <span className={counts[step] ? "" : "text-muted-foreground"}>
      {format.number(counts[step])}{share ? <span className="ms-1 text-xs text-muted-foreground">({share})</span> : null}
    </span>;
  };
  // Older months before the first request are left out; later empty months stay so the trend is honest.
  const firstWithData = funnel.byMonth.findLastIndex((m) => m.requests > 0);
  const months = funnel.byMonth.slice(0, firstWithData + 1);
  const sourceLabel = (source: FunnelSummary["bySource"][number]["source"]) =>
    source === "direct" ? t("direct") : source === "unknown" ? t("unknown") : tSource(source);
  const header = (first: string) => <TableHeader><TableRow>
    <TableHead>{first}</TableHead>
    {STEPS.map((step) => <TableHead key={step} className="text-end">{t(`steps.${step}`)}</TableHead>)}
  </TableRow></TableHeader>;

  return <section aria-labelledby="conversion-funnel" className="mb-10">
    <h2 id="conversion-funnel" className="mb-1 flex items-center gap-2 text-lg font-semibold"><FunnelIcon className="size-5" aria-hidden />{t("title")}</h2>
    <p className="mb-3 text-sm text-muted-foreground">{t("definition", { months: FUNNEL_MONTHS, days: funnel.activeDays })}</p>
    {funnel.bySource.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("empty", { months: FUNNEL_MONTHS })}</p> : <>
      <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {STEPS.map((step) => <div key={step} className="rounded-xl border bg-card p-3">
          <dt className="text-xs text-muted-foreground">{t(`steps.${step}`)}</dt>
          <dd className="flex items-baseline gap-2 tabular-nums"><span className="text-2xl font-semibold">{format.number(funnel.total[step])}</span>
            {rate(funnel.total, step) ? <span className="text-sm text-muted-foreground">{rate(funnel.total, step)}</span> : null}</dd>
        </div>)}
      </dl>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-xl border bg-card p-3">
          <h3 className="mb-2 text-sm font-semibold">{t("byMonth")}</h3>
          {months.length ? <Table>
            {header(t("month"))}
            <TableBody>{months.map((m) => <TableRow key={m.month}>
              <TableCell className="whitespace-nowrap capitalize">{format.dateTime(new Date(`${m.month}-01T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" })}</TableCell>
              {STEPS.map((step) => <TableCell key={step} className="text-end tabular-nums">{cell(m, step)}</TableCell>)}
            </TableRow>)}</TableBody>
          </Table> : <p className="p-3 text-sm text-muted-foreground">{t("noRequests")}</p>}
        </div>
        <div className="rounded-xl border bg-card p-3">
          <h3 className="mb-2 text-sm font-semibold">{t("bySource")}</h3>
          <Table>
            {header(t("source"))}
            <TableBody>{funnel.bySource.map((s) => <TableRow key={s.source}>
              <TableCell>{sourceLabel(s.source)}</TableCell>
              {STEPS.map((step) => <TableCell key={step} className="text-end tabular-nums">{cell(s, step, s.source === "direct")}</TableCell>)}
            </TableRow>)}</TableBody>
          </Table>
          {funnel.bySource.some((s) => s.source === "direct") ? <p className="mt-2 text-xs text-muted-foreground">{t("directNote")}</p> : null}
        </div>
      </div>
    </>}
  </section>;
}
