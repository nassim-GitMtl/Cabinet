"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LandmarkIcon, PlusIcon, UsersRoundIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { DialogButton } from "@/features/billing/components/billing-dialogs";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { minorToInput } from "@/lib/money";
import {
  createDistributionAction,
  payDistributionAction,
  reverseDistributionPaymentAction,
  saveBudgetAction,
  saveStructureAction,
} from "../actions";

const EXPENSE_CATEGORIES = ["rent", "salaries", "lab", "supplies", "equipment", "maintenance", "utilities", "taxes", "bank_fees", "other"] as const;
type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

function useFinanceForm(fn: (previous: ActionState, formData: FormData) => Promise<ActionState>, close?: () => void) {
  const router = useRouter();
  return useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await fn(previous, formData);
    if (result.ok) { close?.(); router.refresh(); }
    return result;
  }, initialActionState);
}

export function BudgetButton({ month, currency, symbol, revenue, expenses }: {
  month: string; currency: string; symbol: string; revenue: number; expenses: Record<ExpenseCategory, number>;
}) {
  const t = useTranslations("financePlanning");
  return (
    <DialogButton label={t("budget.edit")} title={t("budget.dialogTitle")} description={t("budget.versioned")} icon={<LandmarkIcon aria-hidden />}>
      {(close) => <BudgetForm month={month} currency={currency} symbol={symbol} revenue={revenue} expenses={expenses} close={close} />}
    </DialogButton>
  );
}

function BudgetForm({ month, currency, symbol, revenue, expenses, close }: {
  month: string; currency: string; symbol: string; revenue: number; expenses: Record<ExpenseCategory, number>; close: () => void;
}) {
  const t = useTranslations("financePlanning");
  const te = useTranslations("expenses");
  const [state, action] = useFinanceForm(saveBudgetAction.bind(null, month), close);
  const values = state.values ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <TextField label={`${t("budget.revenueTarget")} (${symbol})`} name="revenue" inputMode="decimal" required className="tabular" defaultValue={values.revenue ?? minorToInput(revenue, currency)} error={state.fieldErrors?.revenue} />
      <div className="grid gap-3 sm:grid-cols-2">
        {EXPENSE_CATEGORIES.map((category) => (
          <TextField key={category} label={`${te(`categories.${category}`)} (${symbol})`} name={`expense_${category}`} inputMode="decimal" className="tabular"
            defaultValue={values[`expense_${category}`] ?? minorToInput(expenses[category], currency)} error={state.fieldErrors?.[`expense_${category}`]} />
        ))}
      </div>
      <TextAreaField label={t("common.note")} name="note" optionalLabel rows={2} defaultValue={values.note} />
      <SubmitButton className="w-full">{t("budget.saveRevision")}</SubmitButton>
    </form>
  );
}

type Holder = { name: string; shareBp: number };

export function StructureButton({ today, holders }: { today: string; holders: Holder[] }) {
  const t = useTranslations("financePlanning");
  return (
    <DialogButton label={holders.length ? t("holders.edit") : t("holders.configure")} title={t("holders.title")} description={t("holders.versioned")} icon={<UsersRoundIcon aria-hidden />}>
      {(close) => <StructureForm today={today} initial={holders} close={close} />}
    </DialogButton>
  );
}

function StructureForm({ today, initial, close }: { today: string; initial: Holder[]; close: () => void }) {
  const t = useTranslations("financePlanning");
  const [count, setCount] = useState(Math.max(2, Math.min(8, initial.length || 2)));
  const [state, action] = useFinanceForm(saveStructureAction, close);
  const values = state.values ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <TextField label={t("holders.effectiveOn")} name="effectiveOn" type="date" required defaultValue={values.effectiveOn ?? today} error={state.fieldErrors?.effectiveOn} />
      <div className="space-y-2">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2 rounded-lg border p-2">
            <TextField label={t("holders.name")} name={`holder_${index}_name`} hideLabel={index > 0} placeholder={t("holders.namePlaceholder")} defaultValue={values[`holder_${index}_name`] ?? initial[index]?.name} error={state.fieldErrors?.[`holder_${index}_name`]} />
            <TextField label={t("holders.share")} name={`holder_${index}_share`} hideLabel={index > 0} inputMode="decimal" placeholder="50" className="tabular" defaultValue={values[`holder_${index}_share`] ?? (initial[index] ? String(initial[index]!.shareBp / 100) : "")} error={state.fieldErrors?.[`holder_${index}_share`]} />
          </div>
        ))}
      </div>
      {count < 8 ? <Button type="button" variant="ghost" onClick={() => setCount((n) => n + 1)}><PlusIcon aria-hidden />{t("holders.add")}</Button> : null}
      <TextAreaField label={t("common.note")} name="note" optionalLabel rows={2} defaultValue={values.note} />
      <SubmitButton className="w-full">{t("holders.saveRevision")}</SubmitButton>
    </form>
  );
}

