"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { PlusIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDateOnly } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { cn } from "@/lib/utils";
import {
  addMedicationReviewAction, addScreeningRecordAction, markMedicationReviewInErrorAction, markScreeningRecordInErrorAction,
} from "../actions/follow-up";
import { SCREENING_CODES } from "../codes";
import { POLYPHARMACY_SOURCE } from "../prevention";
import type { MedicationReviewView, PatientPrevention, ScreeningRecordView } from "../server/prevention";
import { ErrorMark, MarkErrorForm, useSuccess } from "./follow-up-controls";
import { DueLabel, echoKey, providerOptions, textDir, type Provider } from "./shared";

const NS = "specialtyModules.general_medicine.prevention";
const checkbox = "mt-0.5 size-4 shrink-0 accent-primary";

type CardProps = { patientId: string; providers: Provider[]; defaultProviderId?: string; today: string };

function useDialog() {
  const [dialog, setDialog] = useState({ open: false, stamp: 0 });
  return {
    dialog,
    open: () => setDialog({ open: true, stamp: Date.now() }),
    onOpenChange: (value: boolean) => setDialog((current) => ({ ...current, open: value })),
    close: () => setDialog((current) => ({ ...current, open: false })),
  };
}

function CardHeader({ id, title, subtitle, action }: { id: string; title: string; subtitle: string; action?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
      <div className="min-w-0 flex-1">
        <h3 id={id} className="font-medium">{title}</h3>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </header>
  );
}

// Screenings -------------------------------------------------------------------------------------------------------

function useScreeningLabel() {
  const t = useTranslations(`${NS}.screenings`);
  return (record: Pick<ScreeningRecordView, "code" | "customLabel">) =>
    record.code === "other" && record.customLabel ? record.customLabel : t(`codes.${record.code}`);
}

function DoneOn({ record }: { record: ScreeningRecordView }) {
  const t = useTranslations(`${NS}.screenings`);
  return (
    <span className="whitespace-nowrap">
      <span className="tabular-nums">{formatDateOnly(record.doneOn)}</span>
      {record.approximate ? <span className="text-muted-foreground"> · {t("approximate")}</span> : null}
    </span>
  );
}

