"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { FormError, SubmitButton, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { addMonths } from "@/lib/dates";
import { financingOptions, type FinancingOption, type FinancingRules } from "@/lib/financing";
import { minorToInput } from "@/lib/money";
import { DialogButton } from "@/features/billing/components/billing-dialogs";
import { createPaymentScheduleAction } from "../actions";
import { FinancingOptionList } from "./financing-options";

type Row = { key: string; date: string; amount: string };

type ScheduleProps = { planId: string; patientId: string; totalMinor: number; currency: string; symbol: string; today: string; replacing: boolean; rules: FinancingRules };

/** Client-side dialog wrapper: a Server Component cannot pass the render function DialogButton expects. */
export function ScheduleDialog({ label, title, description, ...props }: ScheduleProps & { label: string; title: string; description: string }) {
  return (
    <DialogButton label={label} title={title} description={description} variant="outline">
      {(close) => <ScheduleForm {...props} onDone={close} />}
    </DialogButton>
  );
}

export function ScheduleForm({ planId, patientId, totalMinor, currency, symbol, today, replacing, rules, onDone }: ScheduleProps & { onDone?: () => void }) {
  const t = useTranslations("paymentPlans");
  const router = useRouter();
  // Options within the clinic's rules; the first split option is preselected and stays editable.
  const options = financingOptions(totalMinor, currency, rules, today);
  const toRows = (option: FinancingOption): Row[] => option.installments.map((x) => ({ key: crypto.randomUUID(), date: x.dueDate, amount: minorToInput(x.amountMinor, currency) }));
  const [selected, setSelected] = useState<number | undefined>(options.length > 1 ? 1 : 0);
  const [rows, setRows] = useState<Row[]>(() => toRows(options[options.length > 1 ? 1 : 0]!));
  const edit = (next: (current: Row[]) => Row[]) => { setSelected(undefined); setRows(next); };
  const [state, action] = useActionState(async (prev: ActionState, data: FormData) => {
    const result = await createPaymentScheduleAction(planId, patientId, prev, data);
    if (result.ok) { router.refresh(); onDone?.(); }
    return result;
  }, initialActionState);
  return <form action={action} className="space-y-3" noValidate>
    <FormError error={state.error} />
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{t("options.choose")}</legend>
      <FinancingOptionList options={options} currency={currency} symbol={symbol} selected={selected} onSelect={(index) => { setSelected(index); setRows(toRows(options[index]!)); }} />
      <p className="text-xs text-muted-foreground">{t("rulesHint", { percent: rules.minDepositPercent, months: rules.maxMonths })} {t("options.noFees")}</p>
    </fieldset>
    <p className="pt-1 text-sm font-medium">{t("options.adjust")}</p>
    <div className="space-y-2">
      {rows.map((row, index) => <div key={row.key} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-lg border p-3">
        <TextField label={t("dueDate", { number: index + 1 })} name="dueDate" type="date" min={today} required value={row.date}
          onChange={(e) => edit((current) => current.map((x) => x.key === row.key ? { ...x, date: e.target.value } : x))} />
        <TextField label={`${t("amount")} (${symbol})`} name="amount" inputMode="decimal" required value={row.amount}
          onChange={(e) => edit((current) => current.map((x) => x.key === row.key ? { ...x, amount: e.target.value } : x))} />
        <Button type="button" variant="ghost" size="icon" disabled={rows.length === 1} aria-label={t("remove")}
          onClick={() => edit((current) => current.filter((x) => x.key !== row.key))}><Trash2Icon aria-hidden /></Button>
      </div>)}
    </div>
    <Button type="button" variant="outline" size="sm" onClick={() => edit((current) => [...current, { key: crypto.randomUUID(), date: addMonths(current.at(-1)?.date || today, 1), amount: "" }])}>
      <PlusIcon aria-hidden />{t("addInstallment")}
    </Button>
    <p className="text-xs text-muted-foreground">{t("sumHint", { total: minorToInput(totalMinor, currency), symbol })}</p>
    <SubmitButton className="w-full">{t(replacing ? "replace" : "create")}</SubmitButton>
  </form>;
}
