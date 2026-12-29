"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { PlusIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDateOnly } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { cn } from "@/lib/utils";
import {
  addExacerbationAction, addSoreThroatScoreAction, markExacerbationInErrorAction, markSoreThroatScoreInErrorAction,
} from "../actions/follow-up";
import { EXACERBATION_SEVERITIES, SORE_THROAT_AGE_BANDS, type SoreThroatAgeBand } from "../codes";
import { AGE_BAND_POINTS, MCISAAC_SIGNS, MCISAAC_SOURCE, mcIsaacTotal, type McIsaacSigns } from "../scores";
import type { ExacerbationLogView, ExacerbationView, FollowUpPlanView } from "../server/follow-up";
import type { SoreThroatAge, SoreThroatScoreView } from "../server/scores";
import { ErrorMark, MarkErrorForm, useSuccess } from "./follow-up-controls";
import { echoKey, PlanSection, providerOptions, textDir, type Provider } from "./shared";

const NS = "specialtyModules.general_medicine";
/** Points written with their sign, as in the published score: +1, 0, −1. */
const signed = (points: number) => (points > 0 ? `+${points}` : points < 0 ? `−${-points}` : "0");
const checkbox = "mt-0.5 size-4 shrink-0 accent-primary";

// Exacerbations ------------------------------------------------------------------------------------------------------

/** The exacerbation log of an asthma or COPD plan: how many in twelve months, the last one, and the entries. */
export function ExacerbationSection({ patientId, plan, log, programLabel, providers, defaultProviderId, canRecord, today }: {
  patientId: string; plan: FollowUpPlanView; log: ExacerbationLogView; programLabel: string; providers: Provider[];
  defaultProviderId?: string; canRecord: boolean; today: string;
}) {
  const t = useTranslations(`${NS}.followUp.exacerbations`);
  const [dialog, setDialog] = useState({ open: false, stamp: 0 });
  const { recent, last } = log;
  return (
    <PlanSection
      id={`exacerbations-${plan.carePlanId}`}
      title={t("title")}
      action={canRecord ? <Button size="sm" variant="ghost" onClick={() => setDialog({ open: true, stamp: Date.now() })}><PlusIcon aria-hidden />{t("add")}</Button> : null}
    >
      <div className="space-y-0.5 px-4 pb-3">
        {last ? (
          <>
            <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className="font-medium">{t("recent", { count: recent.count })}</span>
              <span className="text-xs text-muted-foreground">{t("last", { date: formatDateOnly(last.startedOn) })}</span>
            </p>
            {recent.oralCorticosteroids || recent.emergencyOrHospital ? (
              <p className="text-xs text-muted-foreground">
                {[
                  recent.oralCorticosteroids ? t("recentSteroids", { count: recent.oralCorticosteroids }) : null,
                  recent.emergencyOrHospital ? t("recentUrgent", { count: recent.emergencyOrHospital }) : null,
                ].filter(Boolean).join(" · ")}
              </p>
            ) : null}
          </>
        ) : <p className="text-sm text-muted-foreground">{t("none")}</p>}
      </div>
      {log.entryCount ? (
        <details className="border-t px-4 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("log", { count: log.entryCount })}</summary>
          <ul className="mt-2 space-y-2 rounded-lg bg-muted/40 p-3">
            {log.entries.map((entry) => <ExacerbationItem key={entry.id} entry={entry} canRecord={canRecord} />)}
            {log.entryCount > log.entries.length ? (
              <li className="text-xs text-muted-foreground">{t("older", { count: log.entryCount - log.entries.length })}</li>
            ) : null}
          </ul>
        </details>
      ) : null}
      {canRecord ? (
        <Dialog open={dialog.open} onOpenChange={(value) => setDialog((current) => ({ ...current, open: value }))}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("addTitle")}</DialogTitle>
              <DialogDescription><bdi>{programLabel}</bdi></DialogDescription>
            </DialogHeader>
            <ExacerbationForm key={dialog.stamp} patientId={patientId} carePlanId={plan.carePlanId} providers={providers}
              defaultProviderId={defaultProviderId} today={today} onDone={() => setDialog((current) => ({ ...current, open: false }))} />
          </DialogContent>
        </Dialog>
      ) : null}
    </PlanSection>
  );
}

