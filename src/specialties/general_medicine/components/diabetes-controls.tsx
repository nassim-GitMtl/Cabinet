"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, CircleDashedIcon, PlusIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField, useErrorText } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDateOnly } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { cn } from "@/lib/utils";
import {
  addEducationSessionAction, addRamadanPlanAction, markEducationSessionInErrorAction, markRamadanPlanInErrorAction,
} from "../actions/follow-up";
import { EDUCATION_TOPICS, RAMADAN_DECISIONS, RAMADAN_RISK_CATEGORIES, type EducationTopic } from "../codes";
import type { DiabetesLogsView, EducationSessionView, RamadanPlanView } from "../server/diabetes";
import { ErrorMark, MarkErrorForm, useSuccess } from "./follow-up-controls";
import { echoKey, PlanSection, providerOptions, textDir, type Provider } from "./shared";

const NS = "specialtyModules.general_medicine.followUp";
const LISTED_TOPICS = EDUCATION_TOPICS.filter((topic) => topic !== "other");
const checkbox = "mt-0.5 size-4 shrink-0 accent-primary";

type SectionProps = {
  patientId: string; carePlanId: string; programLabel: string; providers: Provider[]; defaultProviderId?: string; today: string;
};

function useDialog() {
  const [dialog, setDialog] = useState({ open: false, stamp: 0 });
  return {
    dialog,
    open: () => setDialog({ open: true, stamp: Date.now() }),
    onOpenChange: (value: boolean) => setDialog((current) => ({ ...current, open: value })),
    close: () => setDialog((current) => ({ ...current, open: false })),
  };
}

// Education --------------------------------------------------------------------------------------------------------

/** Diabetes education of a plan: the last session and which topics of the list have been covered. */
export function EducationSection({ education, canRecord, ...props }: SectionProps & { education: DiabetesLogsView["education"]; canRecord: boolean }) {
  const t = useTranslations(`${NS}.education`);
  const { dialog, open, onOpenChange, close } = useDialog();
  const covered = new Set<EducationTopic>(education.covered);
  return (
    <PlanSection
      id={`education-${props.carePlanId}`}
      title={t("title")}
      action={canRecord ? <Button size="sm" variant="ghost" onClick={open}><PlusIcon aria-hidden />{t("add")}</Button> : null}
    >
      <div className="space-y-2 px-4 pb-3">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          {education.last ? <span className="font-medium">{t("last", { date: formatDateOnly(education.last.givenOn) })}</span>
            : <span className="text-muted-foreground">{t("none")}</span>}
          <span className="text-xs text-muted-foreground">{t("covered", { count: covered.size, total: LISTED_TOPICS.length })}</span>
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {LISTED_TOPICS.map((topic) => (
            <li key={topic} className={cn("inline-flex items-center gap-1.5 text-xs", covered.has(topic) ? "text-foreground" : "text-muted-foreground")}>
              {covered.has(topic) ? <CheckIcon className="size-3.5 shrink-0 text-primary" aria-hidden /> : <CircleDashedIcon className="size-3.5 shrink-0" aria-hidden />}
              <span>{t(`topics.${topic}`)}</span>
              <span className="sr-only">{covered.has(topic) ? t("coveredMark") : t("notCoveredMark")}</span>
            </li>
          ))}
        </ul>
      </div>
      {education.sessionCount ? (
        <details className="border-t px-4 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("log", { count: education.sessionCount })}</summary>
          <ul className="mt-2 space-y-2 rounded-lg bg-muted/40 p-3">
            {education.sessions.map((session) => <SessionItem key={session.id} session={session} canRecord={canRecord} />)}
            {education.sessionCount > education.sessions.length ? (
              <li className="text-xs text-muted-foreground">{t("older", { count: education.sessionCount - education.sessions.length })}</li>
            ) : null}
          </ul>
        </details>
      ) : null}
      {canRecord ? (
        <Dialog open={dialog.open} onOpenChange={onOpenChange}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("addTitle")}</DialogTitle>
              <DialogDescription><bdi>{props.programLabel}</bdi></DialogDescription>
            </DialogHeader>
            <EducationForm key={dialog.stamp} {...props} onDone={close} />
          </DialogContent>
        </Dialog>
      ) : null}
    </PlanSection>
  );
}

