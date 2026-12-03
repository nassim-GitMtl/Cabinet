import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { PlatformContext } from "@/server/auth/platform";
import { normalizeModules, type ProductModule } from "@/server/authz/modules";
import { db, type Tx } from "@/server/db/client";
import { memberships, organizations, roles, staffPasswordResets } from "@/server/db/schema";
import { isClinicSource, REFERRAL_REWARD_DAYS, type ClinicSource } from "@/lib/clinic-acquisition";
import { addDays, parseDateOnly, todayInZone } from "@/lib/dates";
import { normalizeSubscriptionLimits, SUBSCRIPTION_LIMIT_MODULE, type SubscriptionLimitKey, type SubscriptionLimits } from "@/lib/subscription-limits";
import { extendedTrialEnd, MAX_TRIAL_DAYS } from "@/lib/trial";
import { withDbContext } from "@/server/db/tenant";
import { addSpecialtyDefaults, EmailTakenError, registerClinic } from "@/server/services/onboarding";
import { normalizePracticeSpecialties, parsePracticeSpecialties, type PracticeSpecialty } from "@/lib/practice-specialties";
import {
  FUNNEL_ACTIVE_DAYS, FUNNEL_MONTHS, FUNNEL_TIME_ZONE, isFunnelSource, recentMonths, summarizeFunnel, type FunnelSource, type FunnelSummary,
} from "./funnel";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export class PlatformError extends Error {
  constructor(public readonly code: "specialtyRequired" | "emailTaken" | "clinicUnavailable" | "invalidTrialDays" | "requestUnavailable" | "referralUnavailable" | "alreadyRewarded" | "extensionUnavailable" | "invalidSubscriptionPeriod" | "invalidPayment" | "reasonRequired" | "accessUnavailable" | "invalidPlan" | "planCodeTaken" | "planUnavailable" | "invalidLimits") { super(code); }
}

export type SubscriptionPlan = {
  id: string;
  code: string;
  active: boolean;
  createdAt: Date;
  versionId: string;
  version: number;
  names: { fr: string; en: string; ar: string };
  priceMinor: number;
  currency: string;
  billingPeriodMonths: number;
  includedModules: ProductModule[];
  limits: SubscriptionLimits;
  versionReason: string;
  versionCreatedAt: Date;
};

export type PlatformClinic = {
  id: string;
  name: string;
  kind: string;
  practiceSpecialties: PracticeSpecialty[];
  status: string;
  ownerName: string;
  ownerEmail: string;
  enabledModules: ProductModule[];
  timezone: string;
  createdAt: Date;
  /** null = paid (or never on trial). */
  trialEndsAt: Date | null;
  subscription: {
    startsOn: string | null;
    paidUntil: string | null;
    access: "active" | "suspended" | "revoked";
    accessReason: string | null;
    accessChangedAt: Date | null;
    plan: null | { versionId: string; code: string; names: { fr: string; en: string; ar: string } };
    limits: SubscriptionLimits;
  };
  /** Counts only: how much the clinic really uses the software (no patient or clinical content). */
  usage: { patients: number; staff: number; sites: number; bookingLinks: number; appointments30d: number; invoices30d: number; lastActivityAt: Date | null };
  /** Aggregate onboarding facts only; no patient, appointment or invoice content crosses the platform boundary. */
  activation: {
    pricesReviewed: boolean;
    staffInvited: boolean;
    firstAppointment: boolean;
    firstInvoice: boolean;
    patientsImported: boolean;
  };
};

export type SubscriptionHistoryItem = {
  id: string;
  clinicId: string;
  action: "payment_recorded" | "period_adjusted" | "access_changed";
  paymentId: string | null;
  previousAccess: "active" | "suspended" | "revoked" | null;
  newAccess: "active" | "suspended" | "revoked";
  previousStartsOn: string | null;
  newStartsOn: string | null;
  previousPaidUntil: string | null;
  newPaidUntil: string | null;
  reason: string | null;
  actorName: string;
  occurredAt: Date;
  payment: null | {
    amountMinor: number;
    currency: string;
    method: "ccp" | "baridimob" | "bank_transfer" | "cash" | "other";
    reference: string | null;
    receivedOn: string;
  };
};

export const TRIAL_REQUEST_STATUSES = ["new", "contacted", "converted", "declined"] as const;
export type TrialRequestStatus = (typeof TRIAL_REQUEST_STATUSES)[number];
export type TrialRequest = {
  id: string; clinicName: string; contactName: string; phone: string; email: string; city: string | null;
  practitioners: number | null; message: string | null; locale: "fr" | "en" | "ar"; status: TrialRequestStatus;
  convertedOrganizationId: string | null; createdAt: Date;
  /** "How did you hear about us?" (null on requests sent before the question existed). */
  source: ClinicSource | null; sourceDetail: string | null;
  /** Clinic whose referral link brought the request. */
  referredBy: { organizationId: string; name: string } | null;
  practiceSpecialties: PracticeSpecialty[];
};

/** One request that came through a clinic's referral link, and the reward given for the clinic it became. */
export type PlatformReferral = {
  requestId: string; requestStatus: TrialRequestStatus; referrerOrganizationId: string; referrerName: string;
  referredOrganizationId: string | null;
  reward: { days: number; appliedAs: "trial_extension" | "credit"; at: Date } | null;
};

