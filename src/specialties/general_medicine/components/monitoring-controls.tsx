"use client";

import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { FormError, SelectField, SubmitButton, TextField, useErrorText } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { cn } from "@/lib/utils";
import {
  addMonitoringCheckAction, changeMonitoringIntervalAction, markMonitoringRecordInErrorAction, recordMonitoringCheckAction,
  stopMonitoringCheckAction,
} from "../actions/monitoring";
import { CHECK_CODES, CHECK_INTERVALS, type CheckCode } from "../codes";
import type { CheckState } from "../monitoring";
import type { MonitoringCheckView, MonitoringPlanView } from "../server/monitoring";

type Provider = { id: string; displayName: string; title: string | null };
const providerOptions = (providers: Provider[]) => providers.map((p) => ({ value: p.id, label: withTitle(p.title, p.displayName) }));
/** Remounts a form with the values sent back after an error: React resets uncontrolled selects to their first default. */
const echoKey = (state: ActionState) => JSON.stringify(state.values ?? {});
/** Typed values such as "7,2 %" have no letters: "auto" would set them right to left in Arabic and move the unit. */
const textDir = (text: string) => (/[\u0590-\u08ff]/.test(text) ? "rtl" : "ltr");

function useIntervalOptions(current?: number) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const values: number[] = [...CHECK_INTERVALS];
  if (current && !values.includes(current)) values.push(current);
  return values.sort((a, b) => a - b).map((months) => ({ value: String(months), label: t("every", { count: months }) }));
}

export function useCheckLabel() {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  return (check: { code: CheckCode; customLabel: string | null }) => check.code === "other" && check.customLabel ? check.customLabel : t(`codes.${check.code}`);
}

/** Late in red, due soon as a quiet badge, otherwise only the date. Under a "due" column header the date stands alone. */
export function DueLabel({ state, dueOn, bare = false }: { state: CheckState; dueOn: string; bare?: boolean }) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const date = formatDateOnly(dueOn);
  return (
    <span className="flex items-center gap-2 text-sm whitespace-nowrap">
      {state === "ok" ? null : <Badge variant={state === "late" ? "destructive" : "secondary"}>{t(`state.${state}`)}</Badge>}
      <span className={cn("tabular-nums", state === "ok" && "text-muted-foreground")}>{bare ? date : t("dueOn", { date })}</span>
    </span>
  );
}

