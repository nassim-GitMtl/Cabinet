import type { ChronicProgram } from "@/features/clinical-core/model";
import { addDays } from "@/lib/dates";
import type { EducationTopic } from "./codes";

/**
 * Diabetes education and Ramadan fasting plans. The software dates Ramadan from the Umm al-Qura calendar (the official
 * start in Algeria follows the sighting of the moon and can differ by a day), lists the topics already covered, and
 * keeps the plan the practitioner decided. It computes no fasting risk and proposes no treatment change.
 */

/** Plans whose card shows the education and Ramadan sections even before anything is recorded. */
export const DIABETES_PROGRAMS: readonly ChronicProgram[] = ["type2_diabetes"];
/** Days before Ramadan from which a diabetes plan without a fasting plan is flagged in the visit. */
export const RAMADAN_NOTICE_DAYS = 60;

const hijriFormat = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
  year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC",
});

/** The Umm al-Qura date of a date-only string. */
export function hijriDate(date: string): { year: number; month: number; day: number } {
  const parts = hijriFormat.formatToParts(new Date(`${date}T12:00:00Z`));
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day") };
}

export type RamadanPeriod = { year: number; startsOn: string; endsOn: string; ongoing: boolean };

/** The Ramadan in progress on `today`, or the next one, with its first and last days. */
export function currentOrNextRamadan(today: string): RamadanPeriod {
  let start = today;
  if (hijriDate(today).month === 9) {
    while (hijriDate(addDays(start, -1)).month === 9) start = addDays(start, -1);
  } else {
    for (let i = 0; i < 400 && !(hijriDate(start).month === 9 && hijriDate(start).day === 1); i++) start = addDays(start, 1);
  }
  let end = start;
  while (hijriDate(addDays(end, 1)).month === 9) end = addDays(end, 1);
  return { year: hijriDate(start).year, startsOn: start, endsOn: end, ongoing: start <= today && today <= end };
}

/** The Ramadan years a plan can be made for on `today`: the current or next one, and the one after. */
export function plannableRamadanYears(today: string): number[] {
  const { year } = currentOrNextRamadan(today);
  return [year, year + 1];
}

/** Whether a diabetes plan should be reminded that the coming Ramadan has no fasting plan. */
export function ramadanPlanDue(period: RamadanPeriod, today: string, hasPlan: boolean) {
  return !hasPlan && (period.ongoing || addDays(today, RAMADAN_NOTICE_DAYS) >= period.startsOn);
}

/** Topics covered by the valid sessions, in the order of the list ("other" topics are free text and not counted). */
export function coveredTopics(sessions: ReadonlyArray<{ topics: readonly EducationTopic[]; enteredInError: boolean }>, all: readonly EducationTopic[]) {
  const covered = new Set(sessions.filter((session) => !session.enteredInError).flatMap((session) => session.topics));
  return all.filter((topic) => topic !== "other" && covered.has(topic));
}

/**
 * The plan in force for each Ramadan: the latest valid one recorded for that year (plans arrive newest first). Others of
 * the same year are replaced.
 */
export function plansInForce<T extends { id: string; hijriYear: number; enteredInError: boolean }>(plans: readonly T[]) {
  const inForce = new Map<number, string>();
  for (const plan of plans) if (!plan.enteredInError && !inForce.has(plan.hijriYear)) inForce.set(plan.hijriYear, plan.id);
  return inForce;
}
