import { describe, expect, it } from "vitest";
import { funnelRate, recentMonths, summarizeFunnel, type FunnelRow } from "./funnel";

const row = (month: string, source: FunnelRow["source"], requests: number, created: number, active: number, paying: number): FunnelRow =>
  ({ month, source, requests, created, active, paying });

describe("conversion funnel", () => {
  it("lists months newest first across a year boundary", () => {
    expect(recentMonths("2027-02-14", 4)).toEqual(["2027-02", "2027-01", "2026-12", "2026-11"]);
    expect(recentMonths("2026-11-30", 1)).toEqual(["2026-11"]);
  });

  it("keeps direct clinics out of the request funnel and orders sources", () => {
    const summary = summarizeFunnel([
      row("2026-10", "facebook", 4, 2, 1, 0),
      row("2026-11", "facebook", 2, 1, 1, 1),
      row("2026-11", "colleague", 3, 2, 2, 1),
      row("2026-11", "direct", 0, 5, 3, 4),
      row("2025-01", "search", 9, 9, 9, 9), // outside the window: ignored
    ], ["2026-11", "2026-10", "2026-09"], 3);
    expect(summary.byMonth).toEqual([
      { month: "2026-11", requests: 5, created: 3, active: 3, paying: 2 },
      { month: "2026-10", requests: 4, created: 2, active: 1, paying: 0 },
      { month: "2026-09", requests: 0, created: 0, active: 0, paying: 0 },
    ]);
    expect(summary.total).toEqual({ requests: 9, created: 5, active: 4, paying: 2 });
    expect(summary.bySource.map((s) => s.source)).toEqual(["facebook", "colleague", "direct"]);
    expect(summary.bySource[0]).toEqual({ source: "facebook", requests: 6, created: 3, active: 2, paying: 1 });
    expect(summary.activeDays).toBe(3);
  });

  it("gives no rate without a base", () => {
    expect(funnelRate(1, 3)).toBe(33);
    expect(funnelRate(0, 0)).toBeNull();
  });
});