/** One follow-up plan with its checks, the usual checks not scheduled yet, and the dialog to schedule one. */
export function MonitoringPlanCard({ patientId, plan, programLabel, statusLabel, providers, defaultProviderId, canWrite, today }: {
  patientId: string; plan: MonitoringPlanView; programLabel: string; statusLabel: string; providers: Provider[];
  defaultProviderId?: string; canWrite: boolean; today: string;
}) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const [dialog, setDialog] = useState({ open: false, code: "", stamp: 0 });
  const openWith = (code: string) => setDialog({ open: true, code, stamp: Date.now() });
  const headingId = `monitoring-plan-${plan.carePlanId}`;
  return (
    <article aria-labelledby={headingId} className="rounded-xl border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 id={headingId} className="font-medium"><bdi>{programLabel}</bdi></h3>
          {plan.status === "paused" ? <Badge variant="outline">{statusLabel}</Badge> : null}
        </div>
        {canWrite ? (
          <Button size="sm" variant="outline" onClick={() => openWith("")}><PlusIcon aria-hidden />{t("add")}</Button>
        ) : null}
      </header>
      {plan.status === "paused" ? <p className="px-4 pt-3 text-xs text-muted-foreground">{t("pausedHint")}</p> : null}
      {plan.checks.length ? (
        <ul className="divide-y">
          {plan.checks.map((check) => (
            <CheckRow key={check.id} check={check} providers={providers} defaultProviderId={defaultProviderId} canWrite={canWrite} today={today} />
          ))}
        </ul>
      ) : <p className="px-4 py-4 text-sm text-muted-foreground">{t("noChecks")}</p>}
      {canWrite && plan.suggestions.length ? (
        <div className="space-y-2 border-t px-4 py-3">
          <p className="text-xs text-muted-foreground">{t("usualChecks")}</p>
          <div className="flex flex-wrap gap-2">
            {plan.suggestions.map((code) => (
              <Button key={code} type="button" size="sm" variant="outline" onClick={() => openWith(code)}>
                <PlusIcon aria-hidden />{t(`codes.${code}`)}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      {canWrite ? (
        <Dialog open={dialog.open} onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("addTitle")}</DialogTitle>
              <DialogDescription><bdi>{programLabel}</bdi> · {t("addDescription")}</DialogDescription>
            </DialogHeader>
            <AddCheckForm key={dialog.stamp} patientId={patientId} plan={plan} initialCode={dialog.code} providers={providers}
              defaultProviderId={defaultProviderId} today={today} onDone={() => setDialog((current) => ({ ...current, open: false }))} />
          </DialogContent>
        </Dialog>
      ) : null}
    </article>
  );
}

function AddCheckForm({ patientId, plan, initialCode, providers, defaultProviderId, today, onDone }: {
  patientId: string; plan: MonitoringPlanView; initialCode: string; providers: Provider[]; defaultProviderId?: string; today: string;
  onDone: () => void;
}) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const intervals = useIntervalOptions();
  const [code, setCode] = useState(initialCode);
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await addMonitoringCheckAction(patientId, previous, formData);
    if (result.ok) {
      toast.success(t("scheduled"));
      onDone();
    }
    return result;
  }, initialActionState);
  // Usual checks of the programme first, then the others; a check already scheduled on the plan is not offered again.
  const scheduled = new Set<string>(plan.checks.filter((check) => check.code !== "other").map((check) => check.code));
  const ordered = [...plan.suggestions, ...CHECK_CODES.filter((value) => !plan.suggestions.includes(value))]
    .filter((value) => !scheduled.has(value));
  const v = (key: string) => state.values?.[key];
  return (
    <form key={echoKey(state)} action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2"><FormError error={state.error} /></div>
      <input type="hidden" name="carePlanId" value={plan.carePlanId} />
      <SelectField label={t("check")} name="code" required placeholder="—" value={code} onChange={(event) => setCode(event.target.value)}
        options={ordered.map((value) => ({ value, label: t(`codes.${value}`) }))} error={state.fieldErrors?.code} fieldClassName="sm:col-span-2" />
      {code === "other" ? (
        <TextField label={t("customLabel")} name="customLabel" required maxLength={120} defaultValue={v("customLabel")}
          error={state.fieldErrors?.customLabel} fieldClassName="sm:col-span-2" />
      ) : null}
      <SelectField label={t("interval")} name="intervalMonths" required placeholder="—" defaultValue={v("intervalMonths")} options={intervals}
        error={state.fieldErrors?.intervalMonths} />
      <TextField label={t("firstDue")} name="startedOn" type="date" required defaultValue={v("startedOn") ?? today}
        error={state.fieldErrors?.startedOn} />
      <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">{t("firstDueHint")}</p>
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} fieldClassName="sm:col-span-2" />
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton>{t("schedule")}</SubmitButton>
      </div>
    </form>
  );
}

