import { z } from "zod";
import { parseDateOnly } from "@/lib/dates";
import { CHECK_CODES, MAX_INTERVAL_MONTHS, MIN_INTERVAL_MONTHS } from "../codes";

/** Input contracts of the scheduled checks. Values arrive as strings from forms: "" means not given. */

const E = "specialtyModules.general_medicine.monitoring.errors";

const dateOnly = z.string().trim().transform((value, ctx) => {
  const parsed = parseDateOnly(value);
  if (!parsed) ctx.addIssue({ code: "custom", message: "invalidDate" });
  return parsed ?? value;
});

/** Months between two checks, chosen by the clinician: there is no default value. */
const intervalMonths = z.string().trim().transform((value, ctx) => {
  const months = Number(value);
  if (!value || !Number.isInteger(months) || months < MIN_INTERVAL_MONTHS || months > MAX_INTERVAL_MONTHS) {
    ctx.addIssue({ code: "custom", message: value ? `${E}.invalidInterval` : "required" });
    return z.NEVER;
  }
  return months;
});

export const monitoringCheckSchema = z.object({
  carePlanId: z.uuid("required"),
  code: z.enum(CHECK_CODES, "required"),
  customLabel: z.string().trim().max(120, "tooLong").optional().transform((value) => value || null),
  intervalMonths,
  startedOn: dateOnly,
  providerId: z.uuid("required"),
}).superRefine((value, ctx) => {
  if (value.code === "other" && !value.customLabel) ctx.addIssue({ code: "custom", path: ["customLabel"], message: "required" });
}).transform((value) => ({ ...value, customLabel: value.code === "other" ? value.customLabel : null }));

export const monitoringIntervalSchema = z.object({ intervalMonths });

export const monitoringRecordSchema = z.object({
  doneOn: dateOnly,
  result: z.string().trim().max(500, "tooLong").optional().transform((value) => value || null),
  providerId: z.uuid("required"),
});

export const monitoringErrorSchema = z.object({
  reason: z.string().trim().min(1, "required").max(500, "tooLong"),
});

export type MonitoringCheckInput = z.infer<typeof monitoringCheckSchema>;
export type MonitoringRecordInput = z.infer<typeof monitoringRecordSchema>;