export function DistributionButton({ today, monthStart, symbol, disabled }: { today: string; monthStart: string; symbol: string; disabled: boolean }) {
  const t = useTranslations("financePlanning");
  return (
    <DialogButton label={t("distributions.new")} title={t("distributions.new")} description={t("distributions.approvalWarning")} icon={<PlusIcon aria-hidden />}>
      {(close) => disabled ? <p className="text-sm text-muted-foreground">{t("distributions.structureFirst")}</p> : <DistributionForm today={today} monthStart={monthStart} symbol={symbol} close={close} />}
    </DialogButton>
  );
}

function DistributionForm({ today, monthStart, symbol, close }: { today: string; monthStart: string; symbol: string; close: () => void }) {
  const t = useTranslations("financePlanning");
  const [state, action] = useFinanceForm(createDistributionAction, close);
  const values = state.values ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t("distributions.periodFrom")} name="periodFrom" type="date" required defaultValue={values.periodFrom ?? monthStart} error={state.fieldErrors?.periodFrom} />
        <TextField label={t("distributions.periodTo")} name="periodTo" type="date" required defaultValue={values.periodTo ?? today} error={state.fieldErrors?.periodTo} />
        <TextField label={t("distributions.approvedOn")} name="approvedOn" type="date" max={today} required defaultValue={values.approvedOn ?? today} error={state.fieldErrors?.approvedOn} />
        <TextField label={`${t("distributions.amount")} (${symbol})`} name="amount" inputMode="decimal" required className="tabular" defaultValue={values.amount} error={state.fieldErrors?.amount} />
      </div>
      <TextField label={t("distributions.approvalReference")} name="approvalReference" required defaultValue={values.approvalReference} error={state.fieldErrors?.approvalReference} hint={t("distributions.approvalReferenceHint")} />
      <TextAreaField label={t("common.note")} name="note" optionalLabel rows={2} defaultValue={values.note} />
      <SubmitButton className="w-full">{t("distributions.record")}</SubmitButton>
    </form>
  );
}

export function PayAllocationButton({ allocationId, remainingMinor, currency, symbol, today }: { allocationId: string; remainingMinor: number; currency: string; symbol: string; today: string }) {
  const t = useTranslations("financePlanning");
  return (
    <DialogButton label={t("payments.pay")} title={t("payments.pay")}>
      {(close) => <PayAllocationForm allocationId={allocationId} remainingMinor={remainingMinor} currency={currency} symbol={symbol} today={today} close={close} />}
    </DialogButton>
  );
}

function PayAllocationForm({ allocationId, remainingMinor, currency, symbol, today, close }: { allocationId: string; remainingMinor: number; currency: string; symbol: string; today: string; close: () => void }) {
  const t = useTranslations("financePlanning");
  const tb = useTranslations("billing");
  const [state, action] = useFinanceForm(payDistributionAction.bind(null, allocationId, remainingMinor), close);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <TextField label={`${t("payments.amount")} (${symbol})`} name="amount" inputMode="decimal" required defaultValue={state.values?.amount ?? minorToInput(remainingMinor, currency)} error={state.fieldErrors?.amount} />
      <TextField label={t("payments.date")} name="paidOn" type="date" max={today} required defaultValue={state.values?.paidOn ?? today} error={state.fieldErrors?.paidOn} />
      <SelectField label={tb("method")} name="method" defaultValue={state.values?.method ?? "bank_transfer"} options={(["bank_transfer", "cheque", "other"] as const).map((method) => ({ value: method, label: tb(`methods.${method}`) }))} error={state.fieldErrors?.method} />
      <TextField label={tb("reference")} name="reference" optionalLabel defaultValue={state.values?.reference} />
      <SubmitButton className="w-full">{t("payments.pay")}</SubmitButton>
    </form>
  );
}

export function ReverseDistributionPaymentButton({ paymentId }: { paymentId: string }) {
  const t = useTranslations("financePlanning");
  return (
    <DialogButton label={t("payments.reverse")} title={t("payments.reverse")} variant="ghost">
      {(close) => <ReverseForm paymentId={paymentId} close={close} />}
    </DialogButton>
  );
}

function ReverseForm({ paymentId, close }: { paymentId: string; close: () => void }) {
  const t = useTranslations("financePlanning");
  const [state, action] = useFinanceForm(reverseDistributionPaymentAction.bind(null, paymentId), close);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <TextField label={t("payments.reason")} name="reason" required defaultValue={state.values?.reason} error={state.fieldErrors?.reason} />
      <SubmitButton variant="destructive" className="w-full">{t("payments.reverse")}</SubmitButton>
    </form>
  );
}
