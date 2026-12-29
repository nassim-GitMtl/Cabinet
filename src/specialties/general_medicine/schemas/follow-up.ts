import { z } from "zod";
import { parseNumber } from "@/features/diagnostics/model";
import { parseDateOnly } from "@/lib/dates";
import {
  EDUCATION_TOPICS, EXACERBATION_SEVERITIES, HOME_BP_PERIODS, MAX_HOME_BP_READINGS, RAMADAN_DECISIONS, RAMADAN_RISK_CATEGORIES,
  SCREENING_CODES, TARGET_MEASURES, type TargetMeasure,
} from "../codes";
import { BP_TARGET_LIMITS, HOME_BP_LIMITS, INR_LIMITS, TARGET_RULES } from "../follow-up";

/** Input contracts of targets, home blood-pressure series and INR entries. Form values arrive as strings. */

const E = "specialtyModules.general_medicine.followUp.errors";

const dateOnly = z.string().trim().transform((value, ctx) => {
  const parsed = parseDateOnly(value);
  if (!parsed) ctx.addIssue({ code: "custom", message: value ? "invalidDate" : "required" });
  return parsed ?? value;
});

const optionalDate = z.string().trim().optional().transform((value, ctx) => {
  if (!value) return null;
  const parsed = parseDateOnly(value);
  if (!parsed) ctx.addIssue({ code: "custom", message: "invalidDate" });
  return parsed ?? value;
});

/** "4,5" and "4.5" are the same number; blank is null; anything else is an error. */
const decimal = z.string().trim().optional().transform((value, ctx) => {
  const parsed = parseNumber(value ?? "");
  if (Number.isNaN(parsed)) {
    ctx.addIssue({ code: "custom", message: `${E}.invalidNumber` });
    return z.NEVER;
  }
  return parsed;
});

const inRange = (value: number, limits: { min: number; max: number }) => value >= limits.min && value <= limits.max;
const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-9;

export const targetSchema = z.object({
  carePlanId: z.uuid("required"),
  measure: z.enum(TARGET_MEASURES, "required"),
  low: decimal,
  high: decimal,
  systolicHigh: decimal,
  diastolicHigh: decimal,
  providerId: z.uuid("required"),
}).superRefine((value, ctx) => {
  const rule = TARGET_RULES[value.measure];
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (rule.kind === "bp") {
    const { systolicHigh: sys, diastolicHigh: dia } = value;
    if (sys === null) issue("systolicHigh", "required");
    else if (!Number.isInteger(sys) || !inRange(sys, BP_TARGET_LIMITS.systolic)) issue("systolicHigh", `${E}.outOfRange`);
    if (dia === null) issue("diastolicHigh", "required");
    else if (!Number.isInteger(dia) || !inRange(dia, BP_TARGET_LIMITS.diastolic)) issue("diastolicHigh", `${E}.outOfRange`);
    if (sys !== null && dia !== null && sys <= dia) issue("diastolicHigh", `${E}.diastolicAboveSystolic`);
    return;
  }
  if (value.low === null && value.high === null) issue("high", `${E}.oneLimit`);
  for (const key of ["low", "high"] as const) {
    const limit = value[key];
    if (limit !== null && (!inRange(limit, rule) || !twoDecimals(limit))) issue(key, `${E}.outOfRange`);
  }
  if (value.low !== null && value.high !== null && value.low >= value.high) issue("high", `${E}.lowAboveHigh`);
}).transform((value) => {
  const bp = TARGET_RULES[value.measure].kind === "bp";
  return {
    carePlanId: value.carePlanId,
    measure: value.measure as TargetMeasure,
    low: bp ? null : value.low,
    high: bp ? value.systolicHigh : value.high,
    diastolicHigh: bp ? value.diastolicHigh : null,
    providerId: value.providerId,
  };
});

const reading = z.object({
  measuredOn: z.string().trim(),
  period: z.string().trim(),
  systolic: z.string().trim(),
  diastolic: z.string().trim(),
  pulse: z.string().trim(),
}).partial();

/** One typed row: every field checked, the errors keyed by the row's position on screen ("readings.3.systolic"). */
function parseReading(row: z.infer<typeof reading>, index: number, ctx: z.RefinementCtx) {
  // Inside the "readings" field: the path continues from it.
  const issue = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [index, field], message });
  const whole = (text: string | undefined, field: string, limits: { min: number; max: number }, required: boolean) => {
    if (!text) {
      if (required) issue(field, "required");
      return null;
    }
    const value = Number(text);
    if (!/^\d+$/.test(text) || !inRange(value, limits)) {
      issue(field, `${E}.outOfRange`);
      return null;
    }
    return value;
  };
  const measuredOn = parseDateOnly(row.measuredOn ?? "");
  if (!measuredOn) issue("measuredOn", row.measuredOn ? "invalidDate" : "required");
  const period = HOME_BP_PERIODS.find((value) => value === row.period);
  if (!period) issue("period", "required");
  const systolic = whole(row.systolic, "systolic", HOME_BP_LIMITS.systolic, true);
  const diastolic = whole(row.diastolic, "diastolic", HOME_BP_LIMITS.diastolic, true);
  const pulse = whole(row.pulse, "pulse", HOME_BP_LIMITS.pulse, false);
  if (systolic !== null && diastolic !== null && systolic <= diastolic) issue("diastolic", `${E}.diastolicAboveSystolic`);
  if (!measuredOn || !period || systolic === null || diastolic === null) return null;
  return { measuredOn, period, systolic, diastolic, pulse };
}

