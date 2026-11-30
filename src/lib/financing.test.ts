import { describe, expect, it } from "vitest";
import { addMonths } from "./dates";
import { financingOptions, financingRuleViolation, normalizeFinancingRules } from "./financing";

const sum = (rows: Array<{ amountMinor: number }>) => rows.reduce((total, row) => total + row.amountMinor, 0);

describe("treatment financing", () => {
  it("adds months on date-only strings, clamped to the month end", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  });

  it("falls back to safe rules", () => {
    expect(normalizeFinancingRules(undefined)).toEqual({ minDepositPercent: 0, maxMonths: 12 });
    expect(normalizeFinancingRules({ minDepositPercent: 30, maxMonths: 6 })).toEqual({ minDepositPercent: 30, maxMonths: 6 });
    expect(normalizeFinancingRules({ minDepositPercent: 95, maxMonths: 0 })).toEqual({ minDepositPercent: 0, maxMonths: 12 });
  });

  it("offers full payment and deposit + monthly options that add up exactly, in whole dinars", () => {
    // 45 001,50 DA with a 30 % minimum deposit, up to 6 months.
    const options = financingOptions(4_500_150, "DZD", { minDepositPercent: 30, maxMonths: 6 }, "2026-11-30");
    expect(options.map((o) => o.months)).toEqual(["full", 3, 6]);
    for (const option of options) expect(sum(option.installments)).toBe(4_500_150);
    const three = options[1]!;
    expect(three.depositMinor).toBe(1_350_100); // 30 % = 13 500,45 → rounded up to 13 501 DA
    expect(three.installments.map((x) => x.dueDate)).toEqual(["2026-11-30", "2026-12-30", "2027-01-30", "2027-02-28"]);
    expect(three.installments.slice(2).every((x) => x.amountMinor === three.monthlyMinor && x.amountMinor % 100 === 0)).toBe(true);
    expect(three.lastDueDate).toBe("2027-02-28");
  });

  it("starts today without a deposit and skips options too small to split", () => {
    const options = financingOptions(300_000, "DZD", { minDepositPercent: 0, maxMonths: 24 }, "2026-11-30");
    expect(options[1]).toMatchObject({ months: 3, depositMinor: 0, monthlyMinor: 100_000 });
    expect(options[1]!.installments[0]!.dueDate).toBe("2026-11-30");
    expect(financingOptions(200, "DZD", { minDepositPercent: 0, maxMonths: 24 }, "2026-11-30").map((o) => o.months)).toEqual(["full"]);
  });

  it("flags schedules outside the rules", () => {
    const rules = { minDepositPercent: 30, maxMonths: 6 };
    const ok = financingOptions(1_000_000, "DZD", rules, "2026-11-30")[2]!.installments;
    expect(financingRuleViolation(ok, 1_000_000, rules, "2026-11-30")).toBeNull();
    expect(financingRuleViolation([{ dueDate: "2026-11-30", amountMinor: 200_000 }, { dueDate: "2026-12-30", amountMinor: 800_000 }], 1_000_000, rules, "2026-11-30")).toBe("depositTooLow");
    expect(financingRuleViolation([{ dueDate: "2026-11-30", amountMinor: 300_000 }, { dueDate: "2027-07-01", amountMinor: 700_000 }], 1_000_000, rules, "2026-11-30")).toBe("tooLong");
    expect(financingRuleViolation([{ dueDate: "2027-09-01", amountMinor: 1_000_000 }], 1_000_000, rules, "2026-11-30")).toBeNull();
  });
});
