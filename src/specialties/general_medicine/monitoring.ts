import { addDays, addMonths } from "@/lib/dates";
import type { ChronicProgram } from "@/features/clinical-core/model";
import type { CheckCode } from "./codes";

/**
 * Scheduled checks of a chronic follow-up plan. The clinician picks each check and its interval; the software only
 * suggests which checks usually belong to a programme and computes the next date from the last one done. It never
 * proposes an interval: guideline rhythms differ and stay the clinician's decision.
 */

/** Checks usually followed in each programme, offered first. Any check can be added to any plan. */
export const USUAL_CHECKS: Record<ChronicProgram, CheckCode[]> = {
  hypertension: ["creatinine_egfr", "potassium", "lipid_panel", "fasting_glucose", "urine_albumin", "ecg", "eye_exam"],
  type2_diabetes: ["hba1c", "foot_exam", "eye_exam", "creatinine_egfr", "urine_albumin", "lipid_panel"],
  asthma_copd: ["spirometry", "peak_flow", "inhaler_technique", "influenza_vaccine", "pneumococcal_vaccine"],
  dyslipidemia: ["lipid_panel", "liver_enzymes"],
  thyroid: ["tsh", "free_t4"],
  // Followed through the INR log of the plan (follow-up.ts), not as a scheduled check.
  anticoagulation: [],
  other: [],
};

/** A check becomes "due soon" this many days before its date. */
export const DUE_SOON_DAYS = 30;

export type CheckState = "late" | "due_soon" | "ok";

/** Next date of a check: its interval after the last valid record, or its start when never done. */
export function nextDueDate(startedOn: string, intervalMonths: number, lastDoneOn: string | null) {
  return lastDoneOn ? addMonths(lastDoneOn, intervalMonths) : startedOn;
}

export function checkState(dueOn: string, today: string): CheckState {
  if (dueOn < today) return "late";
  return dueOn <= addDays(today, DUE_SOON_DAYS) ? "due_soon" : "ok";
}

/** The most recent valid record of a check (records entered in error do not count). */
export function lastDone(records: Array<{ doneOn: string; enteredInError: boolean }>) {
  return records.filter((record) => !record.enteredInError).map((record) => record.doneOn).sort().at(-1) ?? null;
}
