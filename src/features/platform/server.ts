import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { PlatformContext } from "@/server/auth/platform";
import { normalizeModules, type ProductModule } from "@/server/authz/modules";
import { db, type Tx } from "@/server/db/client";
import { organizations, staffPasswordResets } from "@/server/db/schema";
import { isClinicSource, REFERRAL_REWARD_DAYS, type ClinicSource } from "@/lib/clinic-acquisition";
import { todayInZone } from "@/lib/dates";
import { extendedTrialEnd, MAX_TRIAL_DAYS } from "@/lib/trial";
import { withDbContext } from "@/server/db/tenant";
import { EmailTakenError, registerClinic } from "@/server/services/onboarding";
import {
  FUNNEL_ACTIVE_DAYS, FUNNEL_MONTHS, FUNNEL_TIME_ZONE, isFunnelSource, recentMonths, summarizeFunnel, type FunnelSource, type FunnelSummary,
} from "./funnel";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export class PlatformError extends Error {
  constructor(public readonly code: "emailTaken" | "clinicUnavailable" | "invalidTrialDays" | "requestUnavailable" | "referralUnavailable" | "alreadyRewarded" | "extensionUnavailable") { super(code); }
}

export type PlatformClinic = {
  id: string;
  name: string;
  kind: string;
  status: string;
  ownerName: string;
  ownerEmail: string;
  enabledModules: ProductModule[];
  createdAt: Date;
  /** null = paid (or never on trial). */
  trialEndsAt: Date | null;
  /** Counts only: how much the clinic really uses the software (no patient or clinical content). */
  usage: { patients: number; appointments30d: number; invoices30d: number; lastActivityAt: Date | null };
  /** Aggregate onboarding facts only; no patient, appointment or invoice content crosses the platform boundary. */
  activation: {
    pricesReviewed: boolean;
    staffInvited: boolean;
    firstAppointment: boolean;
    firstInvoice: boolean;
    patientsImported: boolean;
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

export async function listPlatformClinics(ctx: PlatformContext): Promise<PlatformClinic[]> {
  return withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const rows = await tx.execute<{
      id: string; name: string; kind: string; status: string; owner_name: string; owner_email: string; enabled_modules: string[]; created_at: Date;
      trial_ends_at: Date | null; patients: number; appointments_30d: number; invoices_30d: number; last_activity_at: Date | null;
      activation_prices_reviewed: boolean; activation_staff_invited: boolean; activation_first_appointment: boolean;
      activation_first_invoice: boolean; activation_patients_imported: boolean;
    }>(sql`select * from app_private.platform_list_organizations_v2()`);
    return rows.map((row) => ({
      id: row.id, name: row.name, kind: row.kind, status: row.status, ownerName: row.owner_name, ownerEmail: row.owner_email,
      enabledModules: normalizeModules(row.enabled_modules), createdAt: new Date(row.created_at),
      trialEndsAt: row.trial_ends_at ? new Date(row.trial_ends_at) : null,
      usage: {
        patients: Number(row.patients), appointments30d: Number(row.appointments_30d), invoices30d: Number(row.invoices_30d),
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

/** Operator-only write on one clinic's row. Runs as "system" for the same reason as module changes. */
function asOperatorOn<T>(ctx: PlatformContext, organizationId: string, fn: (tx: Tx) => Promise<T>) {
  return withDbContext({ organizationId, userId: ctx.userId, actorType: "system" }, fn);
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

/** The clinic subscribed: no end date any more. */
export async function convertPlatformClinicToPaid(ctx: PlatformContext, organizationId: string) {
  await asOperatorOn(ctx, organizationId, async (tx) => {
    await setTrialEnd(tx, organizationId, null);
    await audit(tx, { organizationId, actorType: "platform", actorUserId: ctx.userId, action: "platform.trial.converted", entityType: "organization", entityId: organizationId, metadata: {} });
  });
}

export async function listTrialRequests(ctx: PlatformContext): Promise<TrialRequest[]> {
  return withDbContext({ userId: ctx.userId, actorType: "staff" }, async (tx) => {
    const rows = await tx.execute<{
      id: string; clinic_name: string; contact_name: string; phone: string; email: string; city: string | null; practitioners: number | null;
      message: string | null; locale: "fr" | "en" | "ar"; status: TrialRequestStatus; converted_organization_id: string | null; created_at: Date;
      source: string | null; source_detail: string | null; referred_by_organization_id: string | null; referred_by_name: string | null;
    }>(sql`select * from app_private.platform_list_trial_requests_v2()`);
    return rows.map((r) => ({
      id: r.id, clinicName: r.clinic_name, contactName: r.contact_name, phone: r.phone, email: r.email, city: r.city,
      practitioners: r.practitioners, message: r.message, locale: r.locale, status: r.status,
      convertedOrganizationId: r.converted_organization_id, createdAt: new Date(r.created_at),
      source: isClinicSource(r.source) ? r.source : null, sourceDetail: r.source_detail,
      referredBy: r.referred_by_organization_id ? { organizationId: r.referred_by_organization_id, name: r.referred_by_name ?? "" } : null,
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
  /** Free trial length; null = paid from the start. */
  trialDays?: number | null;
  /** Trial request this clinic answers (marked converted). */
  requestId?: string | null;
}, now = new Date()) {
  await assertPlatformOperator(ctx);
  const modules = normalizeModules(input.modules);
  if (input.trialDays != null) validTrialDays(input.trialDays);
  try {
    const created = await registerClinic({
      clinicName: input.clinicName, kind: input.kind, ownerFullName: input.ownerFullName, email: input.email,
      password: randomBytes(32).toString("base64url"), ownerIsDentist: input.ownerIsDentist, locale: input.locale,
      enabledModules: modules, createdByPlatformUserId: ctx.userId,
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
