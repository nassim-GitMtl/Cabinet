/**
 * How a clinic heard about the platform (asked on the public /essai page). Not the patient acquisition channels of
 * src/lib/acquisition.ts. A referral link (/essai?ref=CODE) is recorded separately, as the referring clinic.
 */
export const CLINIC_SOURCES = ["colleague", "facebook", "instagram", "supplier", "event", "search", "visit", "other"] as const;
export type ClinicSource = (typeof CLINIC_SOURCES)[number];

export const isClinicSource = (value: unknown): value is ClinicSource =>
  typeof value === "string" && (CLINIC_SOURCES as readonly string[]).includes(value);

/** Referral codes: 8 characters, upper-case letters and digits, typed or pasted in any case. */
export function normalizeReferralCode(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  return /^[A-Z0-9]{8}$/.test(code) ? code : null;
}

/** Free month given to the referring clinic when a clinic it brought joins (operator decision, audited). */
export const REFERRAL_REWARD_DAYS = 30;
