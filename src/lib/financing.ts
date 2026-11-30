import { addMonths } from "./dates";
import { currencyExponent } from "./money";

/**
 * Treatment financing offered by the clinic itself: a deposit, then monthly payments, never more than the accepted
 * estimate. No fee or interest is added: any financing charge must first be validated against local rules.
 */
export type FinancingRules = {
  /** Minimum first payment, as a percentage of the estimate total, when the total is spread over several payments. */
  minDepositPercent: number;
  /** The last payment falls at most this many months after today. */
  maxMonths: number;
};

export const FINANCING_LIMITS = { minDepositPercent: { min: 0, max: 90 }, maxMonths: { min: 1, max: 24 } } as const;
export const DEFAULT_FINANCING_RULES: FinancingRules = { minDepositPercent: 0, maxMonths: 12 };
/** Durations offered side by side, filtered by the clinic's longest duration. */
export const FINANCING_MONTHS = [3, 6, 10, 12, 18, 24] as const;

const clampInt = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : fallback;

/** Stored settings (possibly absent or older) → valid rules. */
export function normalizeFinancingRules(raw?: Partial<FinancingRules> | null): FinancingRules {
  return {
    minDepositPercent: clampInt(raw?.minDepositPercent, FINANCING_LIMITS.minDepositPercent.min, FINANCING_LIMITS.minDepositPercent.max, DEFAULT_FINANCING_RULES.minDepositPercent),
    maxMonths: clampInt(raw?.maxMonths, FINANCING_LIMITS.maxMonths.min, FINANCING_LIMITS.maxMonths.max, DEFAULT_FINANCING_RULES.maxMonths),
  };
}

/** Smallest deposit allowed by the rules, in minor units (rounded up, never above the total). */
export const minimumDeposit = (totalMinor: number, rules: FinancingRules) =>
  Math.min(totalMinor, Math.ceil((totalMinor * rules.minDepositPercent) / 100));

export type FinancingOption = {
  /** "full", or the number of monthly payments after the deposit. */
  months: number | "full";
  depositMinor: number;
  monthlyMinor: number;
  installments: Array<{ dueDate: string; amountMinor: number }>;
  lastDueDate: string;
};

/**
 * Pay in full today, or a deposit today then N equal monthly payments, for every offered N within the rules. Amounts
 * are whole currency units (dinars), the remainder goes on the first monthly payment, and every option adds up to
 * exactly `totalMinor`. Without a minimum deposit, the first monthly payment is due today.
 */
export function financingOptions(totalMinor: number, currency: string, rules: FinancingRules, today: string): FinancingOption[] {
  const options: FinancingOption[] = [{ months: "full", depositMinor: totalMinor, monthlyMinor: 0, installments: [{ dueDate: today, amountMinor: totalMinor }], lastDueDate: today }];
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) return options;
  const unit = 10 ** currencyExponent(currency);
  const minDeposit = minimumDeposit(totalMinor, rules);
  // Round the deposit up to a whole unit, without going over the total.
  const deposit = Math.min(totalMinor, Math.ceil(minDeposit / unit) * unit);
  for (const months of FINANCING_MONTHS) {
    if (months > rules.maxMonths) continue;
    const rest = totalMinor - deposit;
    const monthly = Math.floor(rest / months / unit) * unit;
    if (monthly <= 0) continue;
    const amounts = Array.from({ length: months }, () => monthly);
    amounts[0]! += rest - monthly * months;
    // With a deposit, monthly payments start next month; without one, the first is due today.
    const offset = deposit > 0 ? 1 : 0;
    const installments = [
      ...(deposit > 0 ? [{ dueDate: today, amountMinor: deposit }] : []),
      ...amounts.map((amountMinor, index) => ({ dueDate: addMonths(today, index + offset), amountMinor })),
    ];
    options.push({ months, depositMinor: deposit, monthlyMinor: monthly, installments, lastDueDate: installments.at(-1)!.dueDate });
  }
  return options;
}

/** Why a schedule breaks the clinic's rules, or null. Single payments are always allowed. */
export function financingRuleViolation(
  installments: Array<{ dueDate: string; amountMinor: number }>,
  totalMinor: number,
  rules: FinancingRules,
  today: string,
): "depositTooLow" | "tooLong" | null {
  if (installments.length <= 1) return null;
  const sorted = [...installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (sorted[0]!.amountMinor < minimumDeposit(totalMinor, rules)) return "depositTooLow";
  if (sorted.at(-1)!.dueDate > addMonths(today, rules.maxMonths)) return "tooLong";
  return null;
}
