import { describe, expect, it } from "vitest";
import { CHRONIC_PROGRAMS } from "@/features/clinical-core/model";
import { TARGET_MEASURES } from "../codes";
import {
  CHECK_FOR_MEASURE, compareToTarget, formatMeasured, formatTarget, inrAgainstRange, parseCheckResult, seriesMean, TARGET_RULES,
  USUAL_TARGETS, type MeasuredValue,
} from "../follow-up";
import ar from "../messages/ar.json";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { homeBpSeriesSchema, inrEntrySchema, targetSchema } from "../schemas/follow-up";

const plan = "0190a4b2-6c1e-7d3a-9f00-4b5c6d7e8f90";
const provider = "0190a4b2-6c1e-7d3a-9f00-4b5c6d7e8f91";
const value = (v: number, unit: string | null, secondary: number | null = null): MeasuredValue => ({ value: v, secondary, unit, on: "2026-12-01", source: "lab" });
const issues = (result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }) =>
  result.success ? [] : result.error!.issues.map((issue) => `${issue.path.join(".")}:${issue.message.split(".").at(-1)}`);

describe("general medicine targets, home series and INR log", () => {
  it("offers usual targets from the measure list for every programme, each with a label in every language", () => {
    expect(Object.keys(USUAL_TARGETS).sort()).toEqual([...CHRONIC_PROGRAMS].sort());
    for (const measures of Object.values(USUAL_TARGETS)) for (const measure of measures) expect(TARGET_MEASURES).toContain(measure);
    for (const messages of [fr, en, ar]) {
      for (const measure of TARGET_MEASURES) expect(messages.followUp.targets.measures[measure]).toBeTruthy();
    }
    expect(USUAL_TARGETS.anticoagulation).toEqual(["inr"]);
  });

  it("reads blood-pressure targets as upper limits and ranges with their limits included", () => {
    const bp = { low: null, high: 140, diastolicHigh: 90 };
    expect(compareToTarget("office_bp", bp, value(139, "mmHg", 89))).toBe("in_target");
    expect(compareToTarget("office_bp", bp, value(140, "mmHg", 80))).toBe("above");
    expect(compareToTarget("office_bp", bp, value(130, "mmHg", 90))).toBe("above");
    expect(compareToTarget("office_bp", bp, null)).toBeNull();
    const hba1c = { low: null, high: 7, diastolicHigh: null };
    expect(compareToTarget("hba1c", hba1c, value(7, "%"))).toBe("in_target");
    expect(compareToTarget("hba1c", hba1c, value(7.2, "%"))).toBe("above");
    const inr = { low: 2, high: 3, diastolicHigh: null };
    expect(compareToTarget("inr", inr, value(1.9, null))).toBe("below");
    expect(compareToTarget("inr", inr, value(3, ""))).toBe("in_target");
    // A value in another unit is shown, never compared.
    expect(compareToTarget("ldl", { low: null, high: 1, diastolicHigh: null }, value(2.6, "mmol/L"))).toBe("not_comparable");
    expect(compareToTarget("ldl", { low: null, high: 1, diastolicHigh: null }, value(0.9, " G/L "))).toBe("in_target");
    expect(inrAgainstRange(2.4, null, null)).toBeNull();
    expect(inrAgainstRange(3.6, 2.5, 3.5)).toBe("above");
  });

  it("reads a check result as a value only when it is a plain number in the measure's unit", () => {
    expect(parseCheckResult("7,2 %", "%")).toBe(7.2);
    expect(parseCheckResult(" 7.2% ", "%")).toBe(7.2);
    expect(parseCheckResult("6", "%")).toBe(6);
    expect(parseCheckResult("1,05 g/l", "g/L")).toBe(1.05);
    expect(parseCheckResult("2,4", "")).toBe(2.4);
    for (const text of ["7,2 % à jeun", "normal", "< 0,01", "7,2 mmol/mol", "2,4 s", "", null, "7.2.1"]) {
      expect(parseCheckResult(text, text === "2,4 s" ? "" : "%")).toBeNull();
    }
    for (const [measure, code] of Object.entries(CHECK_FOR_MEASURE)) {
      expect(TARGET_RULES[measure as keyof typeof TARGET_RULES].kind).toBe("range");
      expect(code).toBeTruthy();
    }
  });

  it("averages a home series to whole mmHg, with the pulse only from readings that have one", () => {
    expect(seriesMean([])).toBeNull();
    expect(seriesMean([
      { measuredOn: "2026-12-14", period: "evening", systolic: 141, diastolic: 88, pulse: null },
      { measuredOn: "2026-12-12", period: "morning", systolic: 134, diastolic: 85, pulse: 70 },
      { measuredOn: "2026-12-13", period: "morning", systolic: 136, diastolic: 84, pulse: 75 },
    ])).toEqual({ systolic: 137, diastolic: 86, pulse: 73, count: 3, from: "2026-12-12", to: "2026-12-14" });
  });

  it("writes targets and values in the interface language with Latin digits", () => {
    expect(formatTarget("office_bp", { low: null, high: 140, diastolicHigh: 90 }, "fr")).toBe("< 140/90 mmHg");
    expect(formatTarget("inr", { low: 2, high: 3, diastolicHigh: null }, "fr")).toBe("2 – 3");
    expect(formatTarget("hba1c", { low: null, high: 6.5, diastolicHigh: null }, "fr")).toBe("≤ 6,5 %");
    expect(formatTarget("hba1c", { low: null, high: 6.5, diastolicHigh: null }, "ar")).toBe("≤ 6.5 %");
    expect(formatTarget("tsh", { low: 0.5, high: null, diastolicHigh: null }, "en")).toBe("≥ 0.5 mUI/L");
    expect(formatMeasured({ value: 152, secondary: 94, unit: "mmHg" }, "fr")).toBe("152/94 mmHg");
    expect(formatMeasured({ value: 2.45, secondary: null, unit: "" }, "fr")).toBe("2,45");
  });

  it("validates targets: two upper limits for a pressure, at least one plausible limit otherwise", () => {
    const base = { carePlanId: plan, providerId: provider };
    expect(targetSchema.parse({ ...base, measure: "office_bp", systolicHigh: "140", diastolicHigh: "90", low: "5" }))
      .toEqual({ ...base, measure: "office_bp", low: null, high: 140, diastolicHigh: 90 });
    expect(issues(targetSchema.safeParse({ ...base, measure: "home_bp", systolicHigh: "135", diastolicHigh: "" }))).toEqual(["diastolicHigh:required"]);
    expect(issues(targetSchema.safeParse({ ...base, measure: "home_bp", systolicHigh: "85", diastolicHigh: "90" })))
      .toEqual(["systolicHigh:outOfRange", "diastolicHigh:diastolicAboveSystolic"]);
    expect(targetSchema.parse({ ...base, measure: "hba1c", high: "7,5", diastolicHigh: "80" }))
      .toEqual({ ...base, measure: "hba1c", low: null, high: 7.5, diastolicHigh: null });
    expect(issues(targetSchema.safeParse({ ...base, measure: "hba1c" }))).toEqual(["high:oneLimit"]);
    // 70 typed for 7,0 %: refused rather than stored.
    expect(issues(targetSchema.safeParse({ ...base, measure: "hba1c", high: "70" }))).toEqual(["high:outOfRange"]);
    expect(issues(targetSchema.safeParse({ ...base, measure: "inr", low: "3", high: "2" }))).toEqual(["high:lowAboveHigh"]);
    expect(issues(targetSchema.safeParse({ ...base, measure: "inr", low: "2,x" }))).toEqual(["low:invalidNumber"]);
    expect(targetSchema.safeParse({ ...base, measure: "creatinine", high: "10" }).success).toBe(false);
    for (const measure of TARGET_MEASURES) {
      const rule = TARGET_RULES[measure];
      if (rule.kind === "range") expect(rule.min).toBeLessThan(rule.max);
    }
  });

  it("keeps typed home readings, ignores empty lines and keys errors by the line on screen", () => {
    const row = (systolic: string, diastolic: string, pulse = "", measuredOn = "2026-12-12", period = "morning") => ({ measuredOn, period, systolic, diastolic, pulse });
    const parsed = homeBpSeriesSchema.parse({
      readings: JSON.stringify([row("135", "85", "70"), row("", ""), row("140", "88", "", "2026-12-13", "evening")]),
      note: " ", providerId: provider,
    });
    expect(parsed).toEqual({
      readings: [
        { measuredOn: "2026-12-12", period: "morning", systolic: 135, diastolic: 85, pulse: 70 },
        { measuredOn: "2026-12-13", period: "evening", systolic: 140, diastolic: 88, pulse: null },
      ],
      note: null,
      providerId: provider,
    });
    expect(issues(homeBpSeriesSchema.safeParse({ readings: JSON.stringify([row("", "")]), providerId: provider }))).toEqual(["readings:noReadings"]);
    expect(issues(homeBpSeriesSchema.safeParse({ readings: "not json", providerId: provider }))).toEqual(["readings:noReadings"]);
    expect(issues(homeBpSeriesSchema.safeParse({
      readings: JSON.stringify([row("135", "85"), row("", ""), row("80", "85", "300", "2026-02-30", "night")]), providerId: provider,
    }))).toEqual(["readings.2.measuredOn:invalidDate", "readings.2.period:required", "readings.2.pulse:outOfRange", "readings.2.diastolic:diastolicAboveSystolic"]);
    expect(issues(homeBpSeriesSchema.safeParse({ readings: JSON.stringify(Array.from({ length: 61 }, () => row("130", "80"))), providerId: provider })))
      .toEqual(["readings:tooManyReadings"]);
  });

  it("requires a plausible INR and a next date that does not precede the sample", () => {
    const base = { carePlanId: plan, measuredOn: "2026-12-20", providerId: provider };
    expect(inrEntrySchema.parse({ ...base, inr: "2,4", dose: " 1 cp le soir ", nextInrOn: "2027-01-03" }))
      .toEqual({ ...base, inr: 2.4, dose: "1 cp le soir", nextInrOn: "2027-01-03" });
    expect(inrEntrySchema.parse({ ...base, inr: "3.15", dose: "", nextInrOn: "" })).toEqual({ ...base, inr: 3.15, dose: null, nextInrOn: null });
    expect(issues(inrEntrySchema.safeParse({ ...base, inr: "" }))).toEqual(["inr:required"]);
    expect(issues(inrEntrySchema.safeParse({ ...base, inr: "24" }))).toEqual(["inr:outOfRange"]);
    expect(issues(inrEntrySchema.safeParse({ ...base, inr: "2.345" }))).toEqual(["inr:outOfRange"]);
    expect(issues(inrEntrySchema.safeParse({ ...base, inr: "2", nextInrOn: "2026-12-19" }))).toEqual(["nextInrOn:nextBeforeMeasured"]);
  });
});
