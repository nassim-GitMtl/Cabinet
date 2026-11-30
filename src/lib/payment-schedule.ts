import { addDays } from "./dates";

export type ScheduleInstallmentState = {
  dueDate: string;
  amountMinor: number;
  paidMinor: number;
  remainingMinor: number;
};

export type PaymentScheduleSummary = {
  status: "settled" | "overdue" | "dueToday" | "onTrack";
  paidMinor: number;
  remainingMinor: number;
  overdueMinor: number;
  overdueCount: number;
  oldestDaysOverdue: number;
  nextDueDate: string | null;
};

/** Exact calendar-day distance for date-only ISO strings, with no timezone conversion. */
export function dateOnlyDaysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty!, tm! - 1, td!) - Date.UTC(fy!, fm! - 1, fd!)) / 86_400_000);
}

/**
 * Derives operational state from immutable installments and real posted
 * receipts. It is deliberately not persisted, so a receipt or refund changes
 * the state without a second mutable source of truth.
 */
export function summarizePaymentSchedule(installments: readonly ScheduleInstallmentState[], today: string): PaymentScheduleSummary {
  const open = installments.filter((item) => item.remainingMinor > 0);
  const overdue = open.filter((item) => item.dueDate < today);
  const dueToday = open.some((item) => item.dueDate === today);
  const paidMinor = installments.reduce((sum, item) => sum + Math.max(0, item.paidMinor), 0);
  const remainingMinor = open.reduce((sum, item) => sum + item.remainingMinor, 0);
  const overdueMinor = overdue.reduce((sum, item) => sum + item.remainingMinor, 0);
  const nextDueDate = open.map((item) => item.dueDate).sort()[0] ?? null;
  return {
    status: remainingMinor === 0 ? "settled" : overdue.length ? "overdue" : dueToday ? "dueToday" : "onTrack",
    paidMinor,
    remainingMinor,
    overdueMinor,
    overdueCount: overdue.length,
    oldestDaysOverdue: overdue.length ? Math.max(...overdue.map((item) => dateOnlyDaysBetween(item.dueDate, today))) : 0,
    nextDueDate,
  };
}

/** A practical default that staff may change before recording the promise. */
export const suggestedPromiseDate = (today: string) => addDays(today, 7);
