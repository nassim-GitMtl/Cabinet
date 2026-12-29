import type { ChronicProgram } from "@/features/clinical-core/model";
import { ANALYTES, formatResultNumber, type AnalyteCode } from "@/features/diagnostics/model";
import { addMonths } from "@/lib/dates";
import type { CheckCode, HomeBpPeriod, TargetMeasure } from "./codes";

/**
 * Targets, home blood-pressure series and the INR log of chronic follow-up plans. The clinician sets every target and
 * every next INR date; the software only compares the last value with the target and averages a home series. It never
 * proposes a target value or a dose.
 */

export type TargetRule =
  | { kind: "bp" }
  | { kind: "range"; unit: string; min: number; max: number; analyte?: AnalyteCode };

/** Plausible limits catch typing mistakes (70 for 7,0 %); they are not clinical advice. */
export const TARGET_RULES: Record<TargetMeasure, TargetRule> = {
  office_bp: { kind: "bp" },
  home_bp: { kind: "bp" },
  hba1c: { kind: "range", unit: ANALYTES.hba1c, min: 4, max: 15, analyte: "hba1c" },
  fasting_glucose: { kind: "range", unit: ANALYTES.glucose_fasting, min: 0.5, max: 4, analyte: "glucose_fasting" },
  ldl: { kind: "range", unit: ANALYTES.ldl, min: 0.2, max: 4, analyte: "ldl" },
  tsh: { kind: "range", unit: ANALYTES.tsh, min: 0.01, max: 20, analyte: "tsh" },
  weight: { kind: "range", unit: "kg", min: 2, max: 300 },
  inr: { kind: "range", unit: ANALYTES.inr, min: 1, max: 5 },
};

export const BP_TARGET_LIMITS = { systolic: { min: 90, max: 200 }, diastolic: { min: 50, max: 120 } } as const;
export const HOME_BP_LIMITS = { systolic: { min: 50, max: 300 }, diastolic: { min: 20, max: 200 }, pulse: { min: 20, max: 250 } } as const;
export const INR_LIMITS = { min: 0.5, max: 20 } as const;

/** Targets usually set in each programme, offered first. Any target can be set on any plan. */
export const USUAL_TARGETS: Record<ChronicProgram, TargetMeasure[]> = {
  hypertension: ["office_bp", "home_bp"],
  type2_diabetes: ["hba1c", "office_bp", "ldl"],
  asthma_copd: [],
  dyslipidemia: ["ldl"],
  thyroid: ["tsh"],
  anticoagulation: ["inr"],
  other: [],
};

/** Scheduled checks whose short result can stand for a measure, when it is typed as a plain number ("7,2 %"). */
export const CHECK_FOR_MEASURE: Partial<Record<TargetMeasure, CheckCode>> = {
  hba1c: "hba1c", fasting_glucose: "fasting_glucose", tsh: "tsh", inr: "inr",
};

/**
 * The number in a check's short result, only when the result is that number alone, with the measure's unit or none:
 * "7,2 %", "7.2", "1,05 g/L". Anything else ("7,2 % à jeun", "normal", "< 0,01") is text and stays unread.
 */
export function parseCheckResult(text: string | null, unit: string): number | null {
  if (!text) return null;
  const match = /^\s*(\d{1,3}(?:[.,]\d{1,3})?)\s*(\S*)\s*$/.exec(text);
  if (!match) return null;
  if (match[2] && match[2].toLowerCase() !== unit.toLowerCase().replace(/\s+/g, "")) return null;
  return Number(match[1]!.replace(",", "."));
}

/** Plans whose card shows the INR log even before an INR target or entry exists. */
export const INR_PROGRAMS: readonly ChronicProgram[] = ["anticoagulation"];
/** Plans whose card shows the exacerbation log even before one is recorded. */
export const EXACERBATION_PROGRAMS: readonly ChronicProgram[] = ["asthma_copd"];
/** Exacerbations are counted over the last twelve months, the period follow-up reviews look at. */
export const EXACERBATION_WINDOW_MONTHS = 12;

/**
 * Valid exacerbations that started within the last twelve months (today included), and how many of them needed oral
 * corticosteroids, an emergency visit or a hospital stay.
 */
export function recentExacerbations(
  entries: ReadonlyArray<{ startedOn: string; enteredInError: boolean; oralCorticosteroids: boolean; emergencyVisit: boolean; hospitalised: boolean }>,
  today: string,
) {
  const from = addMonths(today, -EXACERBATION_WINDOW_MONTHS);
  const recent = entries.filter((entry) => !entry.enteredInError && entry.startedOn > from && entry.startedOn <= today);
  return {
    count: recent.length,
    oralCorticosteroids: recent.filter((entry) => entry.oralCorticosteroids).length,
    emergencyOrHospital: recent.filter((entry) => entry.emergencyVisit || entry.hospitalised).length,
  };
}

