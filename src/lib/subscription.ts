import { todayInZone } from "./dates";
import { trialState, type TrialState } from "./trial";

export const SUBSCRIPTION_ACCESS_STATUSES = ["active", "suspended", "revoked"] as const;
export type SubscriptionAccessStatus = (typeof SUBSCRIPTION_ACCESS_STATUSES)[number];

export type SubscriptionState = {
  access: SubscriptionAccessStatus;
  startsOn: string | null;
  paidUntil: string | null;
  trial: TrialState;
  /** True for a paid clinic; legacy paid clinics may still have no explicit period. */
  paid: boolean;
  /** Paid period ended before the current clinic-local date. */
  expired: boolean;
  /** Calendar days through the inclusive paid-through date; 0 means today is the last paid day. */
  daysLeft: number | null;
  readOnly: boolean;
  revoked: boolean;
};

const DAY_MS = 86_400_000;

function dateIndex(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year!, month! - 1, day!) / DAY_MS;
}

export function subscriptionState(input: {
  access?: SubscriptionAccessStatus | null;
  startsOn?: string | null;
  paidUntil?: string | null;
  trialEndsAt?: Date | string | null;
  timeZone?: string;
  now?: Date;
}): SubscriptionState {
  const access = input.access ?? "active";
  const trial = trialState(input.trialEndsAt, input.now);
  const paid = !trial.onTrial;
  const today = todayInZone(input.timeZone ?? "Africa/Algiers", input.now);
  const daysLeft = paid && input.paidUntil ? dateIndex(input.paidUntil) - dateIndex(today) : null;
  const expired = daysLeft !== null && daysLeft < 0;
  return {
    access,
    startsOn: input.startsOn ?? null,
    paidUntil: input.paidUntil ?? null,
    trial,
    paid,
    expired,
    daysLeft,
    readOnly: access === "suspended" || trial.expired || expired,
    revoked: access === "revoked",
  };
}

/** Renewal notice appears at 15 days; the final 3 days use the urgent treatment. */
export function renewalNoticeLevel(state: SubscriptionState): "none" | "upcoming" | "urgent" | "expired" {
  if (!state.paid || !state.paidUntil || state.revoked || state.access === "suspended") return "none";
  if (state.expired) return "expired";
  if (state.daysLeft !== null && state.daysLeft <= 3) return "urgent";
  if (state.daysLeft !== null && state.daysLeft <= 15) return "upcoming";
  return "none";
}