export type PlatformTrialExtensionRequest = {
  id: string;
  clinicId: string;
  clinicName: string;
  ownerName: string;
  ownerEmail: string;
  note: string | null;
  status: "pending" | "approved" | "declined";
  requestedAt: Date;
  decidedAt: Date | null;
  extensionDays: number | null;
  trialEndsAt: Date | null;
};

export type TrialAutomationSettings = {
  enabled: boolean;
  authorizedByUserId: string | null;
  updatedAt: Date;
};

async function assertPlatformOperator(ctx: PlatformContext) {
  try {
    await withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
      await tx.execute(sql`select count(*) from app_private.platform_list_organizations()`);
    });
  } catch {
    throw new PlatformError("clinicUnavailable");
  }
}

/** Platform-only commercial switch; the database function re-checks the operator on every read. */
export async function getTrialAutomationSettings(ctx: PlatformContext): Promise<TrialAutomationSettings> {
  return withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const [row] = await tx.execute<{ enabled: boolean; authorized_by_user_id: string | null; updated_at: Date }>(
      sql`select * from app_private.platform_get_trial_automation()`,
    );
    if (!row) throw new PlatformError("clinicUnavailable");
    return {
      enabled: row.enabled,
      authorizedByUserId: row.authorized_by_user_id,
      updatedAt: new Date(row.updated_at),
    };
  });
}

/** Enabling records the authorizing operator; disabling removes that authority. Both are audited in the database. */
export async function setAutoAcceptTrials(ctx: PlatformContext, enabled: boolean): Promise<void> {
  await withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const [row] = await tx.execute<{ enabled: boolean }>(
      sql`select app_private.platform_set_auto_accept_trials(${enabled}) as enabled`,
    );
    if (row?.enabled !== enabled) throw new PlatformError("clinicUnavailable");
  });
}

export async function listSubscriptionPlans(ctx: PlatformContext): Promise<SubscriptionPlan[]> {
  return withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const rows = await tx.execute<{
      plan_id: string; code: string; is_active: boolean; created_at: Date;
      version_id: string; version: number; name_fr: string; name_en: string; name_ar: string;
      price_minor: number; currency: string; billing_period_months: number; included_modules: string[];
      limits: unknown; version_reason: string; version_created_at: Date;
    }>(sql`select * from app_private.platform_list_subscription_plans()`);
    return rows.map((row) => ({
      id: row.plan_id, code: row.code, active: row.is_active, createdAt: new Date(row.created_at),
      versionId: row.version_id, version: Number(row.version),
      names: { fr: row.name_fr, en: row.name_en, ar: row.name_ar },
      priceMinor: Number(row.price_minor), currency: row.currency, billingPeriodMonths: Number(row.billing_period_months),
      includedModules: normalizeModules(row.included_modules), limits: normalizeSubscriptionLimits(row.limits),
      versionReason: row.version_reason, versionCreatedAt: new Date(row.version_created_at),
    }));
  });
}

type PlanVersionInput = {
  names: { fr: string; en: string; ar: string };
  priceMinor: number;
  currency: string;
  billingPeriodMonths: number;
  modules: readonly string[];
  limits: SubscriptionLimits;
  reason: string;
};

function validatedPlanInput(input: PlanVersionInput) {
  const names = { fr: input.names.fr.trim(), en: input.names.en.trim(), ar: input.names.ar.trim() };
  const currency = input.currency.trim().toUpperCase();
  const reason = input.reason.trim();
  const limits = normalizeSubscriptionLimits(input.limits);
  const modules = normalizeModules(input.modules);
  if (Object.values(names).some((name) => !name || name.length > 120)
      || !Number.isSafeInteger(input.priceMinor) || input.priceMinor < 0
      || !/^[A-Z]{3}$/.test(currency)
      || !Number.isInteger(input.billingPeriodMonths) || input.billingPeriodMonths < 1 || input.billingPeriodMonths > 36
      || !reason || reason.length > 1000
      || Object.keys(limits).length !== Object.keys(input.limits).length
      || Object.keys(limits).some((key) => !modules.includes(SUBSCRIPTION_LIMIT_MODULE[key as SubscriptionLimitKey]))) throw new PlatformError("invalidPlan");
  return { names, currency, reason, limits, modules };
}

const moduleSql = (modules: readonly string[]) => sql`ARRAY[${sql.join(modules.map((value) => sql`${value}`), sql`, `)}]::text[]`;

export async function createSubscriptionPlan(ctx: PlatformContext, code: string, input: PlanVersionInput) {
  const plan = validatedPlanInput(input);
  const normalizedCode = code.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,39}$/.test(normalizedCode)) throw new PlatformError("invalidPlan");
  try {
    return await withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
      const [row] = await tx.execute<{ plan_id: string; version_id: string }>(sql`
        select * from app_private.platform_create_subscription_plan(
          ${normalizedCode}, ${plan.names.fr}, ${plan.names.en}, ${plan.names.ar}, ${input.priceMinor}::bigint,
          ${plan.currency}, ${input.billingPeriodMonths}::int, ${moduleSql(plan.modules)}, ${JSON.stringify(plan.limits)}::jsonb, ${plan.reason}
        )`);
      if (!row) throw new PlatformError("invalidPlan");
      return { id: row.plan_id, versionId: row.version_id };
    });
  } catch (error) {
    if (error instanceof PlatformError) throw error;
    const e = error as { code?: string; cause?: { code?: string } };
    if ((e.cause?.code ?? e.code) === "23505") throw new PlatformError("planCodeTaken");
    throw error;
  }
}

