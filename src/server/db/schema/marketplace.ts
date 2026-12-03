import { sql } from "drizzle-orm";
import { bigint, check, date, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_shared";
import { organizations, subscriptionPaymentMethod, users } from "./platform";

/**
 * Professional directory shared by every clinic (nurses, pharmacies, suppliers…). Platform data: business contact
 * details only, never patient or clinical data, no organization_id and no direct app access. Clinics read and propose
 * through app_private.marketplace_* functions; the operator manages through app_private.platform_marketplace_*.
 * A listing is shown when it is active and paid_until is today or later (Africa/Algiers); nothing is ever deleted.
 */
export const marketplaceListings = pgTable(
  "marketplace_listings",
  {
    id: id(),
    category: text("category").notNull(),
    name: text("name").notNull(),
    /** Two-digit wilaya code (src/lib/wilayas.ts); results are matched on it. */
    wilaya: text("wilaya").notNull(),
    /** Commune or neighbourhood, free text, shown only. */
    locality: text("locality"),
    address: text("address"),
    phone: text("phone").notNull(),
    whatsapp: text("whatsapp"),
    email: text("email"),
    description: text("description"),
    status: text("status").notNull().default("pending"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    monthlyFeeMinor: bigint("monthly_fee_minor", { mode: "number" }).notNull().default(0),
    currency: text("currency").notNull().default("DZD"),
    paidUntil: date("paid_until"),
    submittedByOrganizationId: uuid("submitted_by_organization_id").references(() => organizations.id),
    submittedByUserId: uuid("submitted_by_user_id").notNull().references(() => users.id),
    updatedByUserId: uuid("updated_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("marketplace_listings_wilaya_category_idx").on(t.wilaya, t.category, t.status, t.paidUntil),
    index("marketplace_listings_submitter_idx").on(t.submittedByOrganizationId, t.createdAt),
    check("marketplace_listings_category_ck", sql`${t.category} in ('nurse','pharmacy','resident_doctor','care_assistant','supplier','laboratory','ambulance','equipment_technician','other')`),
    check("marketplace_listings_status_ck", sql`${t.status} in ('pending','active','suspended','archived')`),
    check("marketplace_listings_wilaya_ck", sql`${t.wilaya} ~ '^(0[1-9]|[1-5][0-9]|6[0-9])$'`),
    check("marketplace_listings_fee_ck", sql`${t.monthlyFeeMinor} >= 0 and ${t.currency} ~ '^[A-Z]{3}$'`),
    check("marketplace_listings_text_ck", sql`
      length(trim(${t.name})) between 2 and 160
      and (${t.locality} is null or length(trim(${t.locality})) between 2 and 120)
      and length(${t.phone}) between 6 and 32
      and (${t.address} is null or length(${t.address}) <= 300)
      and (${t.whatsapp} is null or length(${t.whatsapp}) between 6 and 32)
      and (${t.email} is null or length(${t.email}) <= 200)
      and (${t.description} is null or length(${t.description}) <= 1000)
    `),
  ],
);

/** Each membership payment received by the operator is immutable and sets the listing's paid period. */
export const marketplacePayments = pgTable(
  "marketplace_payments",
  {
    id: id(),
    listingId: uuid("listing_id").notNull().references(() => marketplaceListings.id),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    method: subscriptionPaymentMethod("method").notNull(),
    reference: text("reference"),
    receivedOn: date("received_on").notNull(),
    periodStartsOn: date("period_starts_on").notNull(),
    periodEndsOn: date("period_ends_on").notNull(),
    note: text("note"),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("marketplace_payments_listing_date_idx").on(t.listingId, t.receivedOn),
    check("marketplace_payments_amount_ck", sql`${t.amountMinor} > 0 and ${t.currency} ~ '^[A-Z]{3}$'`),
    check("marketplace_payments_period_ck", sql`${t.periodEndsOn} >= ${t.periodStartsOn}`),
    check("marketplace_payments_text_ck", sql`(${t.reference} is null or length(${t.reference}) <= 160) and (${t.note} is null or length(${t.note}) <= 1000)`),
  ],
);

/** Append-only history: proposal, verification, edits, status changes, payments and period corrections. */
export const marketplaceEvents = pgTable(
  "marketplace_events",
  {
    id: id(),
    listingId: uuid("listing_id").notNull().references(() => marketplaceListings.id),
    action: text("action").notNull(),
    paymentId: uuid("payment_id").references(() => marketplacePayments.id),
    previousStatus: text("previous_status"),
    newStatus: text("new_status").notNull(),
    previousPaidUntil: date("previous_paid_until"),
    newPaidUntil: date("new_paid_until"),
    reason: text("reason"),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("marketplace_events_listing_time_idx").on(t.listingId, t.occurredAt),
    check("marketplace_events_action_ck", sql`${t.action} in ('submitted','created','profile_updated','status_changed','payment_recorded','period_adjusted')`),
    check("marketplace_events_status_ck", sql`${t.newStatus} in ('pending','active','suspended','archived') and (${t.previousStatus} is null or ${t.previousStatus} in ('pending','active','suspended','archived'))`),
    check("marketplace_events_reason_ck", sql`${t.reason} is null or length(trim(${t.reason})) between 1 and 1000`),
  ],
);