function ExacerbationItem({ entry, canRecord }: { entry: ExacerbationView; canRecord: boolean }) {
  const t = useTranslations(`${NS}.followUp.exacerbations`);
  const care = [
    entry.oralCorticosteroids ? t("oralCorticosteroids") : null,
    entry.emergencyVisit ? t("emergencyVisit") : null,
    entry.hospitalised ? t("hospitalised") : null,
  ].filter(Boolean);
  return (
    <li className="space-y-0.5 text-sm">
      <p className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1", entry.enteredInError && "text-muted-foreground line-through")}>
        <span className="tabular-nums">{formatDateOnly(entry.startedOn)}</span>
        <span className="font-medium">{t(`severities.${entry.severity}`)}</span>
        {care.length ? <span className="text-muted-foreground">{care.join(" · ")}</span> : null}
      </p>
      {entry.triggers ? <Detail label={t("triggers")} text={entry.triggers} /> : null}
      {entry.treatment ? <Detail label={t("treatment")} text={entry.treatment} /> : null}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xs text-muted-foreground"><bdi>{withTitle(entry.providerTitle, entry.providerName)}</bdi></span>
        {entry.enteredInError ? <ErrorMark reason={entry.errorReason} />
          : canRecord ? <MarkErrorForm action={markExacerbationInErrorAction.bind(null, entry.id)} done={t("markedError")} /> : null}
      </div>
    </li>
  );
}

function Detail({ label, text }: { label: string; text: string }) {
  return (
    <p className="flex flex-wrap gap-x-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <bdi dir={textDir(text)}>{text}</bdi>
    </p>
  );
}

function ExacerbationForm({ patientId, carePlanId, providers, defaultProviderId, today, onDone }: {
  patientId: string; carePlanId: string; providers: Provider[]; defaultProviderId?: string; today: string; onDone: () => void;
}) {
  const t = useTranslations(`${NS}.followUp.exacerbations`);
  const [state, action] = useSuccess(addExacerbationAction.bind(null, patientId), t("saved"), onDone);
  const v = (key: string) => state.values?.[key];
  return (
    <form key={echoKey(state)} action={action} className="grid items-start gap-4 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2"><FormError error={state.error} /></div>
      <input type="hidden" name="carePlanId" value={carePlanId} />
      <TextField label={t("startedOn")} name="startedOn" type="date" max={today} required defaultValue={v("startedOn") ?? today}
        error={state.fieldErrors?.startedOn} />
      <SelectField label={t("severity")} name="severity" required defaultValue={v("severity")} placeholder="—" hint={t("severityHint")}
        options={EXACERBATION_SEVERITIES.map((value) => ({ value, label: t(`severities.${value}`) }))} error={state.fieldErrors?.severity} />
      <TextField label={t("triggers")} name="triggers" optionalLabel maxLength={300} dir="auto" defaultValue={v("triggers")}
        hint={t("triggersHint")} error={state.fieldErrors?.triggers} fieldClassName="sm:col-span-2" />
      <TextField label={t("treatment")} name="treatment" optionalLabel maxLength={500} dir="auto" defaultValue={v("treatment")}
        error={state.fieldErrors?.treatment} fieldClassName="sm:col-span-2" />
      <fieldset className="grid gap-2 sm:col-span-2">
        <legend className="mb-1 text-sm font-medium">{t("care")}</legend>
        {(["oralCorticosteroids", "emergencyVisit", "hospitalised"] as const).map((name) => (
          <label key={name} className="flex items-start gap-2 text-sm">
            <input type="checkbox" name={name} defaultChecked={v(name) === "on"} className={checkbox} />
            {t(name)}
          </label>
        ))}
      </fieldset>
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} fieldClassName="sm:col-span-2" />
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}

// McIsaac score ------------------------------------------------------------------------------------------------------

