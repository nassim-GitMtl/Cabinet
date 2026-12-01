export const SUBSCRIPTION_LIMIT_KEYS = ["patients", "staff", "sites", "bookingLinks"] as const;

export type SubscriptionLimitKey = (typeof SUBSCRIPTION_LIMIT_KEYS)[number];
export type SubscriptionLimits = Partial<Record<SubscriptionLimitKey, number>>;

export const SUBSCRIPTION_LIMIT_MODULE: Record<SubscriptionLimitKey, "core" | "multi_site" | "online_booking"> = {
  patients: "core",
  staff: "core",
  sites: "multi_site",
  bookingLinks: "online_booking",
};

const MAX_LIMIT = 1_000_000;

/** Missing keys mean unlimited. Invalid or unknown values are discarded at the application boundary. */
export function normalizeSubscriptionLimits(value: unknown): SubscriptionLimits {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  return Object.fromEntries(SUBSCRIPTION_LIMIT_KEYS.flatMap((key) => {
    const limit = source[key];
    return Number.isInteger(limit) && Number(limit) > 0 && Number(limit) <= MAX_LIMIT ? [[key, Number(limit)]] : [];
  })) as SubscriptionLimits;
}

export function parseSubscriptionLimits(values: Record<string, string | undefined>): SubscriptionLimits | null {
  const limits: SubscriptionLimits = {};
  for (const key of SUBSCRIPTION_LIMIT_KEYS) {
    const raw = values[`limit_${key}`]?.trim();
    if (!raw) continue;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1 || value > MAX_LIMIT) return null;
    limits[key] = value;
  }
  return limits;
}