/** The home blood-pressure card is shown to a patient with one of these plans, a home target or a series. */
export const HOME_BP_PROGRAMS: readonly ChronicProgram[] = ["hypertension"];

export type TargetBounds = { low: number | null; high: number | null; diastolicHigh: number | null };
export type MeasuredValue = {
  value: number;
  /** Diastolic pressure of a blood pressure. */
  secondary: number | null;
  unit: string | null;
  on: string;
  source: "vital" | "home_series" | "lab" | "inr_log" | "check";
};
export type TargetState = "in_target" | "above" | "below" | "not_comparable";

const sameUnit = (a: string | null, b: string | null) =>
  (a ?? "").toLowerCase().replace(/\s+/g, "") === (b ?? "").toLowerCase().replace(/\s+/g, "");

/**
 * How the last value stands against the target. Blood pressure targets are upper limits written "< 140/90": reaching
 * either limit is above. Ranges include their limits. A value in another unit is shown but not compared.
 */
export function compareToTarget(measure: TargetMeasure, bounds: TargetBounds, measured: MeasuredValue | null): TargetState | null {
  if (!measured) return null;
  const rule = TARGET_RULES[measure];
  if (rule.kind === "bp") {
    if (bounds.high === null || bounds.diastolicHigh === null || measured.secondary === null) return "not_comparable";
    return measured.value >= bounds.high || measured.secondary >= bounds.diastolicHigh ? "above" : "in_target";
  }
  if (!sameUnit(measured.unit, rule.unit)) return "not_comparable";
  if (bounds.low !== null && measured.value < bounds.low) return "below";
  if (bounds.high !== null && measured.value > bounds.high) return "above";
  return "in_target";
}

export type HomeBpReading = { measuredOn: string; period: HomeBpPeriod; systolic: number; diastolic: number; pulse: number | null };
export type HomeBpSummary = { systolic: number; diastolic: number; pulse: number | null; count: number; from: string; to: string };

/** Mean of a home series, rounded to whole mmHg (and beats per minute) as it is read and compared. */
export function seriesMean(readings: HomeBpReading[]): HomeBpSummary | null {
  if (!readings.length) return null;
  const mean = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  const pulses = readings.map((reading) => reading.pulse).filter((pulse): pulse is number => pulse !== null);
  const dates = readings.map((reading) => reading.measuredOn).sort();
  return {
    systolic: mean(readings.map((reading) => reading.systolic)),
    diastolic: mean(readings.map((reading) => reading.diastolic)),
    pulse: pulses.length ? mean(pulses) : null,
    count: readings.length,
    from: dates[0]!,
    to: dates.at(-1)!,
  };
}

/** Where an INR stands against the range in force when it was recorded; null without a range. */
export function inrAgainstRange(inr: number, low: number | null, high: number | null): TargetState | null {
  if (low === null && high === null) return null;
  return compareToTarget("inr", { low, high, diastolicHigh: null }, { value: inr, secondary: null, unit: ANALYTES.inr, on: "", source: "inr_log" });
}

/** "< 140/90 mmHg", "2 – 3", "≤ 7 %", "≥ 1,5 g/L": numbers in the interface language, Latin digits. */
export function formatTarget(measure: TargetMeasure, bounds: TargetBounds, locale: string) {
  const rule = TARGET_RULES[measure];
  const f = (value: number) => formatResultNumber(value, locale);
  if (rule.kind === "bp") return `< ${bounds.high ?? "–"}/${bounds.diastolicHigh ?? "–"} mmHg`;
  const unit = rule.unit ? ` ${rule.unit}` : "";
  if (bounds.low !== null && bounds.high !== null) return `${f(bounds.low)} – ${f(bounds.high)}${unit}`;
  if (bounds.high !== null) return `≤ ${f(bounds.high)}${unit}`;
  return `≥ ${f(bounds.low ?? 0)}${unit}`;
}

/** A measured value as read: "152/94 mmHg", "7,2 %", "2,4". */
export function formatMeasured(measured: Pick<MeasuredValue, "value" | "secondary" | "unit">, locale: string) {
  const unit = measured.unit ? ` ${measured.unit}` : "";
  if (measured.secondary !== null) return `${measured.value}/${measured.secondary}${unit}`;
  return `${formatResultNumber(measured.value, locale)}${unit}`;
}
