"use client";

import { startTransition, useActionState, useState, useTransition, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2Icon, PlusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { FormError, SelectField, SubmitButton, TextField, useErrorText } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formatResultNumber } from "@/features/diagnostics/model";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { cn } from "@/lib/utils";
import {
  addHomeBpSeriesAction, addInrEntryAction, endTargetAction, markHomeBpSeriesInErrorAction, markInrEntryInErrorAction, setTargetAction,
} from "../actions/follow-up";
import { HOME_BP_PERIODS, MAX_HOME_BP_READINGS, TARGET_MEASURES, type HomeBpPeriod, type TargetMeasure } from "../codes";
import { formatMeasured, formatTarget, seriesMean, TARGET_RULES, type HomeBpSummary } from "../follow-up";
import type { FollowUpPlanView, HomeBpSeriesView, HomeBpView, InrView, TargetView } from "../server/follow-up";
import { DueLabel, echoKey, PlanSection, providerOptions, TargetMark, textDir, type Provider } from "./shared";

const NS = "specialtyModules.general_medicine.followUp";

export function useSuccess(action: (state: ActionState, formData: FormData) => Promise<ActionState>, message: string, onDone?: () => void) {
  return useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await action(previous, formData);
    if (result.ok) {
      toast.success(message);
      onDone?.();
    }
    return result;
  }, initialActionState);
}

/** A wrong entry is never edited or deleted: it is marked entered in error with the reason, and stops counting. */
export function MarkErrorForm({ action, done }: { action: (state: ActionState, formData: FormData) => Promise<ActionState>; done: string }) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const [state, submit] = useSuccess(action, done);
  return (
    <details className="w-full text-sm sm:w-auto">
      <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("markError")}</summary>
      <form action={submit} className="mt-2 flex flex-wrap items-end gap-2" noValidate>
        <FormError error={state.error && state.error !== "fixErrors" ? state.error : undefined} />
        <TextField label={t("errorReason")} name="reason" required maxLength={500} dir="auto" error={state.fieldErrors?.reason}
          defaultValue={state.values?.reason} fieldClassName="min-w-56 flex-1" />
        <SubmitButton size="sm" variant="destructive">{t("confirmError")}</SubmitButton>
      </form>
    </details>
  );
}

export function ErrorMark({ reason }: { reason: string | null }) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  return (
    <span className="flex flex-wrap items-baseline gap-2">
      <Badge variant="destructive">{t("enteredInError")}</Badge>
      {reason ? <bdi dir={textDir(reason)} className="text-xs text-muted-foreground">{reason}</bdi> : null}
    </span>
  );
}

// Targets ------------------------------------------------------------------------------------------------------------

