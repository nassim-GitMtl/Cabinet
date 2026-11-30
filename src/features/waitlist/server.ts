import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gt, gte, isNull, lte, ne, or, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import { db, type Tx } from "@/server/db/client";
import {
  appointmentTypes,
  appointments,
  branches,
  memberships,
  organizations,
  patients,
  waitlistEntries,
  waitlistOffers,
  waitlistSlots,
} from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { isoWeekday, timeInZone, todayInZone } from "@/lib/dates";

export class WaitlistError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });

export type WaitlistEntryInput = {
  patientId: string;
  preferredProviderId: string | null;
  preferredBranchId: string | null;
  appointmentTypeId: string | null;
  preferredWeekdays: number[];
  windowStart: string;
  windowEnd: string;
  durationMin: number;
  priority: "low" | "standard" | "high";
  expiresOn: string | null;
  note: string | null;
};

function validateEntryInput(input: WaitlistEntryInput) {
  if (!Number.isInteger(input.durationMin) || input.durationMin < 5 || input.durationMin > 480) throw new WaitlistError("invalidDuration");
  if (!/^\d{2}:\d{2}$/.test(input.windowStart) || !/^\d{2}:\d{2}$/.test(input.windowEnd) || input.windowEnd <= input.windowStart) throw new WaitlistError("invalidWindow");
  if (input.preferredWeekdays.some((day) => !Number.isInteger(day) || day < 1 || day > 7)) throw new WaitlistError("invalidWeekdays");
  if (input.expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(input.expiresOn)) throw new WaitlistError("invalidExpiry");
  if (input.note && input.note.length > 500) throw new WaitlistError("noteTooLong");
}

export async function createWaitlistEntry(ctx: ClinicContext, input: WaitlistEntryInput) {
  requirePermission(ctx, "appointment.manage");
  validateEntryInput(input);
  return tenantTx(ctx, async (tx) => {
    const [patient] = await tx.select({ id: patients.id, status: patients.status }).from(patients).where(eq(patients.id, input.patientId));
    if (!patient || patient.status !== "active") throw new WaitlistError("patientUnavailable");
    const [entry] = await tx.insert(waitlistEntries).values({
      organizationId: ctx.organizationId,
      patientId: input.patientId,
      preferredProviderId: input.preferredProviderId,
      preferredBranchId: input.preferredBranchId,
      appointmentTypeId: input.appointmentTypeId,
      preferredWeekdays: [...new Set(input.preferredWeekdays)].sort(),
      windowStart: input.windowStart,
      windowEnd: input.windowEnd,
      durationMin: input.durationMin,
      priority: input.priority,
      expiresOn: input.expiresOn,
      note: input.note?.trim() || null,
      createdByUserId: ctx.userId,
    }).returning({ id: waitlistEntries.id });
    await audit(tx, { ...staff(ctx), action: "waitlist.entry.created", entityType: "waitlist_entry", entityId: entry!.id, patientId: input.patientId });
    return entry!.id;
  }).catch((error: unknown) => {
    if (error instanceof WaitlistError) throw error;
    const message = String(error);
    if (message.includes("waitlist provider") || message.includes("waitlist branch") || message.includes("waitlist appointment type")) throw new WaitlistError("preferenceUnavailable");
    throw error;
  });
}

export async function withdrawWaitlistEntry(ctx: ClinicContext, id: string) {
  requirePermission(ctx, "appointment.manage");
  return tenantTx(ctx, async (tx) => {
    const now = new Date();
    const [entry] = await tx.update(waitlistEntries).set({ status: "withdrawn", withdrawnAt: now, updatedAt: now, version: sql`${waitlistEntries.version} + 1` })
      .where(and(eq(waitlistEntries.id, id), eq(waitlistEntries.status, "active")))
      .returning({ patientId: waitlistEntries.patientId });
    if (!entry) throw new WaitlistError("entryUnavailable");
    await tx.update(waitlistOffers).set({ status: "revoked", updatedAt: now })
      .where(and(eq(waitlistOffers.entryId, id), eq(waitlistOffers.status, "offered")));
    await audit(tx, { ...staff(ctx), action: "waitlist.entry.withdrawn", entityType: "waitlist_entry", entityId: id, patientId: entry.patientId });
  });
}

type EntryRow = Awaited<ReturnType<typeof loadActiveEntries>>[number];
type SlotRow = Awaited<ReturnType<typeof loadOpenSlots>>[number];