export async function addSubscriptionPlanVersion(ctx: PlatformContext, planId: string, input: PlanVersionInput) {
  const plan = validatedPlanInput(input);
  const [row] = await withDbContext({ userId: ctx.userId, actorType: "staff" }, (tx) => tx.execute<{ version_id: string; version: number }>(sql`
    select * from app_private.platform_add_subscription_plan_version(
      ${planId}::uuid, ${plan.names.fr}, ${plan.names.en}, ${plan.names.ar}, ${input.priceMinor}::bigint,
      ${plan.currency}, ${input.billingPeriodMonths}::int, ${moduleSql(plan.modules)}, ${JSON.stringify(plan.limits)}::jsonb, ${plan.reason}
    )`));
  if (!row) throw new PlatformError("planUnavailable");
  return { id: row.version_id, version: Number(row.version) };
}

export async function setSubscriptionPlanActive(ctx: PlatformContext, planId: string, active: boolean, reason: string) {
  const normalized = reason.trim();
  if (!normalized || normalized.length > 1000) throw new PlatformError("reasonRequired");
  const [row] = await withDbContext({ userId: ctx.userId, actorType: "staff" }, (tx) => tx.execute<{ changed: boolean }>(sql`
    select app_private.platform_set_subscription_plan_active(${planId}::uuid, ${active}, ${normalized}) as changed`));
  if (!row?.changed) throw new PlatformError("planUnavailable");
}

export async function listPlatformClinics(ctx: PlatformContext): Promise<PlatformClinic[]> {
  return withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const rows = await tx.execute<{
      id: string; name: string; kind: string; status: string; owner_name: string; owner_email: string; enabled_modules: string[]; created_at: Date;
      trial_ends_at: Date | null; patients: number; appointments_30d: number; invoices_30d: number; last_activity_at: Date | null;
      activation_prices_reviewed: boolean; activation_staff_invited: boolean; activation_first_appointment: boolean;
      activation_first_invoice: boolean; activation_patients_imported: boolean;
      timezone: string; subscription_starts_on: string | null; subscription_paid_until: string | null;
      subscription_access: "active" | "suspended" | "revoked"; subscription_access_reason: string | null;
      subscription_access_changed_at: Date | null; subscription_plan_version_id: string | null; subscription_plan_code: string | null;
      subscription_plan_name_fr: string | null; subscription_plan_name_en: string | null; subscription_plan_name_ar: string | null;
      subscription_limits: unknown; staff_count: number; site_count: number; booking_link_count: number;
      practice_specialties: string[];
    }>(sql`select * from app_private.platform_list_organizations_v5()`);
    return rows.map((row) => ({
      id: row.id, name: row.name, kind: row.kind, practiceSpecialties: normalizePracticeSpecialties(row.practice_specialties), status: row.status, ownerName: row.owner_name, ownerEmail: row.owner_email,
      enabledModules: normalizeModules(row.enabled_modules), createdAt: new Date(row.created_at),
      timezone: row.timezone,
      trialEndsAt: row.trial_ends_at ? new Date(row.trial_ends_at) : null,
      subscription: {
        startsOn: row.subscription_starts_on,
        paidUntil: row.subscription_paid_until,
        access: row.subscription_access,
        accessReason: row.subscription_access_reason,
        accessChangedAt: row.subscription_access_changed_at ? new Date(row.subscription_access_changed_at) : null,
        plan: row.subscription_plan_version_id && row.subscription_plan_code ? {
          versionId: row.subscription_plan_version_id, code: row.subscription_plan_code,
          names: { fr: row.subscription_plan_name_fr ?? row.subscription_plan_code, en: row.subscription_plan_name_en ?? row.subscription_plan_code, ar: row.subscription_plan_name_ar ?? row.subscription_plan_code },
        } : null,
        limits: normalizeSubscriptionLimits(row.subscription_limits),
      },
      usage: {
        patients: Number(row.patients), staff: Number(row.staff_count), sites: Number(row.site_count), bookingLinks: Number(row.booking_link_count),
        appointments30d: Number(row.appointments_30d), invoices30d: Number(row.invoices_30d),
        lastActivityAt: row.last_activity_at ? new Date(row.last_activity_at) : null,
      },
      activation: {
        pricesReviewed: row.activation_prices_reviewed,
        staffInvited: row.activation_staff_invited,
        firstAppointment: row.activation_first_appointment,
        firstInvoice: row.activation_first_invoice,
        patientsImported: row.activation_patients_imported,
      },
    }));
  });
}