/** The targets of one plan with the last value of each and where it stands. */
export function TargetsSection({ patientId, plan, programLabel, providers, defaultProviderId, canDecide }: {
  patientId: string; plan: FollowUpPlanView; programLabel: string; providers: Provider[]; defaultProviderId?: string; canDecide: boolean;
}) {
  const t = useTranslations(`${NS}.targets`);
  const locale = useLocale();
  const [dialog, setDialog] = useState<{ open: boolean; editing: TargetView | null; stamp: number }>({ open: false, editing: null, stamp: 0 });
  const open = (editing: TargetView | null) => setDialog({ open: true, editing, stamp: Date.now() });
  const close = () => setDialog((current) => ({ ...current, open: false }));
  const canAdd = canDecide && plan.targets.length < TARGET_MEASURES.length;
  return (
    <PlanSection
      id={`targets-${plan.carePlanId}`}
      title={t("title")}
      action={canAdd ? <Button size="sm" variant="ghost" onClick={() => open(null)}><PlusIcon aria-hidden />{t("add")}</Button> : null}
    >
      {plan.targets.length ? (
        <ul className="divide-y">
          {plan.targets.map((target) => (
            <li key={target.id} className="px-4 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t(`measures.${target.measure}`)}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("targetLabel")} <bdi dir="ltr" className="tabular-nums">{formatTarget(target.measure, target.bounds, locale)}</bdi>
                    {" · "}{t("since", { date: formatDateOnly(target.since) })}
                  </p>
                </div>
                {canDecide ? <Button size="sm" variant="ghost" className="-me-2 -mt-1 shrink-0" onClick={() => open(target)}>{t("edit")}</Button> : null}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {target.last ? (
                  <>
                    <bdi dir="ltr" className="text-sm font-medium tabular-nums">{formatMeasured(target.last, locale)}</bdi>
                    <span className="text-xs text-muted-foreground tabular-nums">{formatDateOnly(target.last.on)} · {t(`sources.${target.last.source}`)}</span>
                  </>
                ) : <span className="text-xs text-muted-foreground">{t("noValue")}</span>}
                <TargetMark state={target.state} />
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="px-4 pb-3 text-sm text-muted-foreground">{t("empty")}</p>}
      {canDecide ? (
        <Dialog open={dialog.open} onOpenChange={(value) => setDialog((current) => ({ ...current, open: value }))}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{dialog.editing ? t("editTitle") : t("addTitle")}</DialogTitle>
              <DialogDescription><bdi>{programLabel}</bdi> · {t("description")}</DialogDescription>
            </DialogHeader>
            <TargetForm key={dialog.stamp} patientId={patientId} plan={plan} editing={dialog.editing} providers={providers}
              defaultProviderId={defaultProviderId} onDone={close} />
          </DialogContent>
        </Dialog>
      ) : null}
    </PlanSection>
  );
}

function TargetForm({ patientId, plan, editing, providers, defaultProviderId, onDone }: {
  patientId: string; plan: FollowUpPlanView; editing: TargetView | null; providers: Provider[]; defaultProviderId?: string; onDone: () => void;
}) {
  const t = useTranslations(`${NS}.targets`);
  const locale = useLocale();
  const [measure, setMeasure] = useState<string>(editing?.measure ?? "");
  const [state, action] = useSuccess(setTargetAction.bind(null, patientId), t("saved"), onDone);
  const set = new Set<string>(plan.targets.map((target) => target.measure));
  const ordered = [...plan.targetSuggestions, ...TARGET_MEASURES.filter((value) => !plan.targetSuggestions.includes(value))]
    .filter((value) => !set.has(value));
  const rule = measure ? TARGET_RULES[measure as TargetMeasure] : null;
  const v = (key: string) => state.values?.[key];
  const initial = (value: number | null | undefined) => (value === null || value === undefined ? undefined : formatResultNumber(value, locale));
  return (
    <form key={echoKey(state)} action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2"><FormError error={state.error} /></div>
      <input type="hidden" name="carePlanId" value={plan.carePlanId} />
      {editing ? (
        <>
          <input type="hidden" name="measure" value={editing.measure} />
          <p className="text-sm font-medium sm:col-span-2">{t(`measures.${editing.measure}`)}</p>
        </>
      ) : (
        <SelectField label={t("measure")} name="measure" required placeholder="—" value={measure} onChange={(event) => setMeasure(event.target.value)}
          options={ordered.map((value) => ({ value, label: t(`measures.${value}`) }))} error={state.fieldErrors?.measure} fieldClassName="sm:col-span-2" />
      )}
      {rule?.kind === "bp" ? (
        <>
          <TextField label={t("systolicHigh")} name="systolicHigh" inputMode="numeric" required dir="ltr"
            defaultValue={v("systolicHigh") ?? initial(editing?.bounds.high)} error={state.fieldErrors?.systolicHigh} />
          <TextField label={t("diastolicHigh")} name="diastolicHigh" inputMode="numeric" required dir="ltr"
            defaultValue={v("diastolicHigh") ?? initial(editing?.bounds.diastolicHigh)} error={state.fieldErrors?.diastolicHigh} />
          <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">{t("bpHint")}</p>
        </>
      ) : rule ? (
        <>
          <TextField label={t("low")} name="low" inputMode="decimal" optionalLabel dir="ltr"
            defaultValue={v("low") ?? initial(editing?.bounds.low)} error={state.fieldErrors?.low} />
          <TextField label={t("high")} name="high" inputMode="decimal" optionalLabel dir="ltr"
            defaultValue={v("high") ?? initial(editing?.bounds.high)} error={state.fieldErrors?.high} />
          <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">
            {rule.unit ? <>{t("unit")} <bdi dir="ltr">{rule.unit}</bdi> · </> : null}{t("rangeHint")}
          </p>
        </>
      ) : null}
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} fieldClassName="sm:col-span-2" />
      <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
        {editing ? <EndTarget targetId={editing.id} onDone={onDone} /> : <span />}
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}

function EndTarget({ targetId, onDone }: { targetId: string; onDone: () => void }) {
  const t = useTranslations(`${NS}.targets`);
  const errorText = useErrorText();
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const end = () => start(async () => {
    const result = await endTargetAction(targetId);
    if (result.error) toast.error(errorText(result.error));
    else {
      toast.success(t("ended"));
      onDone();
    }
  });
  if (!confirming) {
    return <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirming(true)}>{t("end")}</Button>;
  }
  return (
    <div className="flex max-w-xs flex-wrap items-center gap-2">
      <p className="w-full text-xs text-muted-foreground">{t("endHint")}</p>
      <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={end}>{t("confirmEnd")}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>{t("cancel")}</Button>
    </div>
  );
}

// INR ----------------------------------------------------------------------------------------------------------------

/** The INR log of a plan: range in force, last INR against it, next INR date, and the entries. */
export function InrSection({ patientId, plan, inr, programLabel, providers, defaultProviderId, canDecide, today }: {
  patientId: string; plan: FollowUpPlanView; inr: InrView; programLabel: string; providers: Provider[]; defaultProviderId?: string;
  canDecide: boolean; today: string;
}) {
  const t = useTranslations(`${NS}.inr`);
  const locale = useLocale();
  const target = plan.targets.find((item) => item.measure === "inr");
  const range = target ? formatTarget("inr", target.bounds, locale) : null;
  const [dialog, setDialog] = useState({ open: false, stamp: 0 });
  const last = inr.last;
  return (
    <PlanSection
      id={`inr-${plan.carePlanId}`}
      title={t("title")}
      action={canDecide ? <Button size="sm" variant="ghost" onClick={() => setDialog({ open: true, stamp: Date.now() })}><PlusIcon aria-hidden />{t("add")}</Button> : null}
    >
      {/* The range and where the last INR stands are in the plan's targets, just above. */}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pb-3">
        <div className="min-w-0 space-y-0.5">
          {last ? (
            <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span>{t("last")}</span>
              <bdi dir="ltr" className="font-medium tabular-nums">{formatResultNumber(last.inr, locale)}</bdi>
              <span className="text-xs text-muted-foreground tabular-nums">{formatDateOnly(last.measuredOn)}</span>
            </p>
          ) : <p className="text-sm text-muted-foreground">{t("none")}</p>}
          {last?.dose ? <p className="text-xs text-muted-foreground"><bdi dir={textDir(last.dose)}>{last.dose}</bdi></p> : null}
          {range ? null : <p className="text-xs text-muted-foreground">{t("noRange")}</p>}
        </div>
        {last?.nextInrOn && inr.nextState ? (
          <span className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{t("next")}</span>
            <DueLabel state={inr.nextState} dueOn={last.nextInrOn} bare />
          </span>
        ) : last ? <span className="text-xs text-muted-foreground">{t("noNext")}</span> : null}
      </div>
      {inr.entryCount ? (
        <details className="border-t px-4 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("log", { count: inr.entryCount })}</summary>
          <ul className="mt-2 space-y-2 rounded-lg bg-muted/40 p-3">
            {inr.entries.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                <span className={cn("tabular-nums", entry.enteredInError && "text-muted-foreground line-through")}>{formatDateOnly(entry.measuredOn)}</span>
                <span className={cn("flex items-baseline gap-1.5", entry.enteredInError && "text-muted-foreground line-through")}>
                  <span className="text-xs text-muted-foreground">{t("value")}</span>
                  <bdi dir="ltr" className="font-medium tabular-nums">{formatResultNumber(entry.inr, locale)}</bdi>
                </span>
                {entry.enteredInError ? null : <TargetMark state={entry.against} labelClassName="sr-only" />}
                {entry.dose ? <bdi dir={textDir(entry.dose)} className="text-muted-foreground">{entry.dose}</bdi> : null}
                {entry.nextInrOn ? <span className="text-xs text-muted-foreground">{t("nextOn", { date: formatDateOnly(entry.nextInrOn) })}</span> : null}
                <span className="text-xs text-muted-foreground"><bdi>{withTitle(entry.providerTitle, entry.providerName)}</bdi></span>
                {entry.enteredInError ? <ErrorMark reason={entry.errorReason} />
                  : canDecide ? <MarkErrorForm action={markInrEntryInErrorAction.bind(null, entry.id)} done={t("markedError")} /> : null}
              </li>
            ))}
            {inr.entryCount > inr.entries.length ? (
              <li className="text-xs text-muted-foreground">{t("older", { count: inr.entryCount - inr.entries.length })}</li>
            ) : null}
          </ul>
        </details>
      ) : null}
      {canDecide ? (
        <Dialog open={dialog.open} onOpenChange={(value) => setDialog((current) => ({ ...current, open: value }))}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("addTitle")}</DialogTitle>
              <DialogDescription>
                <bdi>{programLabel}</bdi>{" · "}
                {range ? <>{t("range")} <bdi dir="ltr" className="tabular-nums">{range}</bdi></> : t("noRange")}
              </DialogDescription>
            </DialogHeader>
            <InrForm key={dialog.stamp} patientId={patientId} carePlanId={plan.carePlanId} providers={providers}
              defaultProviderId={defaultProviderId} today={today} onDone={() => setDialog((current) => ({ ...current, open: false }))} />
          </DialogContent>
        </Dialog>
      ) : null}
    </PlanSection>
  );
}

