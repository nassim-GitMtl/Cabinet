/** Correspondent directory and patient referrals: vocabulary and rules shared by the server, the screens and tests. */

export const CORRESPONDENT_KINDS = ["doctor", "hospital", "laboratory", "imaging_centre", "other"] as const;
export type CorrespondentKind = (typeof CORRESPONDENT_KINDS)[number];

export const REFERRAL_DIRECTIONS = ["outgoing", "incoming", "internal"] as const;
export type ReferralDirection = (typeof REFERRAL_DIRECTIONS)[number];

export const URGENCIES = ["routine", "urgent"] as const;
export type Urgency = (typeof URGENCIES)[number];

export const REFERRAL_EVENT_KINDS = ["sent", "seen", "report_received", "report_sent", "cancelled"] as const;
export type ReferralEventKind = (typeof REFERRAL_EVENT_KINDS)[number];
export type ReferralStatus = "created" | ReferralEventKind;

/**
 * What can follow, per direction, in order. Outgoing: we write and send the referral, the correspondent sees the
 * patient, their report comes back. Incoming and internal: we (or the receiving specialty) see the patient and send
 * a report back. A cancellation is possible until the referral is closed by its report.
 */
export const REFERRAL_STEPS: Record<ReferralDirection, readonly ReferralEventKind[]> = {
  outgoing: ["sent", "seen", "report_received"],
  incoming: ["seen", "report_sent"],
  internal: ["seen", "report_sent"],
};

export const TEXT_LIMITS = {
  name: 160,
  specialty: 120,
  address: 300,
  phone: 40,
  email: 160,
  notes: 1000,
  reason: 2000,
  note: 1000,
} as const;

export class CorrespondenceError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export const cleanText = (value: string | null | undefined, max: number) => {
  const text = (value ?? "").trim();
  if (!text) return null;
  if (text.length > max) throw new CorrespondenceError("tooLong");
  return text;
};

/** Status of a referral: its latest event, or "created" before anything happened. */
export function referralStatus(events: readonly { kind: ReferralEventKind }[]): ReferralStatus {
  if (events.some((e) => e.kind === "cancelled")) return "cancelled";
  const last = events.at(-1);
  return last ? last.kind : "created";
}

/** The steps still possible for a referral, in order (the first one is the natural next step). */
export function nextReferralSteps(direction: ReferralDirection, events: readonly { kind: ReferralEventKind }[]): ReferralEventKind[] {
  const status = referralStatus(events);
  if (status === "cancelled") return [];
  const steps = REFERRAL_STEPS[direction];
  const done = status === "created" ? -1 : steps.indexOf(status);
  const remaining = steps.slice(done + 1);
  // Once the report is in (or sent back), the referral is closed.
  return remaining.length ? [...remaining, "cancelled"] : [];
}

/** Light check: something@something.tld. The directory never sends e-mail by itself. */
export const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