export async function setPlatformClinicModules(ctx: PlatformContext, organizationId: string, modules: readonly string[]) {
  const enabled = normalizeModules(modules);
  // Not a clinic staff action: on the online copy of a clinic run from its clinic computer, staff writes are refused
  // (sync_writer_guard), but the operator's module change must apply (and is then synced to the clinic computer).
  return withDbContext({ organizationId, userId: ctx.userId, actorType: "system" }, async (tx) => {
    const moduleArray = sql`ARRAY[${sql.join(enabled.map((value) => sql`${value}`), sql`, `)}]::text[]`;
    const rows = await tx.execute<{ organization_id: string }>(sql`select app_private.platform_set_modules(${organizationId}::uuid, ${moduleArray}) as organization_id`);
    if (!rows[0]?.organization_id) throw new PlatformError("clinicUnavailable");
    await audit(tx, { organizationId, actorType: "platform", actorUserId: ctx.userId, action: "platform.modules.updated", entityType: "organization", entityId: organizationId, metadata: { enabledModules: enabled } });
  });
}

/**
 * Operator-only recovery for the protected clinic owner account. The operator receives a single-use link,
 * never the password. A new link immediately revokes every older recovery link for that account.
 */
export async function createPlatformOwnerPasswordReset(ctx: PlatformContext, organizationId: string, opts: { resetMfa: boolean }) {
  await assertPlatformOperator(ctx);
  return asOperatorOn(ctx, organizationId, async (tx) => {
    const [owner] = await tx.select({ userId: memberships.userId, membershipId: memberships.id })
      .from(memberships)
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "active"), eq(roles.key, "owner")))
      .limit(1);
    if (!owner) throw new PlatformError("clinicUnavailable");

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 24 * 3_600_000);
    const now = new Date();
    await tx.update(staffPasswordResets).set({ revokedAt: now })
      .where(and(eq(staffPasswordResets.userId, owner.userId), isNull(staffPasswordResets.usedAt), isNull(staffPasswordResets.revokedAt)));
    const [reset] = await tx.insert(staffPasswordResets).values({
      userId: owner.userId,
      tokenHash: hash(token),
      channel: "server_command",
      issuedByUserId: ctx.userId,
      resetMfa: opts.resetMfa,
      expiresAt,
    }).returning({ id: staffPasswordResets.id });
    await audit(tx, {
      organizationId,
      actorType: "platform",
      actorUserId: ctx.userId,
      action: "platform.owner_password_reset_link.created",
      entityType: "membership",
      entityId: owner.membershipId,
      metadata: { resetId: reset!.id, resetMfa: opts.resetMfa },
    });
    return { token, expiresAt };
  });
}

/**
 * Operator only: the specialties a clinic practises. Added specialties bring their roles, price list, note templates and
 * appointment types; removing one only hides its tools (docs/SPECIALTIES.md), nothing is deleted.
 */
export async function setPlatformClinicSpecialties(ctx: PlatformContext, organizationId: string, values: readonly string[]) {
  const specialties = parsePracticeSpecialties(values);
  if (!specialties.length) throw new PlatformError("specialtyRequired");
  // "system" for the same reason as module changes (the clinic computer's online copy refuses staff writes).
  return withDbContext({ organizationId, userId: ctx.userId, actorType: "system" }, async (tx) => {
    const specialtyArray = sql`ARRAY[${sql.join(specialties.map((value) => sql`${value}`), sql`, `)}]::text[]`;
    const rows = await tx.execute<{ organization_id: string | null }>(
      sql`select app_private.platform_set_practice_specialties(${organizationId}::uuid, ${specialtyArray}) as organization_id`);
    if (!rows[0]?.organization_id) throw new PlatformError("clinicUnavailable");
    // The owner is the protected fallback administrator and always receives every active clinic specialty.
    await tx.execute(sql`update public.memberships m
      set practice_specialties = ${specialtyArray}
      from public.roles r
      where m.role_id = r.id and r.key = 'owner' and m.organization_id = ${organizationId}::uuid`);
    await addSpecialtyDefaults(tx, organizationId, ctx.userId, specialties);
    await audit(tx, { organizationId, actorType: "platform", actorUserId: ctx.userId, action: "platform.specialties.updated", entityType: "organization", entityId: organizationId, metadata: { practiceSpecialties: specialties } });
  });
}

/** Operator-only write on one clinic's row. Runs as "system" for the same reason as module changes. */
function asOperatorOn<T>(ctx: PlatformContext, organizationId: string, fn: (tx: Tx) => Promise<T>) {
  return withDbContext({ organizationId, userId: ctx.userId, actorType: "system" }, fn);
}

