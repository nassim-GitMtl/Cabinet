export const MARKETPLACE_CATEGORIES = [
  "nurse",
  "pharmacy",
  "resident_doctor",
  "care_assistant",
  "supplier",
  "laboratory",
  "ambulance",
  "equipment_technician",
  "other",
] as const;

export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];

export function isMarketplaceCategory(value: string): value is MarketplaceCategory {
  return (MARKETPLACE_CATEGORIES as readonly string[]).includes(value);
}

export const MARKETPLACE_STATUSES = ["pending", "active", "suspended", "archived"] as const;
export type MarketplaceStatus = (typeof MARKETPLACE_STATUSES)[number];

export function isMarketplaceStatus(value: string): value is MarketplaceStatus {
  return (MARKETPLACE_STATUSES as readonly string[]).includes(value);
}