function InrForm({ patientId, carePlanId, providers, defaultProviderId, today, onDone }: {
  patientId: string; carePlanId: string; providers: Provider[]; defaultProviderId?: string; today: string; onDone: () => void;
}) {
  const t = useTranslations(`${NS}.inr`);
  const [state, action] = useSuccess(addInrEntryAction.bind(null, patientId), t("saved"), onDone);
  const v = (key: string) => state.values?.[key];
  return (
    <form key={echoKey(state)} action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2"><FormError error={state.error} /></div>
      <input type="hidden" name="carePlanId" value={carePlanId} />
      <TextField label={t("measuredOn")} name="measuredOn" type="date" max={today} required defaultValue={v("measuredOn") ?? today}
        error={state.fieldErrors?.measuredOn} />
      <TextField label={t("value")} name="inr" inputMode="decimal" required dir="ltr" defaultValue={v("inr")} error={state.fieldErrors?.inr} />
      <TextField label={t("dose")} name="dose" optionalLabel maxLength={300} dir="auto" defaultValue={v("dose")} hint={t("doseHint")}
        error={state.fieldErrors?.dose} fieldClassName="sm:col-span-2" />
      <TextField label={t("nextInrOn")} name="nextInrOn" type="date" optionalLabel defaultValue={v("nextInrOn")} hint={t("nextHint")}
        error={state.fieldErrors?.nextInrOn} fieldClassName="sm:col-span-2" />
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} fieldClassName="sm:col-span-2" />
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}