function SessionItem({ session, canRecord }: { session: EducationSessionView; canRecord: boolean }) {
  const t = useTranslations(`${NS}.education`);
  const topics = session.topics.map((topic) => (topic === "other" ? session.otherTopic ?? t("topics.other") : t(`topics.${topic}`)));
  return (
    <li className="space-y-0.5 text-sm">
      <p className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1", session.enteredInError && "text-muted-foreground line-through")}>
        <span className="tabular-nums">{formatDateOnly(session.givenOn)}</span>
        <bdi>{topics.join(" · ")}</bdi>
      </p>
      {session.note ? <p className="text-xs text-muted-foreground"><bdi dir={textDir(session.note)}>{session.note}</bdi></p> : null}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xs text-muted-foreground"><bdi>{withTitle(session.providerTitle, session.providerName)}</bdi></span>
        {session.enteredInError ? <ErrorMark reason={session.errorReason} />
          : canRecord ? <MarkErrorForm action={markEducationSessionInErrorAction.bind(null, session.id)} done={t("markedError")} /> : null}
      </div>
    </li>
  );
}

function EducationForm({ patientId, carePlanId, providers, defaultProviderId, today, onDone }: SectionProps & { onDone: () => void }) {
  const t = useTranslations(`${NS}.education`);
  const errorText = useErrorText();
  const [state, action] = useSuccess(addEducationSessionAction.bind(null, patientId), t("saved"), onDone);
  const v = (key: string) => state.values?.[key];
  const [other, setOther] = useState(() => v("topic_other") === "on");
  const topicsError = errorText(state.fieldErrors?.topics);
  return (
    <form key={echoKey(state)} action={action} className="grid items-start gap-4" noValidate>
      <FormError error={state.error} />
      <input type="hidden" name="carePlanId" value={carePlanId} />
      <TextField label={t("givenOn")} name="givenOn" type="date" max={today} required defaultValue={v("givenOn") ?? today}
        error={state.fieldErrors?.givenOn} />
      <fieldset className="grid gap-2" aria-invalid={topicsError ? true : undefined} aria-describedby={topicsError ? "education-topics-error" : undefined}>
        <legend className="mb-1 text-sm font-medium">{t("topicsLegend")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {EDUCATION_TOPICS.map((topic) => (
            <label key={topic} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name={`topic_${topic}`} defaultChecked={v(`topic_${topic}`) === "on"} className={checkbox}
                onChange={topic === "other" ? (event) => setOther(event.target.checked) : undefined} />
              {t(`topics.${topic}`)}
            </label>
          ))}
        </div>
        {topicsError ? <p id="education-topics-error" className="text-sm text-destructive">{topicsError}</p> : null}
      </fieldset>
      {other ? (
        <TextField label={t("otherTopic")} name="otherTopic" required maxLength={120} dir="auto" defaultValue={v("otherTopic")}
          error={state.fieldErrors?.otherTopic} />
      ) : null}
      <TextField label={t("note")} name="note" optionalLabel maxLength={500} dir="auto" defaultValue={v("note")} hint={t("noteHint")}
        error={state.fieldErrors?.note} />
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} />
      <div className="flex justify-end">
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}

// Ramadan ----------------------------------------------------------------------------------------------------------

/** The fasting plan of the coming (or current) Ramadan, and the plans of other years. */
export function RamadanSection({ ramadan, canDecide, ...props }: SectionProps & { ramadan: DiabetesLogsView["ramadan"]; canDecide: boolean }) {
  const t = useTranslations(`${NS}.ramadan`);
  const { dialog, open, onOpenChange, close } = useDialog();
  const { period, current } = ramadan;
  const others = ramadan.plans.filter((plan) => plan.id !== current?.id);
  return (
    <PlanSection
      id={`ramadan-${props.carePlanId}`}
      title={t("year", { year: period.year })}
      action={canDecide ? <Button size="sm" variant="ghost" onClick={open}><PlusIcon aria-hidden />{current ? t("replace") : t("add")}</Button> : null}
    >
      <div className="space-y-3 px-4 pb-3">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {period.ongoing ? <Badge variant="secondary">{t("ongoing")}</Badge> : null}
          <span className="tabular-nums">{t("period", { start: formatDateOnly(period.startsOn), end: formatDateOnly(period.endsOn) })}</span>
          <span>{t("periodNote")}</span>
        </p>
        {current ? <PlanDetails plan={current} canDecide={canDecide} /> : <p className="text-sm text-muted-foreground">{t("none", { year: period.year })}</p>}
      </div>
      {others.length ? (
        <details className="border-t px-4 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("log", { count: others.length })}</summary>
          <ul className="mt-2 space-y-3 rounded-lg bg-muted/40 p-3">
            {others.map((plan) => (
              <li key={plan.id} className="space-y-2">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {t("year", { year: plan.hijriYear })}
                  {plan.replaced ? <Badge variant="outline">{t("replaced")}</Badge> : null}
                </p>
                <PlanDetails plan={plan} canDecide={canDecide} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {canDecide ? (
        <Dialog open={dialog.open} onOpenChange={onOpenChange}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{t("addTitle")}</DialogTitle>
              <DialogDescription><bdi>{props.programLabel}</bdi></DialogDescription>
            </DialogHeader>
            <RamadanForm key={dialog.stamp} {...props} years={ramadan.years} onDone={close} />
          </DialogContent>
        </Dialog>
      ) : null}
    </PlanSection>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-xs text-muted-foreground sm:pt-0.5">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </>
  );
}

const Text = ({ text }: { text: string }) => <bdi dir={textDir(text)} className="whitespace-pre-line">{text}</bdi>;

function PlanDetails({ plan, canDecide }: { plan: RamadanPlanView; canDecide: boolean }) {
  const t = useTranslations(`${NS}.ramadan`);
  return (
    <div className="space-y-2">
      <dl className={cn("grid gap-x-4 gap-y-1.5 sm:grid-cols-[10rem_minmax(0,1fr)]", plan.enteredInError && "text-muted-foreground line-through")}>
        <Row label={t("riskCategory")}><span className="font-medium">{t(`risks.${plan.riskCategory}`)}</span></Row>
        <Row label={t("reference")}><Text text={plan.riskSource} /></Row>
        <Row label={t("decision")}><span className="font-medium">{t(`decisions.${plan.decision}`)}</span></Row>
        {plan.treatmentChanges ? <Row label={t("treatmentChanges")}><Text text={plan.treatmentChanges} /></Row> : null}
        {plan.monitoring ? <Row label={t("monitoring")}><Text text={plan.monitoring} /></Row> : null}
        {plan.breakFast ? <Row label={t("breakFast")}><Text text={plan.breakFast} /></Row> : null}
      </dl>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xs text-muted-foreground">
          <bdi>{withTitle(plan.providerTitle, plan.providerName)}</bdi>{" · "}{t("discussedOn")} <span className="tabular-nums">{formatDateOnly(plan.discussedOn)}</span>
        </span>
        {plan.enteredInError ? <ErrorMark reason={plan.errorReason} />
          : canDecide ? <MarkErrorForm action={markRamadanPlanInErrorAction.bind(null, plan.id)} done={t("markedError")} /> : null}
      </div>
    </div>
  );
}

function RamadanForm({ patientId, carePlanId, providers, defaultProviderId, today, years, onDone }: SectionProps & { years: number[]; onDone: () => void }) {
  const t = useTranslations(`${NS}.ramadan`);
  const [state, action] = useSuccess(addRamadanPlanAction.bind(null, patientId), t("saved"), onDone);
  const v = (key: string) => state.values?.[key];
  return (
    <form key={echoKey(state)} action={action} className="grid items-start gap-4 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2"><FormError error={state.error} /></div>
      <input type="hidden" name="carePlanId" value={carePlanId} />
      <SelectField label={t("hijriYear")} name="hijriYear" required defaultValue={v("hijriYear") ?? String(years[0])}
        options={years.map((year) => ({ value: String(year), label: t("yearOption", { year }) }))} error={state.fieldErrors?.hijriYear} />
      <TextField label={t("discussedOn")} name="discussedOn" type="date" max={today} required defaultValue={v("discussedOn") ?? today}
        error={state.fieldErrors?.discussedOn} />
      <SelectField label={t("riskCategory")} name="riskCategory" required defaultValue={v("riskCategory")} placeholder="—"
        options={RAMADAN_RISK_CATEGORIES.map((value) => ({ value, label: t(`risks.${value}`) }))} error={state.fieldErrors?.riskCategory} />
      <TextField label={t("riskSource")} name="riskSource" required maxLength={300} dir="auto" defaultValue={v("riskSource")}
        hint={t("riskSourceHint")} error={state.fieldErrors?.riskSource} />
      <SelectField label={t("decision")} name="decision" required defaultValue={v("decision")} placeholder="—"
        options={RAMADAN_DECISIONS.map((value) => ({ value, label: t(`decisions.${value}`) }))} error={state.fieldErrors?.decision}
        fieldClassName="sm:col-span-2" />
      <TextAreaField label={t("treatmentChanges")} name="treatmentChanges" optionalLabel rows={3} maxLength={1000} dir="auto"
        defaultValue={v("treatmentChanges")} hint={t("treatmentHint")} error={state.fieldErrors?.treatmentChanges} fieldClassName="sm:col-span-2" />
      <TextAreaField label={t("monitoring")} name="monitoring" optionalLabel rows={2} maxLength={500} dir="auto"
        defaultValue={v("monitoring")} hint={t("monitoringHint")} error={state.fieldErrors?.monitoring} />
      <TextAreaField label={t("breakFast")} name="breakFast" optionalLabel rows={2} maxLength={500} dir="auto"
        defaultValue={v("breakFast")} hint={t("breakFastHint")} error={state.fieldErrors?.breakFast} />
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} fieldClassName="sm:col-span-2" />
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}
