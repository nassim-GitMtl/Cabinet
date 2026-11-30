import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeftIcon } from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { FinancingOptionList, FinancingRulesForm } from "@/features/payment-plans/components/financing-options";
import { financingRules } from "@/features/payment-plans/server";
import { INTL_LOCALE, isLocale } from "@/i18n/config";
import { todayInZone } from "@/lib/dates";
import { financingOptions } from "@/lib/financing";
import { currencyExponent, formatMoney } from "@/lib/money";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("financing"))("title") };
}

export default async function FinancingSettingsPage() {
  const ctx = await requireClinicContext();
  const t = await getTranslations();
  if (!can(ctx, "org.settings.manage")) return <ForbiddenState message={t("errors.forbiddenPage")} />;
  const rules = financingRules(ctx);
  const currency = ctx.organization.defaultCurrency;
  const symbol = ctx.organization.settings.currencyDisplay ?? currency;
  // A round example (100 000 in the clinic's currency) so the rules read as real amounts and dates.
  const exampleMinor = 100_000 * 10 ** currencyExponent(currency);
  const options = financingOptions(exampleMinor, currency, rules, todayInZone(ctx.organization.timezone));
  const locale = await getLocale();
  const intl = INTL_LOCALE[isLocale(locale) ? locale : "fr"];
  return (
    <>
      <Link href="/settings" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />
        {t("settings.title")}
      </Link>
      <PageHeader title={t("financing.title")} description={t("financing.subtitle")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border bg-card p-5" aria-labelledby="financing-rules">
          <h2 id="financing-rules" className="font-medium">{t("financing.rulesTitle")}</h2>
          <FinancingRulesForm rules={rules} />
          <p className="text-xs text-muted-foreground">{t("paymentPlans.options.noFees")}</p>
        </section>
        <section className="space-y-3" aria-labelledby="financing-example">
          <h2 id="financing-example" className="font-medium">{t("financing.example", { amount: formatMoney(exampleMinor, currency, intl, symbol) })}</h2>
          <FinancingOptionList options={options} currency={currency} symbol={symbol} />
          <p className="text-xs text-muted-foreground">{t("financing.exampleHint")}</p>
        </section>
      </div>
    </>
  );
}
