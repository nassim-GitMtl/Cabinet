import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { listReferrals, listTrialRequests, provisionPlatformClinic, rewardReferrer } from "@/features/platform/server";
import { getReferralSummary } from "@/features/referrals/server";
import { submitTrialRequest, type TrialRequestInput } from "@/features/trials/server";
import { ForbiddenError } from "@/server/auth/context";
import { db } from "@/server/db/client";
import { organizations, referralCodes, referralRewards, users } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const DAY = 86_400_000;
const randomIp = () => `203.0.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;
const request = (over: Partial<TrialRequestInput> = {}): TrialRequestInput => ({
  clinicName: "Cabinet Recommandé", contactName: "Dr Nadia Filleule", phone: "0661 22 33 44", email: `filleul-${randomUUID()}@example.test`,
  city: "Oran", practitioners: 1, message: null, locale: "fr", source: "colleague", sourceDetail: null, referralCode: null, practiceSpecialties: ["dentistry"], ...over,
});

async function operator() {
  const home = await makeClinic("Parrainage Operateur");
  await db.update(users).set({ platformRole: "operator" }).where(eq(users.id, home.userId));
  return { userId: home.userId, fullName: "Operator", email: home.user.email };
}

const trialEnd = async (organizationId: string) => (await withDbContext({ organizationId, actorType: "system" }, (tx) =>
  tx.select({ trialEndsAt: organizations.trialEndsAt }).from(organizations).where(eq(organizations.id, organizationId))))[0]!.trialEndsAt;
const setTrialEnd = (organizationId: string, trialEndsAt: Date | null) =>
  withDbContext({ organizationId, actorType: "system" }, (tx) => tx.update(organizations).set({ trialEndsAt }).where(eq(organizations.id, organizationId)));

/** A referred request turned into a clinic by the operator. */
async function referredClinic(ctx: Awaited<ReturnType<typeof operator>>, code: string) {
  const { id: requestId } = await submitTrialRequest(request({ referralCode: code.toLowerCase() }), randomIp());
  const created = await provisionPlatformClinic(ctx, {
    clinicName: "Cabinet Filleul", kind: "solo", ownerFullName: "Dr Nadia Filleule", email: `owner-${randomUUID()}@example.test`,
    ownerIsDentist: true, locale: "fr", practiceSpecialties: ["dentistry"], modules: ["billing"], trialDays: 30, requestId,
  });
  return { requestId, organizationId: created.organizationId };
}

describe("clinic referrals", () => {
  it("gives each clinic one stable code and credits requests sent through its link", async () => {
    const referrer = await makeClinic("Cabinet Parrain");
    const first = await getReferralSummary(referrer);
    expect(first).toEqual({ code: expect.stringMatching(/^[A-Z0-9]{8}$/), requests: 0, joined: 0, rewardDaysApplied: 0, rewardDaysCredit: 0 });
    expect((await getReferralSummary(referrer)).code).toBe(first.code);
    const other = await makeClinic("Cabinet Autre Parrain");
    expect((await getReferralSummary(other)).code).not.toBe(first.code);
    const reception = contextFor({ userId: referrer.userId, organizationId: referrer.organizationId }, "receptionist");
    await expect(getReferralSummary(reception)).rejects.toBeInstanceOf(ForbiddenError);

    const ctx = await operator();
    const { id: viaLink } = await submitTrialRequest(request({ referralCode: ` ${first.code.toLowerCase()} `, source: "other", sourceDetail: "Groupe dentistes Oran" }), randomIp());
    const { id: unknownCode } = await submitTrialRequest(request({ referralCode: "ZZZZ9999" }), randomIp());
    const inbox = await listTrialRequests(ctx);
    expect(inbox.find((r) => r.id === viaLink)).toMatchObject({
      source: "other", sourceDetail: "Groupe dentistes Oran", referredBy: { organizationId: referrer.organizationId, name: "Cabinet Parrain" },
    });
    // An unknown code is simply not credited; the request is still received.
    expect(inbox.find((r) => r.id === unknownCode)).toMatchObject({ source: "colleague", sourceDetail: null, referredBy: null });
    expect(await getReferralSummary(referrer)).toMatchObject({ requests: 1, joined: 0 });

    // "How did you hear about us?" is required; the detail is only kept for "other".
    await expect(submitTrialRequest(request({ source: null }), randomIp())).rejects.toMatchObject({ code: "invalid", fields: { source: "required" } });
    const { id: detailIgnored } = await submitTrialRequest(request({ source: "facebook", sourceDetail: "ignored" }), randomIp());
    expect((await listTrialRequests(ctx)).find((r) => r.id === detailIgnored)).toMatchObject({ source: "facebook", sourceDetail: null });
  });

  it("rewards the referring clinic once: trial days while on trial, a credit once it pays", async () => {
    const ctx = await operator();
    const now = Date.now();
    const onTrial = await makeClinic("Parrain En Essai");
    await setTrialEnd(onTrial.organizationId, new Date(now + 5 * DAY));
    const a = await referredClinic(ctx, (await getReferralSummary(onTrial)).code);
    const link = (await listReferrals(ctx)).find((r) => r.referredOrganizationId === a.organizationId)!;
    expect(link).toMatchObject({ referrerOrganizationId: onTrial.organizationId, requestStatus: "converted", reward: null });
    expect(await getReferralSummary(onTrial)).toMatchObject({ requests: 1, joined: 1 });

    const given = await rewardReferrer(ctx, a.organizationId);
    expect(given.appliedAs).toBe("trial_extension");
    expect(Math.abs((await trialEnd(onTrial.organizationId))!.getTime() - (now + 35 * DAY))).toBeLessThan(60_000);
    await expect(rewardReferrer(ctx, a.organizationId)).rejects.toMatchObject({ code: "alreadyRewarded" });
    expect((await listReferrals(ctx)).find((r) => r.referredOrganizationId === a.organizationId)!.reward).toMatchObject({ days: 30, appliedAs: "trial_extension" });
    expect(await getReferralSummary(onTrial)).toMatchObject({ rewardDaysApplied: 30, rewardDaysCredit: 0 });

    // An expired trial is reopened from today.
    const expired = await makeClinic("Parrain Expire");
    await setTrialEnd(expired.organizationId, new Date(now - 3 * DAY));
    const b = await referredClinic(ctx, (await getReferralSummary(expired)).code);
    await rewardReferrer(ctx, b.organizationId);
    expect(Math.abs((await trialEnd(expired.organizationId))!.getTime() - (now + 30 * DAY))).toBeLessThan(60_000);

    // A paying clinic keeps paying status; the days are recorded as a credit for its renewal.
    const paying = await makeClinic("Parrain Payant");
    const c = await referredClinic(ctx, (await getReferralSummary(paying)).code);
    expect((await rewardReferrer(ctx, c.organizationId)).appliedAs).toBe("credit");
    expect(await trialEnd(paying.organizationId)).toBeNull();
    expect(await getReferralSummary(paying)).toMatchObject({ rewardDaysApplied: 0, rewardDaysCredit: 30 });

    // Only clinics that came through a link can be rewarded for.
    const direct = await provisionPlatformClinic(ctx, {
      clinicName: "Cabinet Direct", kind: "solo", ownerFullName: "Owner", email: `direct-${randomUUID()}@example.test`,
      ownerIsDentist: true, locale: "fr", practiceSpecialties: ["dentistry"], modules: ["billing"], trialDays: 30,
    });
    await expect(rewardReferrer(ctx, direct.organizationId)).rejects.toMatchObject({ code: "referralUnavailable" });
  });

  it("keeps referral data on the platform side", async () => {
    const clinic = await makeClinic("Parrainage Curieux");
    const ordinary = { userId: clinic.userId, fullName: "Owner", email: clinic.user.email };
    await expect(listReferrals(ordinary)).rejects.toThrow();
    const ctx = await operator();
    const referrer = await makeClinic("Parrain Prive");
    const a = await referredClinic(ctx, (await getReferralSummary(referrer)).code);
    await expect(rewardReferrer(ordinary, a.organizationId)).rejects.toThrow();
    // The referred clinic's owner learns nothing about who referred it; nobody reads the tables directly.
    for (const table of [referralCodes, referralRewards]) {
      await expectDbError(withDbContext({ organizationId: clinic.organizationId, userId: clinic.userId, actorType: "staff" }, (tx) => tx.select().from(table)), /permission denied/);
    }
    await expectDbError(db.execute(sql`select count(*) from referral_rewards`), /permission denied/);
    // The summary function needs a clinic context.
    await expectDbError(db.execute(sql`select * from app_private.clinic_referral_summary()`), /clinic context required/);
  });
});
