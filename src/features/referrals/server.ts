import "server-only";
import { sql } from "drizzle-orm";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";

export type ReferralSummary = {
  /** This clinic's code, for the link /essai?ref=CODE. */
  code: string;
  /** Trial requests sent through the link, and how many became clinics. Counts only: never which clinics. */
  requests: number;
  joined: number;
  /** Days already added to this clinic's trial, and days credited for its next renewal. */
  rewardDaysApplied: number;
  rewardDaysCredit: number;
};

/** The clinic's referral code (created on first visit) and what it brought. Owner-level page. */
export async function getReferralSummary(ctx: ClinicContext): Promise<ReferralSummary> {
  requirePermission(ctx, "org.settings.manage");
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx.execute<{ code: string; requests: number; joined: number; reward_days_applied: number; reward_days_credit: number }>(
      sql`select * from app_private.clinic_referral_summary()`);
    return {
      code: row!.code, requests: Number(row!.requests), joined: Number(row!.joined),
      rewardDaysApplied: Number(row!.reward_days_applied), rewardDaysCredit: Number(row!.reward_days_credit),
    };
  });
}