async function loadActiveEntries(tx: Tx, asOf: string) {
  return tx.select({
    entry: waitlistEntries,
    patientNumber: patients.patientNumber,
    firstName: patients.firstName,
    lastName: patients.lastName,
    phone: patients.phone,
    providerName: memberships.displayName,
    providerTitle: memberships.title,
    branchName: branches.name,
    typeName: appointmentTypes.name,
  }).from(waitlistEntries)
    .innerJoin(patients, eq(patients.id, waitlistEntries.patientId))
    .leftJoin(memberships, eq(memberships.id, waitlistEntries.preferredProviderId))
    .leftJoin(branches, eq(branches.id, waitlistEntries.preferredBranchId))
    .leftJoin(appointmentTypes, eq(appointmentTypes.id, waitlistEntries.appointmentTypeId))
    .where(and(eq(waitlistEntries.status, "active"), or(isNull(waitlistEntries.expiresOn), gte(waitlistEntries.expiresOn, asOf))))
    .orderBy(sql`case ${waitlistEntries.priority} when 'high' then 0 when 'standard' then 1 else 2 end`, asc(waitlistEntries.createdAt));
}

async function loadOpenSlots(tx: Tx) {
  return tx.select({
    slot: waitlistSlots,
    providerName: memberships.displayName,
    providerTitle: memberships.title,
    branchName: branches.name,
    typeName: appointmentTypes.name,
  }).from(waitlistSlots)
    .innerJoin(memberships, eq(memberships.id, waitlistSlots.providerId))
    .innerJoin(branches, eq(branches.id, waitlistSlots.branchId))
    .leftJoin(appointmentTypes, eq(appointmentTypes.id, waitlistSlots.appointmentTypeId))
    .where(and(eq(waitlistSlots.status, "open"), gt(waitlistSlots.startsAt, new Date())))
    .orderBy(asc(waitlistSlots.startsAt));
}

function isMatch(entry: EntryRow["entry"], slot: SlotRow["slot"], timezone: string) {
  const day = todayInZone(timezone, slot.startsAt);
  const start = timeInZone(slot.startsAt, timezone);
  const slotDuration = Math.round((slot.endsAt.getTime() - slot.startsAt.getTime()) / 60_000);
  return (!entry.expiresOn || entry.expiresOn >= day)
    && (!entry.preferredProviderId || entry.preferredProviderId === slot.providerId)
    && (!entry.preferredBranchId || entry.preferredBranchId === slot.branchId)
    && (!entry.appointmentTypeId || entry.appointmentTypeId === slot.appointmentTypeId)
    && (!entry.preferredWeekdays.length || entry.preferredWeekdays.includes(isoWeekday(day)))
    && start >= entry.windowStart.slice(0, 5)
    && start < entry.windowEnd.slice(0, 5)
    && slotDuration >= entry.durationMin;
}

export async function getWaitlistBoard(ctx: ClinicContext) {
  requirePermission(ctx, "appointment.read");
  return tenantTx(ctx, async (tx) => {
    const [entries, slots, offers] = await Promise.all([
      loadActiveEntries(tx, todayInZone(ctx.organization.timezone)),
      loadOpenSlots(tx),
      tx.select({ entryId: waitlistOffers.entryId, slotId: waitlistOffers.slotId, status: waitlistOffers.status, expiresAt: waitlistOffers.expiresAt })
        .from(waitlistOffers).where(or(
          eq(waitlistOffers.status, "accepted"),
          and(eq(waitlistOffers.status, "offered"), gt(waitlistOffers.expiresAt, new Date())),
        )),
    ]);
    const offerByPair = new Map(offers.map((offer) => [`${offer.entryId}:${offer.slotId}`, offer]));
    return {
      entries,
      slots: slots.map((slot) => ({
        ...slot,
        matches: entries.filter(({ entry }) => isMatch(entry, slot.slot, ctx.organization.timezone)).map((entry) => ({
          ...entry,
          offer: offerByPair.get(`${entry.entry.id}:${slot.slot.id}`) ?? null,
        })),
      })),
    };
  });
}

export async function getWaitlistSetup(ctx: ClinicContext) {
  requirePermission(ctx, "appointment.manage");
  return tenantTx(ctx, async (tx) => {
    const [patientRows, providerRows, branchRows, typeRows] = await Promise.all([
      tx.select({ id: patients.id, number: patients.patientNumber, firstName: patients.firstName, lastName: patients.lastName }).from(patients)
        .where(eq(patients.status, "active")).orderBy(asc(patients.lastName), asc(patients.firstName)).limit(300),
      tx.select({ id: memberships.id, name: memberships.displayName, title: memberships.title }).from(memberships)
        .where(and(eq(memberships.status, "active"), eq(memberships.isProvider, true))).orderBy(asc(memberships.displayName)),
      tx.select({ id: branches.id, name: branches.name }).from(branches).where(eq(branches.isActive, true)).orderBy(asc(branches.name)),
      tx.select({ id: appointmentTypes.id, name: appointmentTypes.name }).from(appointmentTypes).where(eq(appointmentTypes.isActive, true)).orderBy(asc(appointmentTypes.code)),
    ]);
    return { patients: patientRows, providers: providerRows, branches: branchRows, types: typeRows };
  });
}

