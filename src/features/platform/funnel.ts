import { CLINIC_SOURCES } from "@/lib/clinic-acquisition";

/** Months shown in the console funnel, and how many days of staff work make a clinic "active". */
export const FUNNEL_MONTHS = 12;
export const FUNNEL_ACTIVE_DAYS = 3;
/** Platform reporting time zone: months are cut at midnight in Algiers. */
export const FUNNEL_TIME_ZONE = "Africa/Algiers";

/** "unknown": requests sent before the source question existed. "direct": clinics created without a request. */
export const FUNNEL_SOURCES = [...CLINIC_SOURCES, "unknown", "direct"] as const;
export type FunnelSource = (typeof FUNNEL_SOURCES)[number];

export type FunnelCounts = { requests: number; created: number; active: number; paying: number };
export type FunnelRow = FunnelCounts & { month: string; source: FunnelSource };
export type FunnelSummary = {
  activeDays: number;
  /** Newest month first; request cohorts only (direct clinics have no request to convert). */
  byMonth: (FunnelCounts & { month: string })[];
  /** Whole period, most requests first; "direct" last. */
  bySource: (FunnelCounts & { source: FunnelSource })[];
  /** Whole period, request cohorts only. */
  total: FunnelCounts;
};

const zero = (): FunnelCounts => ({ requests: 0, created: 0, active: 0, paying: 0 });
const add = (into: FunnelCounts, row: FunnelCounts) => {
  into.requests += row.requests; into.created += row.created; into.active += row.active; into.paying += row.paying;
};

export const isFunnelSource = (value: unknown): value is FunnelSource =>
  typeof value === "string" && (FUNNEL_SOURCES as readonly string[]).includes(value);

/** The `count` months ending with the month of `today` (YYYY-MM-DD), newest first, as YYYY-MM. Pure string math. */
export function recentMonths(today: string, count: number): string[] {
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7));
  const months: string[] = [];
  for (let i = 0; i < count; i++) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month -= 1;
    if (month === 0) { month = 12; year -= 1; }
  }
  return months;
}

/** Percentage of `part` in `whole`, rounded; null when there is nothing to divide by. */
export const funnelRate = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part * 100) / whole) : null);

export function summarizeFunnel(rows: FunnelRow[], months: string[], activeDays = FUNNEL_ACTIVE_DAYS): FunnelSummary {
  const inWindow = rows.filter((row) => months.includes(row.month));
  const byMonth = months.map((month) => {
    const counts = zero();
    for (const row of inWindow) if (row.month === month && row.source !== "direct") add(counts, row);
    return { month, ...counts };
  });
  const sources = new Map<FunnelSource, FunnelCounts>();
  for (const row of inWindow) add(sources.get(row.source) ?? sources.set(row.source, zero()).get(row.source)!, row);
  const bySource = [...sources].map(([source, counts]) => ({ source, ...counts })).sort((a, b) =>
    Number(a.source === "direct") - Number(b.source === "direct") || b.requests - a.requests || b.created - a.created
    || FUNNEL_SOURCES.indexOf(a.source) - FUNNEL_SOURCES.indexOf(b.source));
  const total = zero();
  for (const month of byMonth) add(total, month);
  return { activeDays, byMonth, bySource, total };
}