// Home blood pressure ------------------------------------------------------------------------------------------------

function useSummaryText() {
  const t = useTranslations(`${NS}.homeBp`);
  return (summary: HomeBpSummary) => {
    const period = summary.from === summary.to
      ? t("periodDay", { date: formatDateOnly(summary.from) })
      : t("periodRange", { from: formatDateOnly(summary.from), to: formatDateOnly(summary.to) });
    return `${t("count", { count: summary.count })} · ${period}`;
  };
}

/** Home series the patient brought: last mean against the home target, the series and their readings. */
export function HomeBpCard({ patientId, homeBp, targetPlanLabel, providers, defaultProviderId, canRecord, today }: {
  patientId: string; homeBp: HomeBpView; targetPlanLabel: string | null; providers: Provider[]; defaultProviderId?: string;
  canRecord: boolean; today: string;
}) {
  const t = useTranslations(`${NS}.homeBp`);
  const locale = useLocale();
  const summaryText = useSummaryText();
  const [dialog, setDialog] = useState({ open: false, stamp: 0 });
  const last = homeBp.last;
  return (
    <article aria-labelledby="home-bp-heading" className="rounded-xl border bg-card">
      <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <h3 id="home-bp-heading" className="font-medium">{t("title")}</h3>
          <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
        </div>
        {canRecord ? (
          <Button size="sm" variant="outline" className="shrink-0" onClick={() => setDialog({ open: true, stamp: Date.now() })}><PlusIcon aria-hidden />{t("add")}</Button>
        ) : null}
      </header>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3">
        {last ? (
          <div className="min-w-0 space-y-0.5">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-sm">{t("mean")}</span>
              <bdi dir="ltr" className="text-lg font-medium tabular-nums">{last.summary.systolic}/{last.summary.diastolic} mmHg</bdi>
              {last.summary.pulse !== null ? <span className="text-xs text-muted-foreground">{t("pulse")} <bdi dir="ltr" className="tabular-nums">{last.summary.pulse}</bdi></span> : null}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">{summaryText(last.summary)}</p>
          </div>
        ) : <p className="text-sm text-muted-foreground">{t("none")}</p>}
        <div className="space-y-0.5 text-end">
          {homeBp.target ? (
            <>
              <p className="text-xs text-muted-foreground">
                {t("target")} <bdi dir="ltr" className="tabular-nums">{formatTarget("home_bp", homeBp.target.bounds, locale)}</bdi>
                {targetPlanLabel ? <> · <bdi>{targetPlanLabel}</bdi></> : null}
              </p>
              {last ? <TargetMark state={homeBp.state} /> : null}
            </>
          ) : <p className="max-w-64 text-xs text-muted-foreground">{t("noTarget")}</p>}
        </div>
      </div>
      {homeBp.seriesCount ? (
        <details className="border-t px-4 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("history", { count: homeBp.seriesCount })}</summary>
          <ul className="mt-2 space-y-3">
            {homeBp.series.map((series) => (
              <SeriesItem key={series.id} series={series} canRecord={canRecord} />
            ))}
            {homeBp.seriesCount > homeBp.series.length ? (
              <li className="text-xs text-muted-foreground">{t("older", { count: homeBp.seriesCount - homeBp.series.length })}</li>
            ) : null}
          </ul>
        </details>
      ) : null}
      {canRecord ? (
        <Dialog open={dialog.open} onOpenChange={(value) => setDialog((current) => ({ ...current, open: value }))}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{t("addTitle")}</DialogTitle>
              <DialogDescription>{t("addDescription")}</DialogDescription>
            </DialogHeader>
            <HomeBpForm key={dialog.stamp} patientId={patientId} providers={providers} defaultProviderId={defaultProviderId} today={today}
              onDone={() => setDialog((current) => ({ ...current, open: false }))} />
          </DialogContent>
        </Dialog>
      ) : null}
    </article>
  );
}

