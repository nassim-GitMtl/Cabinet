import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/button-link";
import type { PortalEstimate } from "@/features/consent/portal-data";
import { dateOnlyDaysBetween, summarizePaymentSchedule } from "@/lib/payment-schedule";
import { formatDateOnly, formatDateTime, todayInZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const localeTag = (locale: string) => locale === "ar" ? "ar-DZ" : locale === "en" ? "en-CA" : "fr-DZ";

export async function PortalFinancing({
  estimates,
  organizationId,
  timezone,
  currencyDisplay,
  locale,
}: {
  estimates: PortalEstimate[];
  organizationId: string;
  timezone: string;
  currencyDisplay: string;
  locale: string;
}) {
  const financed = estimates.filter((estimate) => estimate.scheduleId && estimate.installments.length > 0);
  if (financed.length === 0) return null;
  const t = await getTranslations("portal.financing");
  const today = todayInZone(timezone);
  const intl = localeTag(locale);

  return <section className="border-y">
    <header className="flex flex-wrap items-end justify-between gap-4 py-5">
      <div>
        <h3 className="text-lg font-medium">{t("title")}</h3>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <p className="max-w-sm border-s-2 border-primary ps-3 text-xs leading-relaxed text-muted-foreground">{t("providerBoundary")}</p>
    </header>

    <div className="divide-y border-t">
      {financed.map((estimate) => {
        const summary = summarizePaymentSchedule(estimate.installments, today);
        return <article key={estimate.id} className="py-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t("acceptedEstimate")}</p>
              <h4 className="mt-1 text-base font-medium"><bdi>{estimate.title}</bdi></h4>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span aria-hidden className={cn("size-2 rounded-full", summary.status === "settled" ? "bg-emerald-600" : summary.status === "overdue" ? "bg-destructive" : "bg-primary")} />
              <span>{t(`status.${summary.status}`)}</span>
            </div>
          </div>

          <dl className="mt-4 grid divide-y border-y text-sm sm:grid-cols-3 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
            <div className="py-3 sm:px-4 sm:first:ps-0"><dt className="text-xs text-muted-foreground">{t("paid")}</dt><dd className="mt-1 font-medium tabular-nums" dir="auto">{formatMoney(summary.paidMinor, estimate.currency, intl, currencyDisplay)}</dd></div>
            <div className="py-3 sm:px-4"><dt className="text-xs text-muted-foreground">{t("remaining")}</dt><dd className="mt-1 font-medium tabular-nums" dir="auto">{formatMoney(summary.remainingMinor, estimate.currency, intl, currencyDisplay)}</dd></div>
            <div className="py-3 sm:px-4 sm:last:pe-0"><dt className="text-xs text-muted-foreground">{summary.status === "overdue" ? t("overdue") : t("nextDue")}</dt><dd className={cn("mt-1 font-medium tabular-nums", summary.status === "overdue" && "text-destructive")} dir="auto">{summary.status === "overdue" ? formatMoney(summary.overdueMinor, estimate.currency, intl, currencyDisplay) : summary.nextDueDate ? formatDateOnly(summary.nextDueDate) : t("none")}</dd></div>
          </dl>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead><tr className="border-b text-start text-xs text-muted-foreground"><th className="pb-2 text-start font-normal">{t("installment")}</th><th className="pb-2 text-start font-normal">{t("date")}</th><th className="pb-2 text-end font-normal">{t("planned")}</th><th className="pb-2 text-end font-normal">{t("remaining")}</th><th className="pb-2 ps-5 text-start font-normal">{t("state")}</th></tr></thead>
              <tbody className="divide-y">{estimate.installments.map((installment) => {
                const paid = installment.remainingMinor === 0;
                const overdue = !paid && installment.dueDate < today;
                const promiseMissed = installment.commitment && installment.commitment.promisedOn < today;
                return <tr key={installment.id}>
                  <td className="py-3 pe-4 tabular-nums">{t("number", { number: installment.number })}</td>
                  <td className="py-3 pe-4 tabular-nums"><time dateTime={installment.dueDate}>{formatDateOnly(installment.dueDate)}</time>{overdue ? <span className="ms-2 text-xs text-destructive">{t("daysLate", { count: dateOnlyDaysBetween(installment.dueDate, today) })}</span> : null}</td>
                  <td className="py-3 text-end tabular-nums" dir="auto">{formatMoney(installment.amountMinor, estimate.currency, intl, currencyDisplay)}</td>
                  <td className="py-3 text-end font-medium tabular-nums" dir="auto">{formatMoney(installment.remainingMinor, estimate.currency, intl, currencyDisplay)}</td>
                  <td className="py-3 ps-5">
                    <span className={cn(paid ? "text-emerald-700" : overdue ? "text-destructive" : "text-muted-foreground")}>{paid ? t("installmentState.paid") : overdue ? t("installmentState.overdue") : t("installmentState.upcoming")}</span>
                    {installment.commitment ? <span className={cn("mt-0.5 block text-xs", promiseMissed ? "text-destructive" : "text-muted-foreground")}>
                      {t(promiseMissed ? "promiseMissed" : "promise", { date: formatDateOnly(installment.commitment.promisedOn), amount: formatMoney(installment.commitment.amountMinor, estimate.currency, intl, currencyDisplay) })}
                    </span> : null}
                  </td>
                </tr>;
              })}</tbody>
            </table>
          </div>

          <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
            {estimate.agreement ? <p className="text-muted-foreground">{t("agreementSigned", { date: formatDateTime(estimate.agreement.signedAt, timezone, intl), name: estimate.agreement.signerName })}</p> : <p className="text-muted-foreground">{t("agreementNotRecorded")}</p>}
            {estimate.agreement && estimate.scheduleId ? <ButtonLink href={`/portal/payment-agreements/${organizationId}/${estimate.scheduleId}`} variant="outline">{t("openAgreement")}</ButtonLink> : null}
          </footer>
        </article>;
      })}
    </div>
  </section>;
}
