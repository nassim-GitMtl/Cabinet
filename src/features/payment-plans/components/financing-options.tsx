"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { FormError, SubmitButton, TextField } from "@/components/form";
import { moneyFormatter } from "@/features/billing/format";
import { INTL_LOCALE, isLocale } from "@/i18n/config";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { FINANCING_LIMITS, type FinancingOption, type FinancingRules } from "@/lib/financing";
import { cn } from "@/lib/utils";
import { updateFinancingRulesAction } from "../actions";

/**
 * Financing options side by side, with exact amounts and dates. With `onSelect` it is a radio group that fills the
 * schedule; without it, a static example (settings page).
 */
export function FinancingOptionList({ options, currency, symbol, selected, onSelect }: {
  options: FinancingOption[]; currency: string; symbol: string; selected?: number; onSelect?: (index: number) => void;
}) {
  const t = useTranslations("paymentPlans.options");
  const locale = useLocale();
  const format = moneyFormatter(INTL_LOCALE[isLocale(locale) ? locale : "fr"], symbol);
  const money = (minor: number) => format(minor, currency);
  const describe = (option: FinancingOption) => {
    if (option.months === "full") return t("fullDetail", { amount: money(option.depositMinor) });
    const monthly = option.installments.slice(option.depositMinor > 0 ? 1 : 0);
    const even = monthly[0]!.amountMinor === option.monthlyMinor;
    const rest = { count: even ? monthly.length : monthly.length - 1, monthly: money(option.monthlyMinor), first: money(monthly[0]!.amountMinor) };
    if (option.depositMinor > 0) return t(even ? "planDeposit" : "planDepositUneven", { deposit: money(option.depositMinor), ...rest });
    return t(even ? "planNoDeposit" : "planNoDepositUneven", rest);
  };
  return (
    <div role={onSelect ? "radiogroup" : undefined} aria-label={onSelect ? t("choose") : undefined} className="divide-y overflow-hidden rounded-xl border bg-card">
      {options.map((option, index) => {
        const active = selected === index;
        const body = (
          <>
            {onSelect ? <span className={cn("mt-1 grid size-4 shrink-0 place-items-center rounded-full border", active ? "border-primary" : "border-input")} aria-hidden>
              {active ? <span className="size-2 rounded-full bg-primary" /> : null}
            </span> : null}
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{option.months === "full" ? t("full") : t("months", { months: option.months })}</span>
              <span className="block text-sm text-muted-foreground tabular-nums">{describe(option)}</span>
            </span>
            <span className="shrink-0 text-end text-xs text-muted-foreground tabular-nums">{t("lastPayment", { date: formatDateOnly(option.lastDueDate) })}</span>
          </>
        );
        return onSelect ? (
          <button key={index} type="button" role="radio" aria-checked={active} onClick={() => onSelect(index)}
            className={cn("flex w-full items-start gap-3 p-3 text-start transition-colors duration-150 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none", active && "bg-accent hover:bg-accent")}>
            {body}
          </button>
        ) : <div key={index} className="flex items-start gap-3 p-3">{body}</div>;
      })}
    </div>
  );
}

export function FinancingRulesForm({ rules }: { rules: FinancingRules }) {
  const t = useTranslations("financing");
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await updateFinancingRulesAction(previous, formData);
    if (result.ok) toast.success(t("saved"));
    return result;
  }, initialActionState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("minDeposit")} name="minDepositPercent" type="number" inputMode="numeric" required
          min={FINANCING_LIMITS.minDepositPercent.min} max={FINANCING_LIMITS.minDepositPercent.max} step={5}
          defaultValue={state.values?.minDepositPercent ?? String(rules.minDepositPercent)} hint={t("minDepositHint")} />
        <TextField label={t("maxMonths")} name="maxMonths" type="number" inputMode="numeric" required
          min={FINANCING_LIMITS.maxMonths.min} max={FINANCING_LIMITS.maxMonths.max} step={1}
          defaultValue={state.values?.maxMonths ?? String(rules.maxMonths)} hint={t("maxMonthsHint")} />
      </div>
      <SubmitButton>{t("save")}</SubmitButton>
    </form>
  );
}
