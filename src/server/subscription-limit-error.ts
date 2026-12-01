import { SUBSCRIPTION_LIMIT_KEYS, type SubscriptionLimitKey } from "@/lib/subscription-limits";

function messageOf(error: unknown): string {
  const candidate = error as { message?: string; cause?: { message?: string } };
  return candidate.cause?.message ?? candidate.message ?? "";
}

export function subscriptionLimitKey(error: unknown): SubscriptionLimitKey | null {
  const match = messageOf(error).match(/subscription limit reached: ([A-Za-z]+)/);
  const key = match?.[1];
  return key && (SUBSCRIPTION_LIMIT_KEYS as readonly string[]).includes(key) ? key as SubscriptionLimitKey : null;
}

export function subscriptionLimitErrorKey(error: unknown): string | null {
  const key = subscriptionLimitKey(error);
  return key ? `subscriptionLimits.${key}` : null;
}
