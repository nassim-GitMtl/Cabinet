import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { GitCompareArrowsIcon } from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { Badge } from "@/components/ui/badge";
import { formatDateOnly } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import type { PerioSummary } from "../perio";
import { NewPerioChartButton } from "./perio-controls";

type ChartRow = {
  id: string; examinedOn: string; status: "draft" | "signed" | "discarded" | "entered_in_error";
  providerName: string; providerTitle: string | null; summary: PerioSummary;
};

/** Periodontal charts in the patient file: newest first, with the figures that change between examinations. */
export async function PerioPanel({ patientId, charts, providers, canWrite, today, currentProviderId }: {
  patientId: string; charts: ChartRow[]; providers: { id: string; displayName: string; title: string | null }[];
  canWrite: boolean; today: string; currentProviderId: string;
}) {
  const t = await getTranslations("specialtyModules.dentistry.perio");
  const locale = await getLocale();
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, numberingSystem: "latn" });
  const signed = charts.filter((chart) => chart.status === "signed");
  const base = `/s/dentistry/patients/${patientId}/periodontal`;
  return (
    <section className="space-y-3" aria-labelledby="perio-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="perio-heading" className="text-lg font-semibold">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {signed.length >= 2 ? (
            <ButtonLink href={`${base}/compare?from=${signed[1]!.id}&to=${signed[0]!.id}`} size="sm" variant="outline">
              <GitCompareArrowsIcon aria-hidden />{t("compareLatest")}
            </ButtonLink>
          ) : null}
          {canWrite ? <NewPerioChartButton patientId={patientId} providers={providers} defaultProviderId={providers.some((p) => p.id === currentProviderId) ? currentProviderId : undefined} today={today} /> : null}
        </div>
      </div>
      {charts.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {charts.map((chart) => (
            <li key={chart.id}>
              <Link href={`${base}/${chart.id}`} className="grid gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-accent/40 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{formatDateOnly(chart.examinedOn)}</span>
                    <Badge variant={chart.status === "signed" ? "default" : chart.status === "entered_in_error" ? "destructive" : "outline"}>{t(`status.${chart.status}`)}</Badge>
                  </span>
                  <span className="block text-xs text-muted-foreground"><bdi>{withTitle(chart.providerTitle, chart.providerName)}</bdi></span>
                </span>
                <span className="flex flex-wrap gap-x-4 text-xs text-muted-foreground tabular-nums">
                  <span>{t("figures.bleeding")} <span className="font-medium text-foreground" dir="ltr">{chart.summary.bleedingPercent === null ? "—" : `${n.format(chart.summary.bleedingPercent)} %`}</span></span>
                  <span>{t("figures.pockets")} <span className="font-medium text-foreground">{n.format(chart.summary.pocketSites)}</span></span>
                  <span>{t("figures.deepPockets")} <span className="font-medium text-foreground">{n.format(chart.summary.deepPocketSites)}</span></span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed bg-card p-5 text-center text-sm text-muted-foreground">{t("empty")}</p>
      )}
    </section>
  );
}
