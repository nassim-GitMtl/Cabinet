"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatDateOnly } from "@/lib/dates";
import { formatRange, formatResultNumber } from "../model";
import type { Trend } from "../server";

const W = 280;
const H = 96;
const PAD = { top: 8, bottom: 18, start: 4, end: 4 };

/**
 * One analysis over time: values as a line, the laboratory's latest range as a quiet band, points outside it marked.
 * Informative only, like the marks on the reports.
 */
export function TrendChart({ trend, label }: { trend: Trend; label: string }) {
  const t = useTranslations("diagnostics");
  const locale = useLocale();
  const fmt = (n: number) => formatResultNumber(n, locale);
  const values = trend.points.map((p) => p.value);
  const lows = [trend.refLow, trend.refHigh].filter((v): v is number => v !== null);
  let min = Math.min(...values, ...lows);
  let max = Math.max(...values, ...lows);
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  min -= span * 0.1;
  max += span * 0.1;
  const first = Date.parse(`${trend.points[0]!.date}T00:00:00Z`);
  const last = Date.parse(`${trend.points.at(-1)!.date}T00:00:00Z`);
  const x = (date: string) => {
    const at = Date.parse(`${date}T00:00:00Z`);
    return PAD.start + (last === first ? 0.5 : (at - first) / (last - first)) * (W - PAD.start - PAD.end);
  };
  const y = (value: number) => PAD.top + (1 - (value - min) / (max - min)) * (H - PAD.top - PAD.bottom);
  const path = trend.points.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const latest = trend.points.at(-1)!;
  const range = trend.refLow !== null || trend.refHigh !== null ? formatRange({ ...trend, refText: null }, locale) : null;
  const summary = t("trends.summary", {
    analyte: label,
    count: trend.points.length,
    value: fmt(latest.value),
    unit: trend.unit ?? "",
    date: formatDateOnly(latest.date),
  });

  return (
    <figure className="rounded-lg border p-3">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium"><bdi>{label}</bdi></span>
        <span className="shrink-0 text-sm tabular-nums" dir="ltr">
          {fmt(latest.value)} <span className="text-xs text-muted-foreground">{trend.unit}</span>
        </span>
      </figcaption>
      {/* Time runs left to right in every language, as on the laboratories' own charts. */}
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 h-auto w-full" role="img" aria-label={summary}>
        {trend.refLow !== null || trend.refHigh !== null ? (
          <rect
            x={PAD.start}
            width={W - PAD.start - PAD.end}
            y={y(trend.refHigh ?? max)}
            height={Math.max(0, y(trend.refLow ?? min) - y(trend.refHigh ?? max))}
            className="fill-primary/8"
          />
        ) : null}
        <path d={path} fill="none" className="stroke-foreground/70" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {trend.points.map((p, i) => (
          <circle key={i} cx={x(p.date)} cy={y(p.value)} r={p.flag ? 3.5 : 2.5} className={p.flag ? "fill-amber-600 dark:fill-amber-400" : "fill-foreground/70"} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground tabular-nums" dir="ltr">
        <span>{formatDateOnly(trend.points[0]!.date)}</span>
        <span>{formatDateOnly(latest.date)}</span>
      </div>
      {range ? <p className="mt-1 text-xs text-muted-foreground">{t("trends.range")} <span dir="ltr" className="tabular-nums">{range}</span></p> : null}
    </figure>
  );
}
