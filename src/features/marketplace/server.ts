import "server-only";
import { asc, eq, isNotNull, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { PlatformContext } from "@/server/auth/platform";
import { branches } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { currentSiteId } from "@/server/sites";
import { parseDateOnly, todayInZone } from "@/lib/dates";
import { isMarketplaceCategory, isMarketplaceStatus, type MarketplaceCategory, type MarketplaceStatus } from "@/lib/marketplace";
import { normalizePhone } from "@/lib/phone";
import { isWilayaCode } from "@/lib/wilayas";

/**
 * Professional directory (docs/ARCHITECTURE.md, "Professional directory"): nurses, pharmacies, suppliers… that pay the
 * platform a monthly fee to be shown to the clinics of their wilaya. Business contact details only, never patient data.
 * Clinics read and propose; the platform operator verifies, prices, records payments and changes status.
 */
export class MarketplaceError extends Error {
  constructor(public readonly code:
    | "invalidCategory" | "nameRequired" | "invalidWilaya" | "invalidPhone" | "invalidWhatsapp" | "invalidEmail"
    | "duplicate" | "limit" | "invalidFee" | "invalidPayment" | "invalidPeriod" | "invalidStatus" | "reasonRequired"
    | "listingUnavailable") {
    super(code);
  }
}

/** Visibility is decided on the Algerian calendar day, like the database functions. */
export const MARKETPLACE_TIME_ZONE = "Africa/Algiers";

export type ListingInput = {
  category: string;
  name: string;
  wilaya: string;
  locality: string | null;
  address: string | null;
  phone: string;
  whatsapp: string | null;
  email: string | null;
  description: string | null;
};

type CleanListing = {
  category: MarketplaceCategory; name: string; wilaya: string; locality: string | null; address: string | null;
  phone: string; whatsapp: string | null; email: string | null; description: string | null;
};

const optional = (value: string | null | undefined, max: number) => value?.trim().slice(0, max) || null;

export function cleanListing(input: ListingInput): CleanListing {
  if (!isMarketplaceCategory(input.category)) throw new MarketplaceError("invalidCategory");
  const name = input.name.trim().slice(0, 160);
  if (name.length < 2) throw new MarketplaceError("nameRequired");
  if (!isWilayaCode(input.wilaya)) throw new MarketplaceError("invalidWilaya");
  const phone = normalizePhone(input.phone, "DZ");
  if (!phone) throw new MarketplaceError("invalidPhone");
  const whatsapp = input.whatsapp?.trim() ? normalizePhone(input.whatsapp, "DZ") : null;
  if (input.whatsapp?.trim() && !whatsapp) throw new MarketplaceError("invalidWhatsapp");
  const email = optional(input.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new MarketplaceError("invalidEmail");
  const locality = optional(input.locality, 120);
  return {
    category: input.category, name, wilaya: input.wilaya, locality: locality && locality.length >= 2 ? locality : null,
    address: optional(input.address, 300), phone, whatsapp, email, description: optional(input.description, 1000),
  };
}

export type DirectoryListing = {
  id: string;
  category: MarketplaceCategory;
  name: string;
  wilaya: string;
  locality: string | null;
  address: string | null;
  phone: string;
  whatsapp: string | null;
  email: string | null;
  description: string | null;
  verifiedAt: Date | null;
};

export type Directory = {
  /** Wilaya of the site the person works at (or of the first site that has one); null until set in Settings → Sites. */
  siteWilaya: string | null;
  /** Wilaya shown; null = every wilaya. */
  wilaya: string | null;
  category: MarketplaceCategory | null;
  listings: DirectoryListing[];
  /** Listings shown today, per wilaya and category, for the filters and the empty state. */
  counts: Array<{ wilaya: string; category: MarketplaceCategory; listings: number }>;
};

type ListingRow = {
  id: string; category: MarketplaceCategory; name: string; wilaya: string; locality: string | null; address: string | null;
  phone: string; whatsapp: string | null; email: string | null; description: string | null; verified_at: Date | string | null;
};

const toListing = (row: ListingRow): DirectoryListing => ({
  id: row.id, category: row.category, name: row.name, wilaya: row.wilaya, locality: row.locality, address: row.address,
  phone: row.phone, whatsapp: row.whatsapp, email: row.email, description: row.description,
  verifiedAt: row.verified_at ? new Date(row.verified_at) : null,
});

/**
 * Directory as one clinic sees it. Opens on the wilaya of the site the person works at; `wilaya: "all"` widens the
 * search to the whole country. Only verified listings whose paid period covers today are returned.
 */
export async function getDirectory(ctx: ClinicContext, filters: { wilaya?: string | null; category?: string | null } = {}): Promise<Directory> {
  requirePermission(ctx, "marketplace.read");
  return tenantTx(ctx, async (tx) => {
    const siteId = await currentSiteId(tx, ctx);
    const [site] = await tx.select({ wilaya: branches.wilaya }).from(branches).where(eq(branches.id, siteId)).limit(1);
    let siteWilaya = site?.wilaya ?? null;
    if (!siteWilaya) {
      const [other] = await tx.select({ wilaya: branches.wilaya }).from(branches)
        .where(isNotNull(branches.wilaya)).orderBy(asc(branches.createdAt), asc(branches.id)).limit(1);
      siteWilaya = other?.wilaya ?? null;
    }
    const wilaya = filters.wilaya === "all" ? null : isWilayaCode(filters.wilaya) ? filters.wilaya : siteWilaya;
    const category = filters.category && isMarketplaceCategory(filters.category) ? filters.category : null;
    const rows = await tx.execute<ListingRow>(sql`select * from app_private.marketplace_directory(${wilaya}::text, ${category}::text)`);
    const counts = await tx.execute<{ wilaya: string; category: MarketplaceCategory; listings: number }>(
      sql`select * from app_private.marketplace_directory_counts()`);
    return {
      siteWilaya, wilaya, category,
      listings: rows.map(toListing),
      counts: counts.map((row) => ({ wilaya: row.wilaya, category: row.category, listings: Number(row.listings) })),
    };
  });
}

export type OwnSubmission = {
  id: string;
  category: MarketplaceCategory;
  name: string;
  wilaya: string;
  locality: string | null;
  phone: string;
  status: MarketplaceStatus;
  /** Verified and paid through today. */
  visible: boolean;
  createdAt: Date;
};

/** What this clinic proposed, with where each proposal stands. */
export async function listOwnSubmissions(ctx: ClinicContext): Promise<OwnSubmission[]> {
  requirePermission(ctx, "marketplace.manage");
  return tenantTx(ctx, async (tx) => {
    const rows = await tx.execute<{
      id: string; category: MarketplaceCategory; name: string; wilaya: string; locality: string | null; phone: string;
      status: MarketplaceStatus; visible: boolean; created_at: Date | string;
    }>(sql`select * from app_private.marketplace_own_submissions()`);
    return rows.map((row) => ({
      id: row.id, category: row.category, name: row.name, wilaya: row.wilaya, locality: row.locality, phone: row.phone,
      status: row.status, visible: row.visible, createdAt: new Date(row.created_at),
    }));
  });
}

/** A clinic proposes a professional it works with. It stays hidden until the operator verifies it and it is paid. */
export async function submitListing(ctx: ClinicContext, input: ListingInput): Promise<string> {
  requirePermission(ctx, "marketplace.manage");
  const values = cleanListing(input);
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx.execute<{ listing_id: string | null; outcome: "submitted" | "duplicate" | "limit" }>(sql`
      select * from app_private.marketplace_submit(
        ${values.category}, ${values.name}, ${values.wilaya}, ${values.locality}::text, ${values.address}::text,
        ${values.phone}, ${values.whatsapp}::text, ${values.email}::text, ${values.description}::text
      )`);
    if (row?.outcome === "duplicate") throw new MarketplaceError("duplicate");
    if (row?.outcome === "limit") throw new MarketplaceError("limit");
    if (!row?.listing_id) throw new MarketplaceError("listingUnavailable");
    await audit(tx, {
      organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
      action: "marketplace.listing_submitted", entityType: "marketplace_listing", entityId: row.listing_id,
      metadata: { category: values.category, wilaya: values.wilaya },
    });
    return row.listing_id;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Platform operator. Every change is kept in marketplace_events (no clinic is involved, so no tenant audit row).

export type MarketplacePaymentMethod = "ccp" | "baridimob" | "bank_transfer" | "cash" | "other";
export const MARKETPLACE_PAYMENT_METHODS: readonly MarketplacePaymentMethod[] = ["ccp", "baridimob", "bank_transfer", "cash", "other"];

export type PlatformMarketplaceListing = DirectoryListing & {
  status: MarketplaceStatus;
  monthlyFeeMinor: number;
  currency: string;
  paidUntil: string | null;
  /** Active and paid through today (Africa/Algiers). */
  visible: boolean;
  submittedByClinic: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type MarketplaceHistoryItem = {
  id: string;
  action: "submitted" | "created" | "profile_updated" | "status_changed" | "payment_recorded" | "period_adjusted";
  previousStatus: MarketplaceStatus | null;
  newStatus: MarketplaceStatus;
  previousPaidUntil: string | null;
  newPaidUntil: string | null;
  reason: string | null;
  actorName: string;
  occurredAt: Date;
  payment: { amountMinor: number; currency: string; method: MarketplacePaymentMethod; reference: string | null; receivedOn: string } | null;
};

const asOperator = <T>(ctx: PlatformContext, fn: Parameters<typeof withDbContext<T>>[1]) =>
  withDbContext({ userId: ctx.userId, actorType: "staff" }, fn);

export async function listMarketplaceListings(ctx: PlatformContext, now = new Date()): Promise<PlatformMarketplaceListing[]> {
  const today = todayInZone(MARKETPLACE_TIME_ZONE, now);
  return asOperator(ctx, async (tx) => {
    const rows = await tx.execute<ListingRow & {
      status: MarketplaceStatus; monthly_fee_minor: number | string; currency: string; paid_until: string | null;
      submitted_by_clinic: string | null; created_at: Date | string; updated_at: Date | string;
    }>(sql`select * from app_private.platform_marketplace_listings()`);
    return rows.map((row) => ({
      ...toListing(row),
      status: row.status, monthlyFeeMinor: Number(row.monthly_fee_minor), currency: row.currency, paidUntil: row.paid_until,
      visible: row.status === "active" && row.paid_until !== null && row.paid_until >= today,
      submittedByClinic: row.submitted_by_clinic, createdAt: new Date(row.created_at), updatedAt: new Date(row.updated_at),
    }));
  });
}

/** Creates (id null: verified and active at once, shown after a payment) or edits a listing and its monthly fee. */
export async function saveMarketplaceListing(
  ctx: PlatformContext, listingId: string | null, input: ListingInput & { monthlyFeeMinor: number; currency: string },
): Promise<string> {
  const values = cleanListing(input);
  if (!Number.isSafeInteger(input.monthlyFeeMinor) || input.monthlyFeeMinor < 0 || !/^[A-Z]{3}$/.test(input.currency)) {
    throw new MarketplaceError("invalidFee");
  }
  return asOperator(ctx, async (tx) => {
    const [row] = await tx.execute<{ listing_id: string }>(sql`
      select * from app_private.platform_marketplace_save(
        ${listingId}::uuid, ${values.category}, ${values.name}, ${values.wilaya}, ${values.locality}::text,
        ${values.address}::text, ${values.phone}, ${values.whatsapp}::text, ${values.email}::text,
        ${values.description}::text, ${input.monthlyFeeMinor}::bigint, ${input.currency}
      )`);
    if (!row?.listing_id) throw new MarketplaceError("listingUnavailable");
    return row.listing_id;
  });
}

/** active verifies the listing; suspended and archived hide it and need a reason. */
export async function setMarketplaceStatus(ctx: PlatformContext, listingId: string, status: MarketplaceStatus, reason: string | null) {
  if (!isMarketplaceStatus(status) || status === "pending") throw new MarketplaceError("invalidStatus");
  const why = reason?.trim() || null;
  if (status !== "active" && !why) throw new MarketplaceError("reasonRequired");
  if ((why?.length ?? 0) > 1000) throw new MarketplaceError("reasonRequired");
  return asOperator(ctx, async (tx) => {
    const [row] = await tx.execute<{ listing_id: string; status: MarketplaceStatus }>(sql`
      select * from app_private.platform_marketplace_set_status(${listingId}::uuid, ${status}, ${why}::text)`);
    if (!row?.listing_id) throw new MarketplaceError("listingUnavailable");
    return row.status;
  });
}

/** Immutable receipt; the listing is shown through paidUntil once it is verified. */
export async function recordMarketplacePayment(ctx: PlatformContext, listingId: string, input: {
  amountMinor: number; currency: string; method: MarketplacePaymentMethod; reference: string | null;
  receivedOn: string; startsOn: string; paidUntil: string; note: string | null;
}) {
  if (!parseDateOnly(input.startsOn) || !parseDateOnly(input.paidUntil) || input.paidUntil < input.startsOn) {
    throw new MarketplaceError("invalidPeriod");
  }
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || !/^[A-Z]{3}$/.test(input.currency)
      || !MARKETPLACE_PAYMENT_METHODS.includes(input.method) || !parseDateOnly(input.receivedOn)
      || (input.reference?.trim().length ?? 0) > 160 || (input.note?.length ?? 0) > 1000) {
    throw new MarketplaceError("invalidPayment");
  }
  return asOperator(ctx, async (tx) => {
    const [row] = await tx.execute<{ payment_id: string; paid_until: string }>(sql`
      select * from app_private.platform_marketplace_record_payment(
        ${listingId}::uuid, ${input.amountMinor}::bigint, ${input.currency}, ${input.method},
        ${input.reference?.trim() || null}::text, ${input.receivedOn}::date, ${input.startsOn}::date,
        ${input.paidUntil}::date, ${input.note?.trim() || null}::text
      )`);
    if (!row?.payment_id) throw new MarketplaceError("listingUnavailable");
    return { id: row.payment_id, paidUntil: row.paid_until };
  });
}

/** Corrects the paid date without a receipt (free month, mistake). null ends visibility at once. */
export async function adjustMarketplacePeriod(ctx: PlatformContext, listingId: string, paidUntil: string | null, reason: string) {
  if (paidUntil !== null && !parseDateOnly(paidUntil)) throw new MarketplaceError("invalidPeriod");
  const why = reason.trim();
  if (!why || why.length > 1000) throw new MarketplaceError("reasonRequired");
  return asOperator(ctx, async (tx) => {
    const [row] = await tx.execute<{ listing_id: string; paid_until: string | null }>(sql`
      select * from app_private.platform_marketplace_adjust_period(${listingId}::uuid, ${paidUntil}::date, ${why})`);
    if (!row?.listing_id) throw new MarketplaceError("listingUnavailable");
    return row.paid_until;
  });
}

export async function listMarketplaceHistory(ctx: PlatformContext, listingId: string): Promise<MarketplaceHistoryItem[]> {
  return asOperator(ctx, async (tx) => {
    const rows = await tx.execute<{
      id: string; action: MarketplaceHistoryItem["action"]; payment_id: string | null;
      previous_status: MarketplaceStatus | null; new_status: MarketplaceStatus;
      previous_paid_until: string | null; new_paid_until: string | null; reason: string | null;
      actor_name: string; occurred_at: Date | string; amount_minor: number | string | null; currency: string | null;
      method: MarketplacePaymentMethod | null; reference: string | null; received_on: string | null;
    }>(sql`select * from app_private.platform_marketplace_history(${listingId}::uuid)`);
    return rows.map((row) => ({
      id: row.id, action: row.action, previousStatus: row.previous_status, newStatus: row.new_status,
      previousPaidUntil: row.previous_paid_until, newPaidUntil: row.new_paid_until, reason: row.reason,
      actorName: row.actor_name, occurredAt: new Date(row.occurred_at),
      payment: row.payment_id && row.amount_minor !== null && row.currency && row.method && row.received_on ? {
        amountMinor: Number(row.amount_minor), currency: row.currency, method: row.method,
        reference: row.reference, receivedOn: row.received_on,
      } : null,
    }));
  });
}
