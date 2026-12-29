import type { ScreeningCode } from "./codes";
import { checkState, type CheckState } from "./monitoring";

/**
 * Preventive history and medication reviews. The file keeps the last date of each screening and counts the current
 * treatments; it proposes no screening schedule (that waits for the official calendar) and no treatment change.
 */

/**
 * Five or more medicines taken together: the usual definition of polypharmacy. Shown with its source; it flags a review,
 * the review itself stays the practitioner's.
 */
export const POLYPHARMACY_THRESHOLD = 5;
export const POLYPHARMACY_SOURCE = "World Health Organization. Medication Safety in Polypharmacy. Geneva: WHO; 2019 (WHO/UHC/SDS/2019.11).";
/** How far back a screening may be dated: older is a typing mistake. */
export const SCREENING_PAST_YEARS = 40;

export type ScreeningLike = { code: ScreeningCode; customLabel: string | null; doneOn: string; enteredInError: boolean };

/** One line per test, "other" tests by their label: the latest valid record and how many valid records there are. */
export function lastScreenings<T extends ScreeningLike>(records: readonly T[]): Array<{ key: string; last: T; count: number }> {
  const byKey = new Map<string, { key: string; last: T; count: number }>();
  for (const record of records) {
    if (record.enteredInError) continue;
    const key = record.code === "other" ? `other:${(record.customLabel ?? "").trim().toLocaleLowerCase()}` : record.code;
    const current = byKey.get(key);
    if (!current) byKey.set(key, { key, last: record, count: 1 });
    else {
      current.count += 1;
      if (record.doneOn > current.last.doneOn) current.last = record;
    }
  }
  return [...byKey.values()];
}

/**
 * Whether the visit should mention a medication review: only from the polypharmacy threshold, when no review was ever
 * noted, or when the next review date the practitioner chose is late or within the month.
 */
export function medicationReviewDue(medicineCount: number, nextReviewOn: string | null, reviewed: boolean, today: string):
  { due: false } | { due: true; state: CheckState | "never" } {
  if (medicineCount < POLYPHARMACY_THRESHOLD) return { due: false };
  if (!reviewed) return { due: true, state: "never" };
  if (!nextReviewOn) return { due: false };
  const state = checkState(nextReviewOn, today);
  return state === "ok" ? { due: false } : { due: true, state };
}