function SeriesItem({ series, canRecord }: { series: HomeBpSeriesView; canRecord: boolean }) {
  const t = useTranslations(`${NS}.homeBp`);
  const summaryText = useSummaryText();
  const struck = series.enteredInError && "text-muted-foreground line-through";
  return (
    <li className="rounded-lg bg-muted/40 p-3 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <bdi dir="ltr" className={cn("font-medium tabular-nums", struck)}>{series.summary.systolic}/{series.summary.diastolic} mmHg</bdi>
        <span className={cn("text-xs text-muted-foreground tabular-nums", struck)}>{summaryText(series.summary)}</span>
        <span className="text-xs text-muted-foreground"><bdi>{withTitle(series.providerTitle, series.providerName)}</bdi></span>
        {series.enteredInError ? <ErrorMark reason={series.errorReason} />
          : canRecord ? <MarkErrorForm action={markHomeBpSeriesInErrorAction.bind(null, series.id)} done={t("markedError")} /> : null}
      </div>
      {series.note ? <p className="mt-1 text-xs text-muted-foreground"><bdi dir={textDir(series.note)}>{series.note}</bdi></p> : null}
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("readings", { count: series.readings.length })}</summary>
        <table className="mt-2 w-full max-w-md text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 text-start font-normal">{t("date")}</th>
              <th className="py-1 text-start font-normal">{t("period")}</th>
              <th className="py-1 text-end font-normal">{t("systolic")}</th>
              <th className="py-1 text-end font-normal">{t("diastolic")}</th>
              <th className="py-1 text-end font-normal">{t("pulseLabel")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {series.readings.map((reading, index) => (
              <tr key={index} className="tabular-nums">
                <td className="py-1">{formatDateOnly(reading.measuredOn)}</td>
                <td className="py-1">{t(`periods.${reading.period}`)}</td>
                <td className="py-1 text-end">{reading.systolic}</td>
                <td className="py-1 text-end">{reading.diastolic}</td>
                <td className="py-1 text-end">{reading.pulse ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </li>
  );
}

/** Columns of a reading from sm up: date, moment, systolic, diastolic, pulse, remove. */
const READING_GRID = "sm:grid-cols-[9.5rem_minmax(0,8.5rem)_repeat(3,minmax(0,5rem))_2.25rem]";

type Row = { key: number; measuredOn: string; period: HomeBpPeriod; systolic: string; diastolic: string; pulse: string };
const FIRST_ROWS = 3;

function HomeBpForm({ patientId, providers, defaultProviderId, today, onDone }: {
  patientId: string; providers: Provider[]; defaultProviderId?: string; today: string; onDone: () => void;
}) {
  const t = useTranslations(`${NS}.homeBp`);
  const errorText = useErrorText();
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: FIRST_ROWS }, (_, key) => (
    { key, measuredOn: today, period: "morning", systolic: "", diastolic: "", pulse: "" }
  )));
  const common = useTranslations("common");
  const [state, action, pending] = useSuccess(addHomeBpSeriesAction.bind(null, patientId), t("saved"), onDone);
  // Submitted by hand: React's automatic reset after a form action would put the time selects of the rows back to their
  // first value while the state keeps the chosen one.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };
  const update = (key: number, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  // A new line repeats the date and moment of the one above: readings are usually typed day by day.
  const addRow = () => setRows((current) => {
    const previous = current.at(-1);
    const key = (current.reduce((max, row) => Math.max(max, row.key), -1)) + 1;
    return [...current, { key, measuredOn: previous?.measuredOn ?? today, period: previous?.period ?? "morning", systolic: "", diastolic: "", pulse: "" }];
  });
  const removeRow = (key: number) => setRows((current) => current.filter((row) => row.key !== key));
  const typed = rows.filter((row) => row.systolic || row.diastolic || row.pulse);
  const preview = seriesMean(typed.flatMap((row) => {
    const systolic = Number(row.systolic);
    const diastolic = Number(row.diastolic);
    if (!/^\d+$/.test(row.systolic) || !/^\d+$/.test(row.diastolic) || systolic <= diastolic) return [];
    return [{ measuredOn: row.measuredOn, period: row.period, systolic, diastolic, pulse: /^\d+$/.test(row.pulse) ? Number(row.pulse) : null }];
  }));
  const cellError = (index: number, field: string) => state.fieldErrors?.[`readings.${index}.${field}`];
  const rowError = (index: number) => ["measuredOn", "period", "systolic", "diastolic", "pulse"].map((field) => cellError(index, field)).find(Boolean);
  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <FormError error={state.error} />
      <input type="hidden" name="readings" value={JSON.stringify(rows.map((row) => ({
        measuredOn: row.measuredOn, period: row.period, systolic: row.systolic, diastolic: row.diastolic, pulse: row.pulse,
      })))} />
      {/* One line per reading from sm up, under the column names; two lines per reading on a phone, each value with
          its name as placeholder. */}
      <div>
        <div aria-hidden className={cn("mb-1 hidden gap-2 text-xs text-muted-foreground sm:grid", READING_GRID)}>
          <span>{t("date")}</span><span>{t("period")}</span><span>{t("systolic")}</span><span>{t("diastolic")}</span><span>{t("pulseLabel")}</span>
        </div>
        <ul className="grid gap-2">
          {rows.map((row, index) => {
            const label = (field: string) => `${field} · ${t("rowLabel", { row: index + 1 })}`;
            const error = rowError(index);
            return (
              <li key={row.key} className={cn("grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 rounded-lg border p-2 sm:rounded-none sm:border-0 sm:p-0", READING_GRID)}>
                <Input type="date" max={today} value={row.measuredOn} aria-label={label(t("date"))} aria-invalid={!!cellError(index, "measuredOn") || undefined}
                  onChange={(event) => update(row.key, { measuredOn: event.target.value })} />
                <NativeSelect value={row.period} aria-label={label(t("period"))} className="w-full"
                  onChange={(event) => update(row.key, { period: event.target.value as HomeBpPeriod })}>
                  {HOME_BP_PERIODS.map((period) => <NativeSelectOption key={period} value={period}>{t(`periods.${period}`)}</NativeSelectOption>)}
                </NativeSelect>
                <Button type="button" size="icon" variant="ghost" aria-label={t("removeRow", { row: index + 1 })} disabled={rows.length === 1}
                  onClick={() => removeRow(row.key)} className="sm:order-last">
                  <XIcon aria-hidden />
                </Button>
                <div className="col-span-3 grid grid-cols-3 gap-2 sm:contents">
                  {(["systolic", "diastolic", "pulse"] as const).map((field) => {
                    const name = t(field === "pulse" ? "pulseLabel" : field);
                    return (
                      <Input key={field} inputMode="numeric" dir="ltr" value={row[field]} placeholder={name} aria-label={label(name)}
                        aria-invalid={!!cellError(index, field) || undefined} onChange={(event) => update(row.key, { [field]: event.target.value })}
                        className="tabular-nums sm:placeholder:text-transparent" />
                    );
                  })}
                </div>
                {error ? <p className="col-span-full text-xs text-destructive sm:order-last">{errorText(error)}</p> : null}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" size="sm" variant="outline" onClick={addRow} disabled={rows.length >= MAX_HOME_BP_READINGS}>
          <PlusIcon aria-hidden />{t("addRow")}
        </Button>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {preview ? <>{t("preview", { count: preview.count })} <bdi dir="ltr" className="font-medium text-foreground tabular-nums">{preview.systolic}/{preview.diastolic} mmHg</bdi></> : null}
        </p>
      </div>
      {state.fieldErrors?.readings ? <p className="text-sm text-destructive">{errorText(state.fieldErrors.readings)}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("note")} name="note" optionalLabel maxLength={500} dir="auto" hint={t("noteHint")} error={state.fieldErrors?.note} />
        <SelectField label={t("provider")} name="providerId" required defaultValue={defaultProviderId ?? providers[0]?.id}
          options={providerOptions(providers)} error={state.fieldErrors?.providerId} />
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? <><Loader2Icon className="animate-spin" aria-hidden />{common("saving")}</> : t("save")}
        </Button>
      </div>
    </form>
  );
}