export async function assignSubscriptionPlan(
  ctx: PlatformContext,
  organizationId: string,
  planVersionId: string,
  limits: SubscriptionLimits,
  reason: string,
) {
  const normalizedLimits = normalizeSubscriptionLimits(limits);
  const normalizedReason = reason.trim();
  if (Object.keys(normalizedLimits).length !== Object.keys(limits).length) throw new PlatformError("invalidLimits");
  if (!normalizedReason || normalizedReason.length > 1000) throw new PlatformError("reasonRequired");
  try {
    return await asOperatorOn(ctx, organizationId, async (tx) => {
      const [row] = await tx.execute<{ organization_id: string; plan_version_id: string }>(sql`
        select * from app_private.platform_assign_subscription_plan(
          ${organizationId}::uuid, ${planVersionId}::uuid, ${JSON.stringify(normalizedLimits)}::jsonb, ${normalizedReason}
        )`);
      if (!row) throw new PlatformError("planUnavailable");
      await audit(tx, {
        organizationId, actorType: "platform", actorUserId: ctx.userId,
        action: "platform.subscription_plan.assigned", entityType: "organization", entityId: organizationId,
        metadata: { planVersionId, limits: normalizedLimits },
      });
      return row.plan_version_id;
    });
  } catch (error) {
    if (error instanceof PlatformError) throw error;
    const message = (error as { message?: string; cause?: { message?: string } }).cause?.message ?? (error as Error).message;
    if (message.includes("invalid subscription plan assignment")) throw new PlatformError("invalidLimits");
    throw error;
  }
}

async function setTrialEnd(tx: Tx, organizationId: string, endsAt: Date | null) {
  const rows = await tx.execute<{ organization_id: string | null }>(
    sql`select app_private.platform_set_trial(${organizationId}::uuid, ${endsAt ? endsAt.toISOString() : null}::timestamptz) as organization_id`);
  if (!rows[0]?.organization_id) throw new PlatformError("clinicUnavailable");
}

function validTrialDays(days: number) {
  if (!Number.isInteger(days) || days < 1 || days > MAX_TRIAL_DAYS) throw new PlatformError("invalidTrialDays");
}

/** Adds days to a clinic's trial (from its current end while running, from now once over). Reopens an expired clinic. */
export async function extendPlatformTrial(ctx: PlatformContext, organizationId: string, days: number, now = new Date()) {
  validTrialDays(days);
  return asOperatorOn(ctx, organizationId, async (tx) => {
    const [org] = await tx.select({ trialEndsAt: organizations.trialEndsAt }).from(organizations).where(eq(organizations.id, organizationId));
    if (!org) throw new PlatformError("clinicUnavailable");
    const endsAt = extendedTrialEnd(org.trialEndsAt, days, now);
    await setTrialEnd(tx, organizationId, endsAt);
    await audit(tx, { organizationId, actorType: "platform", actorUserId: ctx.userId, action: "platform.trial.extended", entityType: "organization", entityId: organizationId, metadata: { days, trialEndsAt: endsAt.toISOString() } });
    return endsAt;
  });
}

/** Compatibility entry point: conversion now always creates a bounded 30-day period instead of an endless paid state. */
export async function convertPlatformClinicToPaid(ctx: PlatformContext, organizationId: string, now = new Date()) {
  const startsOn = todayInZone("Africa/Algiers", now);
  return adjustSubscriptionPeriod(ctx, organizationId, { startsOn, paidUntil: addDays(startsOn, 29), reason: "Initial paid period" });
}

const SUBSCRIPTION_METHODS = ["ccp", "baridimob", "bank_transfer", "cash", "other"] as const;
type SubscriptionPaymentMethod = (typeof SUBSCRIPTION_METHODS)[number];
type SubscriptionAccess = "active" | "suspended" | "revoked";

function validSubscriptionPeriod(startsOn: string, paidUntil: string) {
  if (!parseDateOnly(startsOn) || !parseDateOnly(paidUntil) || paidUntil < startsOn) {
    throw new PlatformError("invalidSubscriptionPeriod");
  }
}

/** Immutable manual receipt plus the exact paid period. Recording it converts trials and restores active access. */
export async function recordSubscriptionPayment(ctx: PlatformContext, organizationId: string, input: {
  amountMinor: number;
  currency: string;
  method: SubscriptionPaymentMethod;
  reference: string | null;
  receivedOn: string;
  startsOn: string;
  paidUntil: string;
  note: string | null;
}) {
  validSubscriptionPeriod(input.startsOn, input.paidUntil);
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || !/^[A-Z]{3}$/.test(input.currency)
      || !SUBSCRIPTION_METHODS.includes(input.method) || !parseDateOnly(input.receivedOn)
      || (input.reference?.trim().length ?? 0) > 160 || (input.note?.length ?? 0) > 1000) {
    throw new PlatformError("invalidPayment");
  }
  return asOperatorOn(ctx, organizationId, async (tx) => {
    const [row] = await tx.execute<{ payment_id: string; paid_until: string }>(sql`
      select * from app_private.platform_record_subscription_payment(
        ${organizationId}::uuid, ${input.amountMinor}::bigint, ${input.currency}, ${input.method},
        ${input.reference?.trim() || null}, ${input.receivedOn}::date, ${input.startsOn}::date,
        ${input.paidUntil}::date, ${input.note?.trim() || null}
      )`);
    if (!row?.payment_id) throw new PlatformError("clinicUnavailable");
    await audit(tx, {
      organizationId, actorType: "platform", actorUserId: ctx.userId,
      action: "platform.subscription.payment_recorded", entityType: "subscription_payment", entityId: row.payment_id,
      metadata: { startsOn: input.startsOn, paidUntil: input.paidUntil, method: input.method },
    });
    return { id: row.payment_id, paidUntil: row.paid_until };
  });
}