/** The screenings the patient already had, one line per test with its last date and result. */
export function ScreeningsCard({ screenings, records, recordCount, canRecord, ...props }: CardProps & {
  screenings: PatientPrevention["screenings"]; records: ScreeningRecordView[]; recordCount: number; canRecord: boolean;
}) {
  const t = useTranslations(`${NS}.screenings`);
  const label = useScreeningLabel();
  const { dialog, open, onOpenChange, close } = useDialog();
  return (
    <article aria-labelledby="screenings-heading" className="rounded-xl border bg-card">
      <CardHeader id="screenings-heading" title={t("title")} subtitle={t("subtitle")} action={canRecord ? (
        <Button size="sm" variant="outline" className="shrink-0" onClick={open}><PlusIcon aria-hidden />{t("add")}</Button>
      ) : null} />
      {screenings.length ? (
        <ul className="divide-y">
          {screenings.map(({ key, last, count }) => (
            <li key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
              <span className="min-w-0">
                <bdi className="text-sm font-medium">{label(last)}</bdi>
                {last.result ? <span className="block text-xs text-muted-foreground"><bdi dir={textDir(last.result)}>{last.result}</bdi></span> : null}
              </span>
              <span className="text-sm">
                <DoneOn record={last} />
                {count > 1 ? <span className="block text-end text-xs text-muted-foreground">{t("times", { count })}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="px-4 py-3 text-sm text-muted-foreground">{t("none")}</p>}
      {recordCount ? (
        <details className="border-t px-4 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("log", { count: recordCount })}</summary>
          <ul className="mt-2 space-y-2 rounded-lg bg-muted/40 p-3">
            {records.map((record) => <ScreeningItem key={record.id} record={record} canRecord={canRecord} />)}
            {recordCount > records.length ? (
              <li className="text-xs text-muted-foreground">{t("older", { count: recordCount - records.length })}</li>
            ) : null}
          </ul>
        </details>
      ) : null}
      {canRecord ? (
        <Dialog open={dialog.open} onOpenChange={onOpenChange}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("addTitle")}</DialogTitle>
              <DialogDescription>{t("addDescription")}</DialogDescription>
            </DialogHeader>
            <ScreeningForm key={dialog.stamp} {...props} onDone={close} />
          </DialogContent>
        </Dialog>
      ) : null}
    </article>
  );
}

function ScreeningItem({ record, canRecord }: { record: ScreeningRecordView; canRecord: boolean }) {
  const t = useTranslations(`${NS}.screenings`);
  const label = useScreeningLabel();
  return (
    <li className="space-y-0.5 text-sm">
      <p className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1", record.enteredInError && "text-muted-foreground line-through")}>
        <DoneOn record={record} />
        <bdi className="font-medium">{label(record)}</bdi>
      </p>
      {record.result ? <p className="text-xs text-muted-foreground"><bdi dir={textDir(record.result)}>{record.result}</bdi></p> : null}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xs text-muted-foreground"><bdi>{withTitle(record.providerTitle, record.providerName)}</bdi></span>
        {record.enteredInError ? <ErrorMark reason={record.errorReason} />
          : canRecord ? <MarkErrorForm action={markScreeningRecordInErrorAction.bind(null, record.id)} done={t("markedError")} /> : null}
      </div>
    </li>
  );
}

function ScreeningForm({ patientId, providers, defaultProviderId, today, onDone }: CardProps & { onDone: () => void }) {
  const t = useTranslations(`${NS}.screenings`);
  const [state, action] = useSuccess(addScreeningRecordAction.bind(null, patientId), t("saved"), onDone);
  const v = (key: string) => state.values?.[key];
  const [code, setCode] = useState(() => v("code") ?? "");
  return (
    <form key={echoKey(state)} action={action} className="grid items-start gap-4" noValidate>
      <FormError error={state.error} />
      <SelectField label={t("code")} name="code" required value={code} onChange={(event) => setCode(event.target.value)} placeholder="—"
        options={SCREENING_CODES.map((value) => ({ value, label: t(`codes.${value}`) }))} error={state.fieldErrors?.code} />
      {code === "other" ? (
        <TextField label={t("customLabel")} name="customLabel" required maxLength={120} dir="auto" defaultValue={v("customLabel")}
          error={state.fieldErrors?.customLabel} />
      ) : null}
      <div className="grid gap-2">
        <TextField label={t("doneOn")} name="doneOn" type="date" max={today} required defaultValue={v("doneOn")} error={state.fieldErrors?.doneOn} />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="approximate" defaultChecked={v("approximate") === "on"} className={checkbox} />
          <span>
            {t("approximateLabel")}
            <span className="block text-xs text-muted-foreground">{t("approximateHint")}</span>
          </span>
        </label>
      </div>
      <TextField label={t("result")} name="result" optionalLabel maxLength={300} dir="auto" defaultValue={v("result")} hint={t("resultHint")}
        error={state.fieldErrors?.result} />
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} />
      <div className="flex justify-end">
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}

// Medication review ------------------------------------------------------------------------------------------------

/** How many treatments are current, the last review of them and when the next one is due. */
export function MedicationReviewCard({ medicines, reviews, canDecide, ...props }: CardProps & {
  medicines: PatientPrevention["medicines"]; reviews: PatientPrevention["reviews"]; canDecide: boolean;
}) {
  const t = useTranslations(`${NS}.medication`);
  const { dialog, open, onOpenChange, close } = useDialog();
  const { last } = reviews;
  return (
    <article aria-labelledby="medication-review-heading" className="rounded-xl border bg-card">
      <CardHeader id="medication-review-heading" title={t("title")} subtitle={t("subtitle")} action={canDecide ? (
        <Button size="sm" variant="outline" className="shrink-0" onClick={open}><PlusIcon aria-hidden />{t("add")}</Button>
      ) : null} />
      <div className="space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium">{t("current", { count: medicines.count })}</p>
            {last ? (
              <p className="text-xs text-muted-foreground">
                {t("last", { date: formatDateOnly(last.reviewedOn) })}{" · "}{t("countAtReview", { count: last.medicineCount })}
              </p>
            ) : <p className="text-xs text-muted-foreground">{t("none")}</p>}
          </div>
          {last?.nextReviewOn && reviews.nextState ? (
            <div className="space-y-0.5">
              <p className="text-xs text-muted-foreground">{t("next")}</p>
              <DueLabel state={reviews.nextState} dueOn={last.nextReviewOn} bare />
            </div>
          ) : null}
        </div>
        {last?.changes ? (
          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground">{t("changes")}</p>
            <p className="text-sm"><bdi dir={textDir(last.changes)} className="whitespace-pre-line">{last.changes}</bdi></p>
          </div>
        ) : null}
        {medicines.polypharmacy ? (
          <div className="space-y-1 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
            <p className="text-foreground">{t("polypharmacy")}</p>
            <p>{t("source")}</p>
            <cite dir="ltr" className="block not-italic">{POLYPHARMACY_SOURCE}</cite>
          </div>
        ) : null}
      </div>
      {reviews.entryCount ? (
        <details className="border-t px-4 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t("log", { count: reviews.entryCount })}</summary>
          <ul className="mt-2 space-y-2 rounded-lg bg-muted/40 p-3">
            {reviews.entries.map((review) => <ReviewItem key={review.id} review={review} canDecide={canDecide} />)}
            {reviews.entryCount > reviews.entries.length ? (
              <li className="text-xs text-muted-foreground">{t("older", { count: reviews.entryCount - reviews.entries.length })}</li>
            ) : null}
          </ul>
        </details>
      ) : null}
      {canDecide ? (
        <Dialog open={dialog.open} onOpenChange={onOpenChange}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("addTitle")}</DialogTitle>
              <DialogDescription>{t("addDescription", { count: medicines.count })}</DialogDescription>
            </DialogHeader>
            <ReviewForm key={dialog.stamp} {...props} onDone={close} />
          </DialogContent>
        </Dialog>
      ) : null}
    </article>
  );
}

function ReviewItem({ review, canDecide }: { review: MedicationReviewView; canDecide: boolean }) {
  const t = useTranslations(`${NS}.medication`);
  return (
    <li className="space-y-0.5 text-sm">
      <p className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1", review.enteredInError && "text-muted-foreground line-through")}>
        <span className="tabular-nums">{formatDateOnly(review.reviewedOn)}</span>
        <span>{t("countAtReview", { count: review.medicineCount })}</span>
        {review.nextReviewOn ? <span className="text-muted-foreground">{t("nextOn", { date: formatDateOnly(review.nextReviewOn) })}</span> : null}
      </p>
      {review.changes ? <p className="text-xs text-muted-foreground"><bdi dir={textDir(review.changes)} className="whitespace-pre-line">{review.changes}</bdi></p> : null}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xs text-muted-foreground"><bdi>{withTitle(review.providerTitle, review.providerName)}</bdi></span>
        {review.enteredInError ? <ErrorMark reason={review.errorReason} />
          : canDecide ? <MarkErrorForm action={markMedicationReviewInErrorAction.bind(null, review.id)} done={t("markedError")} /> : null}
      </div>
    </li>
  );
}

function ReviewForm({ patientId, providers, defaultProviderId, today, onDone }: CardProps & { onDone: () => void }) {
  const t = useTranslations(`${NS}.medication`);
  const [state, action] = useSuccess(addMedicationReviewAction.bind(null, patientId), t("saved"), onDone);
  const v = (key: string) => state.values?.[key];
  return (
    <form key={echoKey(state)} action={action} className="grid items-start gap-4 sm:grid-cols-2" noValidate>
      <div className="sm:col-span-2"><FormError error={state.error} /></div>
      <TextField label={t("reviewedOn")} name="reviewedOn" type="date" max={today} required defaultValue={v("reviewedOn") ?? today}
        error={state.fieldErrors?.reviewedOn} />
      <TextField label={t("nextReviewOn")} name="nextReviewOn" type="date" optionalLabel
        defaultValue={v("nextReviewOn")} hint={t("nextReviewHint")} error={state.fieldErrors?.nextReviewOn} />
      <TextAreaField label={t("changes")} name="changes" optionalLabel rows={3} maxLength={1000} dir="auto" defaultValue={v("changes")}
        hint={t("changesHint")} error={state.fieldErrors?.changes} fieldClassName="sm:col-span-2" />
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id}
        options={providerOptions(providers)} error={state.fieldErrors?.providerId} fieldClassName="sm:col-span-2" />
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}
