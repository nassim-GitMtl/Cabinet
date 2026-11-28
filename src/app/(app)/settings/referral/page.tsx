import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/button-link";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { ReferralLink } from "@/features/referrals/components/referral-link";
import { getReferralSummary } from "@/features/referrals/server";
import { REFERRAL_REWARD_DAYS } from "@/lib/clinic-acquisition";
import { can, requireClinicContext } from "@/server/auth/context";
import { mailLinkBase } from "@/server/mail";
import { nodeRole } from "@/server/sync/node";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("referral"))("title") };
}

/** "Recommend the software": the clinic's referral link and what it brought (counts only). Cloud only. */
export default async function ReferralPage() {
  const ctx = await requireClinicContext();
  const t = await getTranslations();
  if (!can(ctx, "org.settings.manage")) return <ForbiddenState message={t("errors.forbiddenPage")} />;
  if ((await nodeRole()) === "clinic") return <ForbiddenState message={t("referral.cloudOnly")} />;
  const summary = await getReferralSummary(ctx);
  const stats = [
    { key: "requests", value: summary.requests },
    { key: "joined", value: summary.joined },
    { key: "rewardDays", value: summary.rewardDaysApplied + summary.rewardDaysCredit },
  ] as const;
  return <>
    <PageHeader title={t("referral.title")} description={t("referral.subtitle", { days: REFERRAL_REWARD_DAYS })}
      back={<ButtonLink href="/settings" variant="ghost">← {t("settings.title")}</ButtonLink>} />
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <section className="rounded-xl border bg-card p-5" aria-labelledby="referral-link">
        <h2 id="referral-link" className="mb-3 font-semibold">{t("referral.linkTitle")}</h2>
        <ReferralLink code={summary.code} url={`${mailLinkBase() ?? ""}/essai?ref=${summary.code}`} />
        <ol className="mt-5 list-decimal space-y-1 ps-5 text-sm text-muted-foreground">
          <li>{t("referral.how1")}</li><li>{t("referral.how2")}</li><li>{t("referral.how3", { days: REFERRAL_REWARD_DAYS })}</li>
        </ol>
      </section>
      <section className="rounded-xl border bg-card p-5" aria-labelledby="referral-results">
        <h2 id="referral-results" className="mb-3 font-semibold">{t("referral.resultsTitle")}</h2>
        <dl className="grid gap-3">
          {stats.map((s) => <div key={s.key} className="flex items-baseline justify-between gap-3"><dt className="text-sm text-muted-foreground">{t(`referral.stats.${s.key}`)}</dt><dd className="text-2xl font-semibold tabular-nums">{s.value}</dd></div>)}
        </dl>
        {summary.rewardDaysCredit > 0 ? <p className="mt-3 text-xs text-muted-foreground">{t("referral.creditNote", { days: summary.rewardDaysCredit })}</p> : null}
      </section>
    </div>
  </>;
}