/** Opens the McIsaac form in a dialog; during a visit the score joins that visit. */
export function SoreThroatScoreButton({ patientId, appointmentId, age, providers, defaultProviderId }: {
  patientId: string; appointmentId: string | null; age: SoreThroatAge; providers: Provider[]; defaultProviderId?: string;
}) {
  const t = useTranslations(`${NS}.scores.mcisaac`);
  const [dialog, setDialog] = useState({ open: false, stamp: 0 });
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setDialog({ open: true, stamp: Date.now() })}><PlusIcon aria-hidden />{t("add")}</Button>
      <Dialog open={dialog.open} onOpenChange={(value) => setDialog((current) => ({ ...current, open: value }))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("addTitle")}</DialogTitle>
            <DialogDescription>{t("addDescription")}</DialogDescription>
          </DialogHeader>
          {age.underThree ? <p className="text-sm text-muted-foreground">{t("underThree")}</p> : (
            <SoreThroatScoreForm key={dialog.stamp} patientId={patientId} appointmentId={appointmentId} age={age} providers={providers}
              defaultProviderId={defaultProviderId} onDone={() => setDialog((current) => ({ ...current, open: false }))} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function SoreThroatScoreForm({ patientId, appointmentId, age, providers, defaultProviderId, onDone }: {
  patientId: string; appointmentId: string | null; age: SoreThroatAge; providers: Provider[]; defaultProviderId?: string; onDone: () => void;
}) {
  const t = useTranslations(`${NS}.scores.mcisaac`);
  const [state, action] = useSuccess(addSoreThroatScoreAction.bind(null, patientId), t("saved"), onDone);
  const v = (key: string) => state.values?.[key];
  const [signs, setSigns] = useState<McIsaacSigns>(() => ({
    fever: v("fever") === "on", noCough: v("noCough") === "on", tenderNodes: v("tenderNodes") === "on", tonsils: v("tonsils") === "on",
  }));
  const [chosen, setChosen] = useState<SoreThroatAgeBand | "">(() => (v("ageBand") as SoreThroatAgeBand | undefined) ?? "");
  const band = age.band ?? (chosen || null);
  const total = band ? mcIsaacTotal(signs, band) : null;
  return (
    <form key={echoKey(state)} action={action} className="grid gap-4" noValidate>
      <FormError error={state.error && state.error !== "fixErrors" ? state.error : undefined} />
      <input type="hidden" name="appointmentId" value={appointmentId ?? ""} />
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t("signsLegend")}</legend>
        {MCISAAC_SIGNS.map((sign) => (
          <label key={sign} className="flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary/40 has-[:checked]:bg-primary/5">
            <span className="flex items-start gap-2">
              <input type="checkbox" name={sign} checked={signs[sign]} className={checkbox}
                onChange={(event) => setSigns((current) => ({ ...current, [sign]: event.target.checked }))} />
              {t(`signs.${sign}`)}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">+1</span>
          </label>
        ))}
      </fieldset>
      {age.band ? (
        <div className="flex items-baseline justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
          <span>
            <span className="font-medium">{t("age")}</span>{" · "}{t(`ageBands.${age.band}`)}
            <span className="block text-xs text-muted-foreground">{t("ageFromBirthDate")}</span>
          </span>
          <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">{signed(AGE_BAND_POINTS[age.band])}</span>
        </div>
      ) : (
        <SelectField label={t("age")} name="ageBand" required value={chosen} onChange={(event) => setChosen(event.target.value as SoreThroatAgeBand | "")}
          placeholder="—" hint={t("ageChoose")} error={state.fieldErrors?.ageBand}
          options={SORE_THROAT_AGE_BANDS.map((value) => ({ value, label: `${t(`ageBands.${value}`)} (${signed(AGE_BAND_POINTS[value])})` }))} />
      )}
      <div className="flex items-baseline justify-between gap-3 border-t pt-3" aria-live="polite">
        <span className="text-sm font-medium">{t("total")}</span>
        <span className="text-2xl font-semibold tabular-nums" dir="ltr">{total === null ? "–" : signed(total)}</span>
      </div>
      <SourceNote />
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} />
      <div className="flex justify-end">
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}

/** The formula and the published source, shown wherever the score is. */
export function SourceNote() {
  const t = useTranslations(`${NS}.scores.mcisaac`);
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p>{t("formula")}</p>
      {/* The reference is cited as published, in English: its own left-to-right line under the label. */}
      <p>{t("source")}</p>
      <cite dir="ltr" className="block not-italic">{MCISAAC_SOURCE}</cite>
    </div>
  );
}

/** Recorded McIsaac scores: date, total, signs present, age band, practitioner. */
export function SoreThroatScoreList({ scores, count, canRecord, visitEncounterId }: {
  scores: SoreThroatScoreView[]; count: number; canRecord: boolean; visitEncounterId?: string | null;
}) {
  const t = useTranslations(`${NS}.scores.mcisaac`);
  return (
    <ul className="divide-y rounded-lg border bg-background">
      {scores.map((score) => {
        const present = MCISAAC_SIGNS.filter((sign) => score[sign]).map((sign) => t(`signs.${sign}`));
        return (
          <li key={score.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-3 py-2">
            <span className={cn("w-10 shrink-0 text-xl font-semibold tabular-nums", score.enteredInError && "text-muted-foreground line-through")} dir="ltr">
              {signed(score.total)}
            </span>
            <span className={cn("min-w-0 flex-1 space-y-0.5", score.enteredInError && "text-muted-foreground")}>
              <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-medium">{t("name")}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{formatDateOnly(score.scoredOn)}</span>
                {visitEncounterId && score.encounterId === visitEncounterId ? <span className="text-xs text-muted-foreground">{t("thisVisit")}</span> : null}
              </span>
              <span className="block text-xs text-muted-foreground">
                {present.length ? present.join(" · ") : t("noSigns")}
                {" · "}{t(`ageBands.${score.ageBand}`)}
                {score.ageFromBirthDate ? null : <> ({t("ageChosen")})</>}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-xs text-muted-foreground"><bdi>{withTitle(score.providerTitle, score.providerName)}</bdi></span>
                {score.enteredInError ? <ErrorMark reason={score.errorReason} />
                  : canRecord ? <MarkErrorForm action={markSoreThroatScoreInErrorAction.bind(null, score.id)} done={t("markedError")} /> : null}
              </span>
            </span>
          </li>
        );
      })}
      {count > scores.length ? <li className="px-3 py-2 text-xs text-muted-foreground">{t("older", { count: count - scores.length })}</li> : null}
    </ul>
  );
}