/** Corrects the commercial dates without inventing a receipt; the reason and old/new values remain in history. */
export async function adjustSubscriptionPeriod(ctx: PlatformContext, organizationId: string, input: {
  startsOn: string;
  paidUntil: string;
  reason: string;
}) {
  validSubscriptionPeriod(input.startsOn, input.paidUntil);
  const reason = input.reason.trim();
  if (!reason || reason.length > 1000) throw new PlatformError("reasonRequired");
  return asOperatorOn(ctx, organizationId, async (tx) => {
    const [row] = await tx.execute<{ organization_id: string; paid_until: string }>(sql`
      select * from app_private.platform_adjust_subscription_period(
        ${organizationId}::uuid, ${input.startsOn}::date, ${input.paidUntil}::date, ${reason}
      )`);
    if (!row?.organization_id) throw new PlatformError("clinicUnavailable");
    await audit(tx, {
      organizationId, actorType: "platform", actorUserId: ctx.userId,
      action: "platform.subscription.period_adjusted", entityType: "organization", entityId: organizationId,
      metadata: { startsOn: input.startsOn, paidUntil: input.paidUntil },
    });
    return row.paid_until;
  });
}

/** Suspended clinics stay view/export-only; revoked clinics cannot resolve a clinic context. */
export async function setSubscriptionAccess(ctx: PlatformContext, organizationId: string, access: SubscriptionAccess, reason: string) {
  const normalized = reason.trim();
  if (!(["active", "suspended", "revoked"] as const).includes(access)) throw new PlatformError("accessUnavailable");
  if (!normalized || normalized.length > 1000) throw new PlatformError("reasonRequired");
  return asOperatorOn(ctx, organizationId, async (tx) => {
    const [row] = await tx.execute<{ organization_id: string; access: SubscriptionAccess }>(sql`
      select * from app_private.platform_set_subscription_access(${organizationId}::uuid, ${access}, ${normalized})`);
    if (!row?.organization_id) throw new PlatformError("clinicUnavailable");
    await audit(tx, {
      organizationId, actorType: "platform", actorUserId: ctx.userId,
      action: access === "active" ? "platform.subscription.reactivated" : access === "suspended" ? "platform.subscription.suspended" : "platform.subscription.revoked",
      entityType: "organization", entityId: organizationId, metadata: { access },
    });
    return row.access;
  });
}

/** Metadata-only commercial history for the operator console. */
export async function listSubscriptionHistory(ctx: PlatformContext): Promise<SubscriptionHistoryItem[]> {
  return withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const rows = await tx.execute<{
      id: string; clinic_id: string; action: SubscriptionHistoryItem["action"]; payment_id: string | null;
      previous_access: SubscriptionHistoryItem["previousAccess"]; new_access: SubscriptionHistoryItem["newAccess"];
      previous_starts_on: string | null; new_starts_on: string | null;
      previous_paid_until: string | null; new_paid_until: string | null; reason: string | null;
      actor_name: string; occurred_at: Date; amount_minor: number | null; currency: string | null;
      method: SubscriptionPaymentMethod | null; reference: string | null; received_on: string | null;
    }>(sql`select * from app_private.platform_list_subscription_history()`);
    return rows.map((row) => ({
      id: row.id, clinicId: row.clinic_id, action: row.action, paymentId: row.payment_id,
      previousAccess: row.previous_access, newAccess: row.new_access,
      previousStartsOn: row.previous_starts_on, newStartsOn: row.new_starts_on,
      previousPaidUntil: row.previous_paid_until, newPaidUntil: row.new_paid_until,
      reason: row.reason, actorName: row.actor_name, occurredAt: new Date(row.occurred_at),
      payment: row.payment_id && row.amount_minor !== null && row.currency && row.method && row.received_on ? {
        amountMinor: Number(row.amount_minor), currency: row.currency, method: row.method,
        reference: row.reference, receivedOn: row.received_on,
      } : null,
    }));
  });
}

export async function listTrialRequests(ctx: PlatformContext): Promise<TrialRequest[]> {
  return withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const rows = await tx.execute<{
      id: string; clinic_name: string; contact_name: string; phone: string; email: string; city: string | null; practitioners: number | null;
      message: string | null; locale: "fr" | "en" | "ar"; status: TrialRequestStatus; converted_organization_id: string | null; created_at: Date;
      source: string | null; source_detail: string | null; referred_by_organization_id: string | null; referred_by_name: string | null;
      practice_specialties: string[];
    }>(sql`select * from app_private.platform_list_trial_requests_v3()`);
    return rows.map((r) => ({
      id: r.id, clinicName: r.clinic_name, contactName: r.contact_name, phone: r.phone, email: r.email, city: r.city,
      practitioners: r.practitioners, message: r.message, locale: r.locale, status: r.status,
      convertedOrganizationId: r.converted_organization_id, createdAt: new Date(r.created_at),
      source: isClinicSource(r.source) ? r.source : null, sourceDetail: r.source_detail,
      referredBy: r.referred_by_organization_id ? { organizationId: r.referred_by_organization_id, name: r.referred_by_name ?? "" } : null,
      practiceSpecialties: normalizePracticeSpecialties(r.practice_specialties),
    }));
  });
}