export async function createWaitlistOffer(
  ctx: ClinicContext,
  input: { entryId: string; slotId: string; channel: "whatsapp" | "sms"; expiresInHours: number },
) {
  requirePermission(ctx, "appointment.manage");
  if (!Number.isInteger(input.expiresInHours) || input.expiresInHours < 1 || input.expiresInHours > 72) throw new WaitlistError("invalidOfferExpiry");
  const token = randomBytes(24).toString("base64url");
  await tenantTx(ctx, async (tx) => {
    const now = new Date();
    await tx.update(waitlistOffers).set({ status: "expired", updatedAt: now })
      .where(and(eq(waitlistOffers.entryId, input.entryId), eq(waitlistOffers.slotId, input.slotId), eq(waitlistOffers.status, "offered"), lte(waitlistOffers.expiresAt, now)));
    const [[entry], [slot]] = await Promise.all([
      loadActiveEntries(tx, todayInZone(ctx.organization.timezone)).then((rows) => rows.filter((row) => row.entry.id === input.entryId)),
      loadOpenSlots(tx).then((rows) => rows.filter((row) => row.slot.id === input.slotId)),
    ]);
    if (!entry || !slot || !isMatch(entry.entry, slot.slot, ctx.organization.timezone)) throw new WaitlistError("matchUnavailable");
    const expiresAt = new Date(Math.min(now.getTime() + input.expiresInHours * 3_600_000, slot.slot.startsAt.getTime()));
    if (expiresAt <= now) throw new WaitlistError("matchUnavailable");
    const [offer] = await tx.insert(waitlistOffers).values({
      organizationId: ctx.organizationId,
      entryId: input.entryId,
      slotId: input.slotId,
      tokenHash: sha256(token),
      channel: input.channel,
      expiresAt,
      offeredByUserId: ctx.userId,
    }).returning({ id: waitlistOffers.id });
    await audit(tx, { ...staff(ctx), action: "waitlist.offer.created", entityType: "waitlist_offer", entityId: offer!.id, patientId: entry.entry.patientId,
      metadata: { slotId: input.slotId, channel: input.channel, expiresAt: expiresAt.toISOString() } });
  }).catch((error: unknown) => {
    if (error instanceof WaitlistError) throw error;
    if (String(error).includes("waitlist_offers_active_entry_slot_uq")) throw new WaitlistError("offerAlreadyActive");
    throw error;
  });
  return token;
}

async function resolveOffer(token: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  const [row] = await db.execute<{ offer_id: string; organization_id: string }>(sql`select * from app_private.resolve_waitlist_offer(${sha256(token)})`);
  return row ? { offerId: row.offer_id, organizationId: row.organization_id } : null;
}

function publicTx<T>(organizationId: string, fn: (tx: Tx) => Promise<T>) {
  return withDbContext({ organizationId, actorType: "system" }, fn);
}

export async function getPublicWaitlistOffer(token: string) {
  const resolved = await resolveOffer(token);
  if (!resolved) return null;
  return publicTx(resolved.organizationId, async (tx) => {
    const [row] = await tx.select({
      offer: waitlistOffers,
      slot: waitlistSlots,
      entry: waitlistEntries,
      clinicName: organizations.name,
      timezone: organizations.timezone,
      locale: organizations.defaultLocale,
      providerName: memberships.displayName,
      providerTitle: memberships.title,
      branchName: branches.name,
      typeName: appointmentTypes.name,
    }).from(waitlistOffers)
      .innerJoin(waitlistSlots, eq(waitlistSlots.id, waitlistOffers.slotId))
      .innerJoin(waitlistEntries, eq(waitlistEntries.id, waitlistOffers.entryId))
      .innerJoin(organizations, eq(organizations.id, waitlistOffers.organizationId))
      .innerJoin(memberships, eq(memberships.id, waitlistSlots.providerId))
      .innerJoin(branches, eq(branches.id, waitlistSlots.branchId))
      .leftJoin(appointmentTypes, eq(appointmentTypes.id, waitlistSlots.appointmentTypeId))
      .where(eq(waitlistOffers.id, resolved.offerId));
    if (!row) return null;
    const expired = row.offer.expiresAt <= new Date() || row.slot.startsAt <= new Date();
    return { ...row, effectiveStatus: expired && row.offer.status === "offered" ? "expired" as const : row.offer.status };
  });
}