export const homeBpSeriesSchema = z.object({
  readings: z.string().transform((text, ctx) => {
    let rows: unknown;
    try { rows = JSON.parse(text); } catch { rows = null; }
    const parsed = z.array(reading).max(MAX_HOME_BP_READINGS * 2).safeParse(rows);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: `${E}.noReadings` });
      return z.NEVER;
    }
    // A row with no pressure and no pulse typed is an empty line of the form, not a reading.
    const typed = parsed.data.map((row, index) => ({ row, index })).filter(({ row }) => row.systolic || row.diastolic || row.pulse);
    if (!typed.length) ctx.addIssue({ code: "custom", message: `${E}.noReadings` });
    if (typed.length > MAX_HOME_BP_READINGS) ctx.addIssue({ code: "custom", message: `${E}.tooManyReadings` });
    const readings = typed.map(({ row, index }) => parseReading(row, index, ctx));
    return readings.every((value) => value !== null) ? readings.filter((value) => value !== null) : z.NEVER;
  }),
  note: z.string().trim().max(500, "tooLong").optional().transform((value) => value || null),
  providerId: z.uuid("required"),
});

export const inrEntrySchema = z.object({
  carePlanId: z.uuid("required"),
  measuredOn: dateOnly,
  inr: decimal,
  dose: z.string().trim().max(300, "tooLong").optional().transform((value) => value || null),
  nextInrOn: optionalDate,
  providerId: z.uuid("required"),
}).superRefine((value, ctx) => {
  if (value.inr === null) ctx.addIssue({ code: "custom", path: ["inr"], message: "required" });
  else if (!inRange(value.inr, INR_LIMITS) || !twoDecimals(value.inr)) ctx.addIssue({ code: "custom", path: ["inr"], message: `${E}.outOfRange` });
  if (value.nextInrOn && value.nextInrOn < value.measuredOn) {
    ctx.addIssue({ code: "custom", path: ["nextInrOn"], message: `${E}.nextBeforeMeasured` });
  }
}).transform((value) => ({ ...value, inr: value.inr as number }));

/** A ticked checkbox sends "on"; an unticked one sends nothing. */
const flag = z.string().optional().transform((value) => value === "on");
const optionalText = (max: number) => z.string().trim().max(max, "tooLong").optional().transform((value) => value || null);

export const exacerbationSchema = z.object({
  carePlanId: z.uuid("required"),
  startedOn: dateOnly,
  severity: z.enum(EXACERBATION_SEVERITIES, "required"),
  triggers: optionalText(300),
  treatment: optionalText(500),
  oralCorticosteroids: flag,
  emergencyVisit: flag,
  hospitalised: flag,
  providerId: z.uuid("required"),
});

/** Each topic is its own checkbox, `topic_<code>`: a form sends repeated names as one value. */
export const educationSessionSchema = z.preprocess((raw) => {
  const values = (raw ?? {}) as Record<string, unknown>;
  return { ...values, topics: EDUCATION_TOPICS.filter((topic) => values[`topic_${topic}`] === "on") };
}, z.object({
  carePlanId: z.uuid("required"),
  givenOn: dateOnly,
  topics: z.array(z.enum(EDUCATION_TOPICS)).min(1, `${E}.noTopic`),
  otherTopic: optionalText(120),
  note: optionalText(500),
  providerId: z.uuid("required"),
}).superRefine((value, ctx) => {
  if (value.topics.includes("other") && !value.otherTopic) ctx.addIssue({ code: "custom", path: ["otherTopic"], message: "required" });
}).transform((value) => ({ ...value, otherTopic: value.topics.includes("other") ? value.otherTopic : null })));

export const ramadanPlanSchema = z.object({
  carePlanId: z.uuid("required"),
  hijriYear: z.string().regex(/^\d{4}$/, "required").transform(Number),
  discussedOn: dateOnly,
  riskCategory: z.enum(RAMADAN_RISK_CATEGORIES, "required"),
  riskSource: z.string().trim().min(1, "required").max(300, "tooLong"),
  decision: z.enum(RAMADAN_DECISIONS, "required"),
  treatmentChanges: optionalText(1000),
  monitoring: optionalText(500),
  breakFast: optionalText(500),
  providerId: z.uuid("required"),
});

export const screeningRecordSchema = z.object({
  code: z.enum(SCREENING_CODES, "required"),
  customLabel: optionalText(120),
  doneOn: dateOnly,
  approximate: flag,
  result: optionalText(300),
  providerId: z.uuid("required"),
}).superRefine((value, ctx) => {
  if (value.code === "other" && !value.customLabel) ctx.addIssue({ code: "custom", path: ["customLabel"], message: "required" });
}).transform((value) => ({ ...value, customLabel: value.code === "other" ? value.customLabel : null }));

export const medicationReviewSchema = z.object({
  reviewedOn: dateOnly,
  changes: optionalText(1000),
  nextReviewOn: optionalDate,
  providerId: z.uuid("required"),
}).superRefine((value, ctx) => {
  if (value.nextReviewOn && value.nextReviewOn <= value.reviewedOn) {
    ctx.addIssue({ code: "custom", path: ["nextReviewOn"], message: `${E}.nextBeforeReview` });
  }
});

export type TargetInput = z.infer<typeof targetSchema>;
export type HomeBpSeriesInput = z.infer<typeof homeBpSeriesSchema>;
export type InrEntryInput = z.infer<typeof inrEntrySchema>;
export type ExacerbationInput = z.infer<typeof exacerbationSchema>;
export type EducationSessionInput = z.infer<typeof educationSessionSchema>;
export type RamadanPlanInput = z.infer<typeof ramadanPlanSchema>;
export type ScreeningRecordInput = z.infer<typeof screeningRecordSchema>;
export type MedicationReviewInput = z.infer<typeof medicationReviewSchema>;