/** Monthly conversion funnel (request → clinic → active → paying) by acquisition source. Counts only. */
export async function getConversionFunnel(ctx: PlatformContext, now = new Date()): Promise<FunnelSummary> {
  const rows = await withDbContext({ userId: ctx.userId, actorType: "staff" }, (tx) => tx.execute<{
    month: string; source: string; requests: number; clinics_created: number; clinics_active: number; clinics_paying: number;
  }>(sql`select * from app_private.platform_conversion_funnel(${FUNNEL_MONTHS}::int, ${FUNNEL_ACTIVE_DAYS}::int)`));
  return summarizeFunnel(
    rows.filter((r) => isFunnelSource(r.source)).map((r) => ({
      month: r.month, source: r.source as FunnelSource, requests: Number(r.requests),
      created: Number(r.clinics_created), active: Number(r.clinics_active), paying: Number(r.clinics_paying),
    })),
    recentMonths(todayInZone(FUNNEL_TIME_ZONE, now), FUNNEL_MONTHS),
  );
}

/** Commercial inbox only: clinic identity, owner contact, request note and trial dates; never tenant records. */
export async function listTrialExtensionRequests(ctx: PlatformContext): Promise<PlatformTrialExtensionRequest[]> {
  return withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const rows = await tx.execute<{
      id: string; clinic_id: string; clinic_name: string; owner_name: string; owner_email: string; note: string | null;
      status: "pending" | "approved" | "declined"; requested_at: Date; decided_at: Date | null;
      extension_days: number | null; trial_ends_at: Date | null;
    }>(sql`select * from app_private.platform_list_trial_extension_requests()`);
    return rows.map((row) => ({
      id: row.id, clinicId: row.clinic_id, clinicName: row.clinic_name, ownerName: row.owner_name ?? "",
      ownerEmail: row.owner_email ?? "", note: row.note, status: row.status, requestedAt: new Date(row.requested_at),
      decidedAt: row.decided_at ? new Date(row.decided_at) : null,
      extensionDays: row.extension_days === null ? null : Number(row.extension_days),
      trialEndsAt: row.trial_ends_at ? new Date(row.trial_ends_at) : null,
    }));
  });
}

/** One-way operator decision. Approval and extension are atomic in the database. */
export async function decideTrialExtensionRequest(
  ctx: PlatformContext,
  requestId: string,
  decision: "approved" | "declined",
  days: number | null = decision === "approved" ? 14 : null,
) {
  if (decision === "approved") validTrialDays(days ?? 0);
  if (decision === "declined" && days !== null) throw new PlatformError("extensionUnavailable");
  const request = (await listTrialExtensionRequests(ctx)).find((item) => item.id === requestId);
  if (!request || request.status !== "pending") throw new PlatformError("extensionUnavailable");
  try {
    return await asOperatorOn(ctx, request.clinicId, async (tx) => {
      const [row] = await tx.execute<{ clinic_id: string; trial_ends_at: Date | null }>(sql`
        select * from app_private.platform_decide_trial_extension_request(${requestId}::uuid, ${decision}, ${days}::int)`);
      if (!row?.clinic_id) throw new PlatformError("extensionUnavailable");
      await audit(tx, {
        organizationId: row.clinic_id, actorType: "platform", actorUserId: ctx.userId,
        action: decision === "approved" ? "platform.trial.extension.approved" : "platform.trial.extension.declined",
        entityType: "trial_extension_request", entityId: requestId,
        metadata: decision === "approved" ? { days, trialEndsAt: new Date(row.trial_ends_at!).toISOString() } : {},
      });
      return { organizationId: row.clinic_id, trialEndsAt: row.trial_ends_at ? new Date(row.trial_ends_at) : null };
    });
  } catch (error) {
    if (error instanceof PlatformError) throw error;
    const e = error as { code?: string; cause?: { code?: string } };
    if ((e.cause?.code ?? e.code) === "P0002") throw new PlatformError("extensionUnavailable");
    throw error;
  }
}

export async function listReferrals(ctx: PlatformContext): Promise<PlatformReferral[]> {
  return withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const rows = await tx.execute<{
      request_id: string; request_status: TrialRequestStatus; referrer_organization_id: string; referrer_name: string;
      referred_organization_id: string | null; reward_days: number | null; reward_applied_as: "trial_extension" | "credit" | null; rewarded_at: Date | null;
    }>(sql`select * from app_private.platform_list_referrals()`);
    return rows.map((r) => ({
      requestId: r.request_id, requestStatus: r.request_status, referrerOrganizationId: r.referrer_organization_id, referrerName: r.referrer_name,
      referredOrganizationId: r.referred_organization_id,
      reward: r.reward_days && r.reward_applied_as && r.rewarded_at ? { days: r.reward_days, appliedAs: r.reward_applied_as, at: new Date(r.rewarded_at) } : null,
    }));
  });
}

/**
 * Thanks the clinic that referred `referredOrganizationId` (once per referred clinic): the days go to its trial, or are
 * recorded as a credit for its next renewal when it already pays. Audited in the referring clinic's activity.
 */
