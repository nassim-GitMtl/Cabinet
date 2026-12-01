"use client";

import { useActionState, useState } from "react";
import { ArchiveIcon, Layers3Icon, PencilLineIcon, PlusIcon, RotateCcwIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { FormError, SubmitButton, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatMoney, minorToInput } from "@/lib/money";
import { SUBSCRIPTION_LIMIT_KEYS, type SubscriptionLimits } from "@/lib/subscription-limits";
import { BILLABLE_MODULES } from "@/server/authz/modules";
import { addSubscriptionPlanVersionAction, createSubscriptionPlanAction, setSubscriptionPlanActiveAction } from "../actions";
import type { SubscriptionPlan } from "../server";

type Locale = "fr" | "en" | "ar";

export function PlanLimitFields({ limits = {}, state }: { limits?: SubscriptionLimits; state?: ActionState }) {
  const t = useTranslations("platform.planCatalog");
  return <fieldset className="sm:col-span-2">
    <legend className="text-sm font-medium">{t("limitsTitle")}</legend>
    <p className="mt-1 text-xs text-muted-foreground">{t("limitsHint")}</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {SUBSCRIPTION_LIMIT_KEYS.map((key) => <TextField
        key={key}
        label={t(`limits.${key}`)}
        name={`limit_${key}`}
        type="number"
        min={1}
        inputMode="numeric"
        defaultValue={state?.values?.[`limit_${key}`] ?? limits[key]?.toString()}
      />)}
    </div>
    {state?.fieldErrors?.limits ? <p className="mt-2 text-sm text-destructive">{t("invalidLimits")}</p> : null}
  </fieldset>;
}

function PlanModuleChoices({ selected }: { selected: readonly string[] }) {
  const t = useTranslations("platform.modules");
  return <fieldset className="sm:col-span-2">
    <legend className="mb-2 text-sm font-medium">{t("title")}</legend>
    <div className="grid gap-2 sm:grid-cols-2">
      {BILLABLE_MODULES.map((module) => <label key={module} className="flex items-start gap-2 rounded-lg border p-3 text-sm">
        <input type="checkbox" name="modules" value={module} defaultChecked={selected.includes(module)} className="mt-0.5 size-4 accent-primary" />
        <span><span className="block font-medium">{t(`${module}.name`)}</span><span className="text-xs text-muted-foreground">{t(`${module}.hint`)}</span></span>
      </label>)}
    </div>
  </fieldset>;
}

function PlanForm({ plan, onSaved }: { plan?: SubscriptionPlan; onSaved: () => void }) {
  const t = useTranslations("platform.planCatalog");
  const action = plan ? addSubscriptionPlanVersionAction.bind(null, plan.id) : createSubscriptionPlanAction;
  const [state, formAction] = useActionState(async (previous: ActionState, data: FormData) => {
    const result = await action(previous, data);
    if (result.ok) { toast.success(t(plan ? "versionSaved" : "created")); onSaved(); }
    return result;
  }, initialActionState);
  const defaults = plan;
  return <form action={formAction} className="grid gap-4 sm:grid-cols-2" noValidate>
    <div className="sm:col-span-2"><FormError error={state.error} /></div>
    {!plan ? <TextField label={t("code")} name="code" required defaultValue={state.values?.code} error={state.fieldErrors?.code} hint={t("codeHint")} /> : null}
    <TextField label={t("nameFr")} name="nameFr" required defaultValue={state.values?.nameFr ?? defaults?.names.fr} error={state.fieldErrors?.nameFr} />
    <TextField label={t("nameEn")} name="nameEn" required defaultValue={state.values?.nameEn ?? defaults?.names.en} error={state.fieldErrors?.nameEn} />
    <TextField fieldClassName="sm:col-span-2" label={t("nameAr")} name="nameAr" dir="rtl" required defaultValue={state.values?.nameAr ?? defaults?.names.ar} error={state.fieldErrors?.nameAr} />
    <TextField label={t("price")} name="price" inputMode="decimal" required defaultValue={state.values?.price ?? (defaults ? minorToInput(defaults.priceMinor, defaults.currency) : undefined)} error={state.fieldErrors?.price} />
    <TextField label={t("currency")} name="currency" dir="ltr" required defaultValue={state.values?.currency ?? defaults?.currency ?? "DZD"} error={state.fieldErrors?.currency} />
    <TextField label={t("billingPeriodMonths")} name="billingPeriodMonths" type="number" min={1} max={36} required defaultValue={state.values?.billingPeriodMonths ?? defaults?.billingPeriodMonths.toString() ?? "1"} error={state.fieldErrors?.billingPeriodMonths} />
    <TextField label={t("reason")} name="reason" required defaultValue={state.values?.reason} error={state.fieldErrors?.reason} hint={plan ? t("versionReasonHint") : t("createReasonHint")} />
    <PlanModuleChoices selected={defaults?.includedModules ?? []} />
    <PlanLimitFields limits={defaults?.limits} state={state} />
    <SubmitButton className="sm:col-span-2">{t(plan ? "saveVersion" : "create")}</SubmitButton>
  </form>;
}

function PlanStatusForm({ plan, onSaved }: { plan: SubscriptionPlan; onSaved: () => void }) {
  const t = useTranslations("platform.planCatalog");
  const [state, action] = useActionState(async (previous: ActionState, data: FormData) => {
    const result = await setSubscriptionPlanActiveAction(plan.id, !plan.active, previous, data);
    if (result.ok) { toast.success(t(plan.active ? "archived" : "activated")); onSaved(); }
    return result;
  }, initialActionState);
  return <form action={action} className="space-y-4">
    <FormError error={state.error} />
    <TextField label={t("reason")} name="reason" required defaultValue={state.values?.reason} error={state.fieldErrors?.reason} />
    <SubmitButton className="w-full" variant={plan.active ? "destructive" : "default"}>{t(plan.active ? "confirmArchive" : "confirmActivate")}</SubmitButton>
  </form>;
}

export function SubscriptionPlanCatalog({ plans }: { plans: SubscriptionPlan[] }) {
  const t = useTranslations("platform.planCatalog");
  const locale = useLocale() as Locale;
  const [dialog, setDialog] = useState<null | { kind: "create" } | { kind: "version" | "status"; plan: SubscriptionPlan }>(null);
  const close = () => setDialog(null);
  return <section className="mb-10" aria-labelledby="plan-catalog-title">
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id="plan-catalog-title" className="flex items-center gap-2 text-lg font-medium"><Layers3Icon className="size-5" aria-hidden />{t("title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Button size="sm" onClick={() => setDialog({ kind: "create" })}><PlusIcon aria-hidden />{t("newPlan")}</Button>
    </div>
    {plans.length ? <div className="overflow-hidden rounded-xl border bg-card">
      <div className="hidden grid-cols-[minmax(0,1.4fr)_auto_auto_minmax(0,1.2fr)_auto] gap-4 border-b bg-muted/25 px-4 py-2 text-xs text-muted-foreground lg:grid">
        <span>{t("columns.plan")}</span><span className="text-end">{t("columns.price")}</span><span>{t("columns.modules")}</span><span>{t("columns.limits")}</span><span className="sr-only">{t("columns.actions")}</span>
      </div>
      <div className="divide-y">
        {plans.map((plan) => <article key={plan.id} className="grid gap-3 px-4 py-4 lg:grid-cols-[minmax(0,1.4fr)_auto_auto_minmax(0,1.2fr)_auto] lg:items-center lg:gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2"><h3 className="font-medium" dir="auto">{plan.names[locale]}</h3><span className={`size-2 rounded-full ${plan.active ? "bg-success" : "bg-muted-foreground"}`} aria-hidden /></div>
            <p className="mt-1 text-xs text-muted-foreground"><bdi>{plan.code}</bdi> · {t("version", { version: plan.version })} · {t(plan.active ? "active" : "inactive")}</p>
          </div>
          <p className="tabular-nums lg:text-end"><bdi dir="ltr">{formatMoney(plan.priceMinor, plan.currency, locale)}</bdi><span className="block text-xs text-muted-foreground">{t("perMonths", { count: plan.billingPeriodMonths })}</span></p>
          <p className="text-sm tabular-nums">{t("moduleCount", { count: plan.includedModules.length })}</p>
          <p className="text-sm text-muted-foreground">{SUBSCRIPTION_LIMIT_KEYS.filter((key) => plan.limits[key]).map((key) => t("limitLine", { label: t(`limits.${key}`), value: plan.limits[key]! })).join(" · ") || t("unlimited")}</p>
          <div className="flex gap-1 lg:justify-end">
            <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "version", plan })}><PencilLineIcon aria-hidden />{t("newVersion")}</Button>
            <Button size="icon-sm" variant="ghost" aria-label={t(plan.active ? "archive" : "activate")} onClick={() => setDialog({ kind: "status", plan })}>{plan.active ? <ArchiveIcon aria-hidden /> : <RotateCcwIcon aria-hidden />}</Button>
          </div>
        </article>)}
      </div>
    </div> : <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground"><p>{t("empty")}</p><Button className="mt-3" size="sm" onClick={() => setDialog({ kind: "create" })}><PlusIcon aria-hidden />{t("newPlan")}</Button></div>}

    <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        {dialog?.kind === "create" ? <><DialogHeader><DialogTitle>{t("newPlan")}</DialogTitle><DialogDescription>{t("createHint")}</DialogDescription></DialogHeader><PlanForm onSaved={close} /></> : null}
        {dialog?.kind === "version" ? <><DialogHeader><DialogTitle>{t("newVersionTitle", { plan: dialog.plan.names[locale] })}</DialogTitle><DialogDescription>{t("newVersionHint")}</DialogDescription></DialogHeader><PlanForm plan={dialog.plan} onSaved={close} /></> : null}
        {dialog?.kind === "status" ? <><DialogHeader><DialogTitle>{t(dialog.plan.active ? "archiveTitle" : "activateTitle", { plan: dialog.plan.names[locale] })}</DialogTitle><DialogDescription>{t(dialog.plan.active ? "archiveHint" : "activateHint")}</DialogDescription></DialogHeader><PlanStatusForm plan={dialog.plan} onSaved={close} /></> : null}
      </DialogContent>
    </Dialog>
  </section>;
}
