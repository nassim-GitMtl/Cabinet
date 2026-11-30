import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, organizationId, updatedAt, version } from "./_shared";
import { patients } from "./patients";
import { branches, memberships, organizations, users } from "./platform";
import { appointments, appointmentTypes } from "./scheduling";

export const waitlistPriority = pgEnum("waitlist_priority", ["low", "standard", "high"]);
export const waitlistEntryStatus = pgEnum("waitlist_entry_status", ["active", "fulfilled", "withdrawn", "expired"]);
export const waitlistSlotStatus = pgEnum("waitlist_slot_status", ["open", "filled", "expired"]);
export const waitlistSlotReason = pgEnum("waitlist_slot_reason", ["cancelled", "no_show", "rescheduled", "whatsapp_cancel"]);
export const waitlistOfferChannel = pgEnum("waitlist_offer_channel", ["whatsapp", "sms"]);
export const waitlistOfferStatus = pgEnum("waitlist_offer_status", ["offered", "accepted", "taken", "expired", "revoked"]);

/** A patient's reusable request for an earlier appointment. Administrative only; no clinical content. */
export const waitlistEntries = pgTable(
  "waitlist_entries",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    preferredProviderId: uuid("preferred_provider_id").references(() => memberships.id),
    preferredBranchId: uuid("preferred_branch_id").references(() => branches.id),
    appointmentTypeId: uuid("appointment_type_id").references(() => appointmentTypes.id),
    preferredWeekdays: smallint("preferred_weekdays").array().notNull().default(sql`'{}'::smallint[]`),
    windowStart: time("window_start").notNull().default("08:00"),
    windowEnd: time("window_end").notNull().default("18:00"),
    durationMin: integer("duration_min").notNull(),
    priority: waitlistPriority("priority").notNull().default("standard"),
    status: waitlistEntryStatus("status").notNull().default("active"),
    expiresOn: date("expires_on"),
    note: text("note"),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    fulfilledAt: timestamp("fulfilled_at", { withTimezone: true }),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    index("waitlist_entries_active_idx").on(t.organizationId, t.status, t.priority, t.createdAt),
    index("waitlist_entries_patient_idx").on(t.organizationId, t.patientId, t.status),
    check("waitlist_entries_duration_ck", sql`${t.durationMin} between 5 and 480`),
    check("waitlist_entries_time_ck", sql`${t.windowEnd} > ${t.windowStart}`),
    check("waitlist_entries_weekdays_ck", sql`${t.preferredWeekdays} <@ array[1,2,3,4,5,6,7]::smallint[]`),
    check("waitlist_entries_terminal_ck", sql`
      (${t.status} = 'active' and ${t.fulfilledAt} is null and ${t.withdrawnAt} is null)
      or (${t.status} = 'fulfilled' and ${t.fulfilledAt} is not null and ${t.withdrawnAt} is null)
      or (${t.status} in ('withdrawn','expired') and ${t.fulfilledAt} is null and ${t.withdrawnAt} is not null)
    `),
  ],
);

/** Exact calendar capacity released by a cancellation, no-show or move. */
export const waitlistSlots = pgTable(
  "waitlist_slots",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    sourceAppointmentId: uuid("source_appointment_id").notNull().references(() => appointments.id),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    providerId: uuid("provider_id").notNull().references(() => memberships.id),
    appointmentTypeId: uuid("appointment_type_id").references(() => appointmentTypes.id),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    reason: waitlistSlotReason("reason").notNull(),
    status: waitlistSlotStatus("status").notNull().default("open"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id),
    filledAt: timestamp("filled_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("waitlist_slots_open_idx").on(t.organizationId, t.status, t.startsAt),
    index("waitlist_slots_source_idx").on(t.organizationId, t.sourceAppointmentId),
    uniqueIndex("waitlist_slots_source_period_uq").on(t.sourceAppointmentId, t.startsAt, t.endsAt),
    check("waitlist_slots_order_ck", sql`${t.endsAt} > ${t.startsAt}`),
    check("waitlist_slots_filled_ck", sql`(${t.status} = 'filled') = (${t.filledAt} is not null)`),
  ],
);

/** One private, expiring offer. Only its SHA-256 token is stored. */
export const waitlistOffers = pgTable(
  "waitlist_offers",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    entryId: uuid("entry_id").notNull().references(() => waitlistEntries.id),
    slotId: uuid("slot_id").notNull().references(() => waitlistSlots.id),
    tokenHash: text("token_hash").notNull(),
    channel: waitlistOfferChannel("channel").notNull(),
    status: waitlistOfferStatus("status").notNull().default("offered"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    offeredByUserId: uuid("offered_by_user_id").notNull().references(() => users.id),
    offeredAt: timestamp("offered_at", { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    appointmentId: uuid("appointment_id").references(() => appointments.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("waitlist_offers_token_uq").on(t.tokenHash),
    uniqueIndex("waitlist_offers_active_entry_slot_uq").on(t.entryId, t.slotId).where(sql`${t.status} in ('offered','accepted')`),
    uniqueIndex("waitlist_offers_appointment_uq").on(t.appointmentId).where(sql`${t.appointmentId} is not null`),
    index("waitlist_offers_slot_idx").on(t.organizationId, t.slotId, t.status),
    index("waitlist_offers_period_idx").on(t.organizationId, t.offeredAt),
    check("waitlist_offers_result_ck", sql`
      (${t.status} = 'accepted' and ${t.acceptedAt} is not null and ${t.appointmentId} is not null)
      or (${t.status} <> 'accepted' and ${t.acceptedAt} is null and ${t.appointmentId} is null)
    `),
  ],
);