export async function rewardReferrer(ctx: PlatformContext, referredOrganizationId: string, days: number = REFERRAL_REWARD_DAYS) {
  validTrialDays(days);
  const link = (await listReferrals(ctx)).find((r) => r.referredOrganizationId === referredOrganizationId);
  if (!link) throw new PlatformError("referralUnavailable");
  if (link.reward) throw new PlatformError("alreadyRewarded");
  try {
    return await asOperatorOn(ctx, link.referrerOrganizationId, async (tx) => {
      const [row] = await tx.execute<{ applied_as: "trial_extension" | "credit"; trial_ends_at: Date | null }>(sql`
        select * from app_private.platform_record_referral_reward(${referredOrganizationId}::uuid, ${link.referrerOrganizationId}::uuid, ${days}::int)`);
      const result = { appliedAs: row!.applied_as, trialEndsAt: row!.trial_ends_at ? new Date(row!.trial_ends_at) : null };
      await audit(tx, {
        organizationId: link.referrerOrganizationId, actorType: "platform", actorUserId: ctx.userId, action: "platform.referral.rewarded",
        entityType: "organization", entityId: link.referrerOrganizationId,
        metadata: { days, appliedAs: result.appliedAs, referredOrganizationId, trialEndsAt: result.trialEndsAt?.toISOString() ?? null },
      });
      return result;
    });
  } catch (error) {
    // The same reward recorded meanwhile (double click, second operator).
    const e = error as { code?: string; cause?: { code?: string } };
    if ((e.cause?.code ?? e.code) === "23505") throw new PlatformError("alreadyRewarded");
    throw error;
  }
}

export async function setTrialRequestStatus(ctx: PlatformContext, requestId: string, status: TrialRequestStatus, organizationId: string | null = null) {
  if (!TRIAL_REQUEST_STATUSES.includes(status)) throw new PlatformError("requestUnavailable");
  const rows = await withDbContext({ userId: ctx.userId, actorType: "staff" }, (tx) =>
    tx.execute<{ found: boolean }>(sql`select app_private.platform_update_trial_request(${requestId}::uuid, ${status}, ${organizationId}::uuid) as found`));
  if (!rows[0]?.found) throw new PlatformError("requestUnavailable");
}

export async function provisionPlatformClinic(ctx: PlatformContext, input: {
  clinicName: string; kind: "solo" | "group" | "specialist" | "pediatric" | "multi_branch";
  ownerFullName: string; email: string; ownerIsDentist: boolean; locale: "fr" | "en" | "ar"; modules: readonly string[];
  /** Specialties practised (at least one). */
  practiceSpecialties: readonly string[];
  /** Free trial length; null = paid from the start. */
  trialDays?: number | null;
  /** Trial request this clinic answers (marked converted). */
  requestId?: string | null;
  /** Explicit paid period. Older callers receive a bounded 30-day period rather than an unlimited subscription. */
  paidStartsOn?: string | null;
  paidUntil?: string | null;
}, now = new Date()) {
  await assertPlatformOperator(ctx);
  const modules = normalizeModules(input.modules);
  const practiceSpecialties = parsePracticeSpecialties(input.practiceSpecialties);
  if (!practiceSpecialties.length) throw new PlatformError("specialtyRequired");
  if (input.trialDays != null) validTrialDays(input.trialDays);
  try {
    const created = await registerClinic({
      clinicName: input.clinicName, kind: input.kind, ownerFullName: input.ownerFullName, email: input.email,
      password: randomBytes(32).toString("base64url"), ownerIsDentist: input.ownerIsDentist, locale: input.locale,
      enabledModules: modules, createdByPlatformUserId: ctx.userId, practiceSpecialties,
    });
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 7 * 86_400_000);
    await db.insert(staffPasswordResets).values({
      userId: created.userId, tokenHash: hash(token), channel: "server_command", issuedByUserId: ctx.userId, expiresAt,
    });
    if (input.trialDays != null) {
      const trialEndsAt = new Date(now.getTime() + input.trialDays * 86_400_000);
      await asOperatorOn(ctx, created.organizationId, async (tx) => {
        await setTrialEnd(tx, created.organizationId, trialEndsAt);
        await audit(tx, { organizationId: created.organizationId, actorType: "platform", actorUserId: ctx.userId, action: "platform.trial.started", entityType: "organization", entityId: created.organizationId, metadata: { days: input.trialDays, trialEndsAt: trialEndsAt.toISOString() } });
      });
    } else {
      const startsOn = input.paidStartsOn ?? todayInZone("Africa/Algiers", now);
      const paidUntil = input.paidUntil ?? addDays(startsOn, 29);
      await adjustSubscriptionPeriod(ctx, created.organizationId, { startsOn, paidUntil, reason: "Initial paid period" });
    }
    // The clinic exists by now: a request that vanished meanwhile must not hide its activation link.
    if (input.requestId) {
      await setTrialRequestStatus(ctx, input.requestId, "converted", created.organizationId).catch((error) => {
        if (!(error instanceof PlatformError)) throw error;
      });
    }
    return { ...created, token, expiresAt };
  } catch (error) {
    if (error instanceof EmailTakenError) throw new PlatformError("emailTaken");
    throw error;
  }
}