export async function acceptWaitlistOffer(token: string) {
  const resolved = await resolveOffer(token);
  if (!resolved) throw new WaitlistError("offerInvalid");
  try {
    return await publicTx(resolved.organizationId, async (tx) => {
      const [offerPointer] = await tx.select({ slotId: waitlistOffers.slotId }).from(waitlistOffers).where(eq(waitlistOffers.id, resolved.offerId));
      if (!offerPointer) throw new WaitlistError("offerTaken");
      // Every contender locks the shared slot first. Locking its own offer first
      // would deadlock when the winner marks the other active offers as taken.
      const [slot] = await tx.select().from(waitlistSlots).where(eq(waitlistSlots.id, offerPointer.slotId)).for("update");
      const [offer] = await tx.select().from(waitlistOffers).where(eq(waitlistOffers.id, resolved.offerId)).for("update");
      if (!offer || offer.status !== "offered") throw new WaitlistError(offer?.status === "accepted" ? "offerAlreadyAccepted" : "offerTaken");
      const [entry] = await tx.select().from(waitlistEntries).where(eq(waitlistEntries.id, offer.entryId)).for("update");
      const now = new Date();
      if (!slot || !entry || slot.status !== "open" || entry.status !== "active") throw new WaitlistError("offerTaken");
      if (offer.expiresAt <= now || slot.startsAt <= now) throw new WaitlistError("offerExpired");
      const endsAt = new Date(slot.startsAt.getTime() + entry.durationMin * 60_000);
      if (endsAt > slot.endsAt) throw new WaitlistError("offerTaken");
      const [patient] = await tx.select({ status: patients.status }).from(patients).where(eq(patients.id, entry.patientId));
      if (!patient || patient.status !== "active") throw new WaitlistError("offerTaken");
      const [appointment] = await tx.insert(appointments).values({
        organizationId: resolved.organizationId,
        branchId: slot.branchId,
        patientId: entry.patientId,
        providerId: slot.providerId,
        appointmentTypeId: entry.appointmentTypeId ?? slot.appointmentTypeId,
        startsAt: slot.startsAt,
        endsAt,
        confirmationStatus: "confirmed",
        createdByUserId: offer.offeredByUserId,
      }).returning({ id: appointments.id });
      await tx.update(waitlistOffers).set({ status: "accepted", acceptedAt: now, appointmentId: appointment!.id, updatedAt: now }).where(eq(waitlistOffers.id, offer.id));
      await tx.update(waitlistOffers).set({ status: "taken", updatedAt: now })
        .where(and(eq(waitlistOffers.slotId, slot.id), eq(waitlistOffers.status, "offered"), ne(waitlistOffers.id, offer.id)));
      await tx.update(waitlistSlots).set({ status: "filled", filledAt: now, updatedAt: now }).where(eq(waitlistSlots.id, slot.id));
      await tx.update(waitlistEntries).set({ status: "fulfilled", fulfilledAt: now, updatedAt: now, version: sql`${waitlistEntries.version} + 1` }).where(eq(waitlistEntries.id, entry.id));
      await audit(tx, { organizationId: resolved.organizationId, actorType: "patient", action: "waitlist.offer.accepted", entityType: "waitlist_offer", entityId: offer.id,
        patientId: entry.patientId, metadata: { appointmentId: appointment!.id, slotId: slot.id } });
      await audit(tx, { organizationId: resolved.organizationId, actorType: "patient", action: "appointment.booked", entityType: "appointment", entityId: appointment!.id,
        patientId: entry.patientId, metadata: { source: "waitlist", offerId: offer.id } });
      return appointment!.id;
    });
  } catch (error) {
    if (error instanceof WaitlistError) throw error;
    const cause = (error as { cause?: { code?: string } }).cause ?? (error as { code?: string });
    if (cause.code === "23P01") throw new WaitlistError("offerTaken");
    throw error;
  }
}

export async function getWaitlistReport(ctx: ClinicContext, period: { from: string; to: string }) {
  requirePermission(ctx, "report.operational");
  const today = todayInZone(ctx.organization.timezone);
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx.execute<{ active: number; offers: number; accepted: number; refilled: number }>(sql`
      select
        (select count(*)::int from waitlist_entries e where e.organization_id = ${ctx.organizationId}::uuid and e.status = 'active' and (e.expires_on is null or e.expires_on >= ${today}::date)) as active,
        (select count(*)::int from waitlist_offers o where o.organization_id = ${ctx.organizationId}::uuid and (o.offered_at at time zone ${ctx.organization.timezone})::date between ${period.from}::date and ${period.to}::date) as offers,
        (select count(*)::int from waitlist_offers o where o.organization_id = ${ctx.organizationId}::uuid and o.status = 'accepted' and (o.accepted_at at time zone ${ctx.organization.timezone})::date between ${period.from}::date and ${period.to}::date) as accepted,
        (select count(*)::int from waitlist_slots s where s.organization_id = ${ctx.organizationId}::uuid and s.status = 'filled' and (s.filled_at at time zone ${ctx.organization.timezone})::date between ${period.from}::date and ${period.to}::date) as refilled
    `);
    return row ?? { active: 0, offers: 0, accepted: 0, refilled: 0 };
  });
}
