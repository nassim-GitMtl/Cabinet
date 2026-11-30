import { describe, expect, it } from "vitest";
import { dateOnlyDaysBetween, summarizePaymentSchedule } from "./payment-schedule";

const item = (dueDate: string, amountMinor: number, paidMinor = 0) => ({
  dueDate,
  amountMinor,
  paidMinor,
  remainingMinor: amountMinor - paidMinor,
});

describe("payment schedule status", () => {
  it("derives on-track, due-today and settled states from the receipt balance", () => {
    expect(summarizePaymentSchedule([item("2026-12-05", 10_000)], "2026-12-01")).toMatchObject({
      status: "onTrack", paidMinor: 0, remainingMinor: 10_000, nextDueDate: "2026-12-05",
    });
    expect(summarizePaymentSchedule([item("2026-12-01", 10_000, 2_500)], "2026-12-01")).toMatchObject({
      status: "dueToday", paidMinor: 2_500, remainingMinor: 7_500,
    });
    expect(summarizePaymentSchedule([item("2026-12-01", 10_000, 10_000)], "2026-12-01")).toMatchObject({
      status: "settled", remainingMinor: 0, nextDueDate: null,
    });
  });

  it("reports the exact oldest delay and overdue balance across month boundaries", () => {
    expect(dateOnlyDaysBetween("2026-11-29", "2026-12-03")).toBe(4);
    expect(summarizePaymentSchedule([
      item("2026-11-29", 5_000, 1_000),
      item("2026-12-01", 7_000),
      item("2026-12-20", 8_000),
    ], "2026-12-03")).toEqual({
      status: "overdue",
      paidMinor: 1_000,
      remainingMinor: 19_000,
      overdueMinor: 11_000,
      overdueCount: 2,
      oldestDaysOverdue: 4,
      nextDueDate: "2026-11-29",
    });
  });
});