function CheckRow({ check, providers, defaultProviderId, canWrite, today }: {
  check: MonitoringCheckView; providers: Provider[]; defaultProviderId?: string; canWrite: boolean; today: string;
}) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const label = useCheckLabel()(check);
  const [recording, setRecording] = useState({ open: false, stamp: 0 });
  const lastResult = check.records.find((record) => !record.enteredInError)?.result ?? null;
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium"><bdi>{label}</bdi></p>
          <p className="text-xs text-muted-foreground">
            {t("every", { count: check.intervalMonths })}
            {" · "}
            {check.lastDoneOn ? t("lastDone", { date: formatDateOnly(check.lastDoneOn) }) : t("neverDone")}
            {lastResult ? <>{" · "}<bdi dir={textDir(lastResult)}>{lastResult}</bdi></> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <DueLabel state={check.state} dueOn={check.dueOn} />
          {canWrite ? (
            <Button size="sm" variant="outline" onClick={() => setRecording({ open: true, stamp: Date.now() })}>
              <CheckIcon aria-hidden />{t("record")}
            </Button>
          ) : null}
        </div>
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("details", { count: check.recordCount })}</summary>
        <div className="mt-3 space-y-4 rounded-lg bg-muted/40 p-3">
          {check.records.length ? (
            <ul className="space-y-2">
              {check.records.map((record) => (
                <li key={record.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                  <span className={cn("tabular-nums", record.enteredInError && "text-muted-foreground line-through")}>{formatDateOnly(record.doneOn)}</span>
                  {record.result ? <bdi dir={textDir(record.result)} className={cn(record.enteredInError && "text-muted-foreground line-through")}>{record.result}</bdi> : null}
                  <span className="text-xs text-muted-foreground"><bdi>{withTitle(record.providerTitle, record.providerName)}</bdi></span>
                  {record.enteredInError ? (
                    <span className="flex flex-wrap items-baseline gap-2">
                      <Badge variant="destructive">{t("enteredInError")}</Badge>
                      {record.errorReason ? <bdi dir={textDir(record.errorReason)} className="text-xs text-muted-foreground">{record.errorReason}</bdi> : null}
                    </span>
                  ) : canWrite ? <RecordErrorForm recordId={record.id} /> : null}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">{t("noRecords")}</p>}
          {check.recordCount > check.records.length ? (
            <p className="text-xs text-muted-foreground">{t("olderRecords", { count: check.recordCount - check.records.length })}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {t("since", { date: formatDateOnly(check.startedOn) })} · <bdi>{withTitle(check.providerTitle, check.providerName)}</bdi>
          </p>
          {canWrite ? (
            <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-3">
              <IntervalForm checkId={check.id} current={check.intervalMonths} />
              <StopCheck checkId={check.id} />
            </div>
          ) : null}
        </div>
      </details>
      {canWrite ? (
        <Dialog open={recording.open} onOpenChange={(open) => setRecording((current) => ({ ...current, open }))}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{t("recordTitle")}</DialogTitle>
              <DialogDescription><bdi>{label}</bdi></DialogDescription>
            </DialogHeader>
            <RecordForm key={recording.stamp} checkId={check.id} providers={providers} defaultProviderId={defaultProviderId} today={today}
              onDone={() => setRecording((current) => ({ ...current, open: false }))} />
          </DialogContent>
        </Dialog>
      ) : null}
    </li>
  );
}

function RecordForm({ checkId, providers, defaultProviderId, today, onDone }: {
  checkId: string; providers: Provider[]; defaultProviderId?: string; today: string; onDone: () => void;
}) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await recordMonitoringCheckAction(checkId, previous, formData);
    if (result.ok) {
      toast.success(t("recorded"));
      onDone();
    }
    return result;
  }, initialActionState);
  const v = (key: string) => state.values?.[key];
  return (
    <form key={echoKey(state)} action={action} className="grid gap-4" noValidate>
      <FormError error={state.error} />
      <TextField label={t("doneOn")} name="doneOn" type="date" max={today} required defaultValue={v("doneOn") ?? today} error={state.fieldErrors?.doneOn} />
      <TextField label={t("result")} name="result" optionalLabel maxLength={500} dir="auto" defaultValue={v("result")} hint={t("resultHint")}
        error={state.fieldErrors?.result} />
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} />
      <div className="flex justify-end">
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}

function IntervalForm({ checkId, current }: { checkId: string; current: number }) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const intervals = useIntervalOptions(current);
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await changeMonitoringIntervalAction(checkId, previous, formData);
    if (result.ok) toast.success(t("intervalChanged"));
    return result;
  }, initialActionState);
  return (
    <form key={echoKey(state)} action={action} className="flex flex-wrap items-end gap-2" noValidate>
      <SelectField label={t("interval")} name="intervalMonths" defaultValue={state.values?.intervalMonths ?? String(current)} options={intervals}
        error={state.fieldErrors?.intervalMonths ?? (state.error && state.error !== "fixErrors" ? state.error : undefined)} fieldClassName="min-w-44" />
      <SubmitButton size="sm" variant="outline">{t("changeInterval")}</SubmitButton>
    </form>
  );
}

function StopCheck({ checkId }: { checkId: string }) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const errorText = useErrorText();
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const stop = () => start(async () => {
    const result = await stopMonitoringCheckAction(checkId);
    if (result.error) toast.error(errorText(result.error));
    else toast.success(t("stopped"));
  });
  if (!confirming) {
    return <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirming(true)}>{t("stop")}</Button>;
  }
  return (
    <div className="flex max-w-sm flex-wrap items-center gap-2">
      <p className="w-full text-xs text-muted-foreground">{t("stopHint")}</p>
      <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={stop}>{t("confirmStop")}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>{t("cancel")}</Button>
    </div>
  );
}

function RecordErrorForm({ recordId }: { recordId: string }) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await markMonitoringRecordInErrorAction(recordId, previous, formData);
    if (result.ok) toast.success(t("markedError"));
    return result;
  }, initialActionState);
  return (
    <details className="w-full text-sm sm:w-auto">
      <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("markError")}</summary>
      <form action={action} className="mt-2 flex flex-wrap items-end gap-2" noValidate>
        <FormError error={state.error} />
        <TextField label={t("errorReason")} name="reason" required maxLength={500} dir="auto" error={state.fieldErrors?.reason}
          defaultValue={state.values?.reason} fieldClassName="min-w-56 flex-1" />
        <SubmitButton size="sm" variant="destructive">{t("confirmError")}</SubmitButton>
      </form>
    </details>
  );
}
