"use client";

import Link from "next/link";
import { useActionState, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeftRightIcon, PlusIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { initialActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import type { PracticeSpecialty } from "@/lib/practice-specialties";
import { cn } from "@/lib/utils";
import { createReferralAction, recordReferralEventAction } from "../actions";
import { URGENCIES, type CorrespondentKind, type ReferralDirection, type ReferralEventKind, type ReferralStatus } from "../model";
import type { ReferralRow } from "../server";
import { CorrespondentForm } from "./correspondent-form";

type Option = { id: string; label: string };
export type ReferralSupport = {
  correspondents: { id: string; name: string; kind: CorrespondentKind; specialty: string | null }[];
  specialties: PracticeSpecialty[];
  colleagues: { id: string; name: string; specialties: PracticeSpecialty[] }[];
  letters: (Option & { kind: string })[];
  /** Null when the member may not open patient files. */
  files: (Option & { date: string })[] | null;
};

const TYPED = "__typed";
const fileUrl = (id: string) => `/api/clinical-files/${id}`;

/** Wording of a status depends on the direction: an outgoing referral not yet sent is "to send". */
export function useReferralStatusLabel() {
  const t = useTranslations("correspondence");
  return (direction: ReferralDirection, status: ReferralStatus) =>
    status === "created" ? t(`status.created_${direction}`) : t(`status.${status}`);
}

function NewReferralForm({ patientId, support, today, onClose }: { patientId: string; support: ReferralSupport; today: string; onClose: () => void }) {
  const t = useTranslations("correspondence");
  const ts = useTranslations("specialties.names");
  const [state, action] = useActionState(createReferralAction.bind(null, patientId), initialActionState);
  const v = state.values;
  const [direction, setDirection] = useState<ReferralDirection>((v?.direction as ReferralDirection) ?? "outgoing");
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);
  const [correspondentId, setCorrespondentId] = useState<string>(v?.correspondentId ?? "");
  const [creating, setCreating] = useState(false);
  const [toSpecialty, setToSpecialty] = useState<string>(v?.toSpecialty ?? support.specialties[0] ?? "");
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  const saved = useCallback((entry: { id: string; name: string }) => {
    setAdded((list) => [...list, entry]);
    setCorrespondentId(entry.id);
    setCreating(false);
  }, []);
  const cancelCreate = useCallback(() => setCreating(false), []);

  if (creating) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("referrals.newCorrespondentHint")}</p>
        <CorrespondentForm correspondent={null} onSaved={saved} onCancel={cancelCreate} />
      </div>
    );
  }

  const directions: ReferralDirection[] = support.specialties.length > 1 ? ["outgoing", "incoming", "internal"] : ["outgoing", "incoming"];
  const people = [
    ...support.correspondents.map((c) => ({ value: c.id, label: [c.name, c.specialty].filter(Boolean).join(" · ") })),
    ...added.map((c) => ({ value: c.id, label: c.name })),
  ];
  const colleagues = support.colleagues.filter((c) => !toSpecialty || c.specialties.includes(toSpecialty as PracticeSpecialty));
  const letters = support.letters;
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">{t("referrals.direction")}</legend>
        <input type="hidden" name="direction" value={direction} />
        <div className="inline-flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
          {directions.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={direction === item}
              onClick={() => setDirection(item)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm transition-colors",
                direction === item ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`directions.${item}`)}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{t(`referrals.directionHint.${direction}`)}</p>
      </fieldset>

      {direction === "internal" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={t("referrals.toSpecialty")}
            name="toSpecialty"
            value={toSpecialty}
            onChange={(e) => setToSpecialty(e.target.value)}
            required
            options={support.specialties.map((s) => ({ value: s, label: ts(s) }))}
          />
          <SelectField
            label={t("referrals.toProvider")}
            name="toProviderId"
            defaultValue={v?.toProviderId ?? ""}
            optionalLabel
            placeholder={t("referrals.anyColleague")}
            options={colleagues.map((c) => ({ value: c.id, label: c.name }))}
          />
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label={direction === "incoming" ? t("referrals.fromCorrespondent") : t("referrals.toCorrespondent")}
              name="correspondentId"
              value={correspondentId}
              onChange={(e) => setCorrespondentId(e.target.value)}
              required
              placeholder={t("referrals.chooseCorrespondent")}
              options={[...people, { value: TYPED, label: t("referrals.typedCorrespondent") }]}
            />
            {correspondentId === TYPED ? (
              <TextField label={t("referrals.correspondentName")} name="correspondentName" required defaultValue={v?.correspondentName} hint={t("referrals.correspondentNameHint")} dir="auto" />
            ) : null}
          </div>
          <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => setCreating(true)}>
            <PlusIcon aria-hidden />{t("referrals.addCorrespondent")}
          </Button>
        </div>
      )}

      <TextAreaField
        label={direction === "incoming" ? t("referrals.reasonIncoming") : t("referrals.reason")}
        name="reason"
        rows={3}
        required
        defaultValue={v?.reason}
        dir="auto"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t("referrals.urgency")} name="urgency" defaultValue={v?.urgency ?? "routine"} options={URGENCIES.map((u) => ({ value: u, label: t(`urgency.${u}`) }))} />
        <TextField label={t("referrals.referredOn")} name="referredOn" type="date" max={today} defaultValue={v?.referredOn ?? today} error={state.fieldErrors?.referredOn} />
      </div>
      {direction === "incoming" ? (
        support.files ? (
          <SelectField
            label={t("referrals.scannedLetter")}
            name="letterFileId"
            defaultValue={v?.letterFileId ?? ""}
            optionalLabel
            placeholder={support.files.length ? t("referrals.noAttachment") : t("referrals.noFiles")}
            hint={t("referrals.scannedLetterHint")}
            options={support.files.map((f) => ({ value: f.id, label: `${formatDateOnly(f.date)} · ${f.label}` }))}
          />
        ) : null
      ) : (
        <SelectField
          label={t("referrals.letter")}
          name="letterDocumentId"
          defaultValue={v?.letterDocumentId ?? ""}
          optionalLabel
          placeholder={letters.length ? t("referrals.noAttachment") : t("referrals.noLetters")}
          hint={t("referrals.letterHint")}
          options={letters.map((l) => ({ value: l.id, label: l.label }))}
        />
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
        <SubmitButton>{t("referrals.save")}</SubmitButton>
      </div>
    </form>
  );
}

function EventForm({ patientId, referral, kind, support, today, onClose }: {
  patientId: string; referral: ReferralRow; kind: ReferralEventKind; support: ReferralSupport; today: string; onClose: () => void;
}) {
  const t = useTranslations("correspondence");
  const [state, action] = useActionState(recordReferralEventAction.bind(null, patientId, referral.id, kind), initialActionState);
  const v = state.values;
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  const cancelling = kind === "cancelled";
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextField label={t("events.occurredOn")} name="occurredOn" type="date" min={referral.referredOn} max={today} defaultValue={v?.occurredOn ?? today} error={state.fieldErrors?.occurredOn} />
      {kind === "report_received" && support.files ? (
        <SelectField
          label={t("events.reportFile")}
          name="fileId"
          defaultValue={v?.fileId ?? ""}
          optionalLabel
          placeholder={support.files.length ? t("referrals.noAttachment") : t("referrals.noFiles")}
          hint={t("referrals.scannedLetterHint")}
          options={support.files.map((f) => ({ value: f.id, label: `${formatDateOnly(f.date)} · ${f.label}` }))}
        />
      ) : null}
      {kind === "report_sent" ? (
        <SelectField
          label={t("events.reportDocument")}
          name="documentId"
          defaultValue={v?.documentId ?? ""}
          optionalLabel
          placeholder={support.letters.length ? t("referrals.noAttachment") : t("referrals.noLetters")}
          hint={t("referrals.letterHint")}
          options={support.letters.map((l) => ({ value: l.id, label: l.label }))}
        />
      ) : null}
      <TextAreaField
        label={cancelling ? t("events.cancelReason") : t(kind === "report_received" || kind === "report_sent" ? "events.conclusion" : "events.note")}
        name="note"
        rows={3}
        required={cancelling}
        optionalLabel={!cancelling}
        defaultValue={v?.note}
        dir="auto"
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
        <SubmitButton variant={cancelling ? "destructive" : "default"}>{t(`events.save.${kind}`)}</SubmitButton>
      </div>
    </form>
  );
}

/** Who the referral is with, as one line: the correspondent, or the receiving specialty and colleague. */
function useCounterpart() {
  const ts = useTranslations("specialties.names");
  return (row: ReferralRow) =>
    row.direction === "internal"
      ? [row.toSpecialty ? ts(row.toSpecialty) : null, row.toProvider].filter(Boolean).join(" · ")
      : [row.correspondent?.name, row.correspondent?.specialty].filter(Boolean).join(" · ");
}

export function ReferralItem({ row, onStep, showPatient, patientHref }: {
  row: ReferralRow & { patientName?: string }; onStep?: (kind: ReferralEventKind) => void; showPatient?: boolean; patientHref?: string;
}) {
  const t = useTranslations("correspondence");
  const statusLabel = useReferralStatusLabel();
  const counterpart = useCounterpart();
  const closed = row.status === "cancelled" || row.nextSteps.length === 0;
  const [next, ...others] = row.nextSteps.filter((s) => s !== "cancelled");
  return (
    <li className="flex flex-col gap-2 px-4 py-3 @2xl:flex-row @2xl:items-start @2xl:justify-between @2xl:gap-3 sm:px-5">
      <div className="min-w-0 @2xl:flex-1">
        <p className="text-sm">
          <span className="font-medium">{t(`directions.${row.direction}`)}</span>
          <span className="text-muted-foreground"> · </span>
          <bdi>{counterpart(row)}</bdi>
          {row.urgency === "urgent" ? <span className="ms-2 inline-flex items-center rounded-md bg-destructive/10 px-1.5 py-0.5 text-xs font-medium text-destructive">{t("urgency.urgent")}</span> : null}
        </p>
        {showPatient && row.patientName ? (
          <p className="text-sm font-medium">
            {patientHref ? <Link href={patientHref} className="hover:underline"><bdi>{row.patientName}</bdi></Link> : <bdi>{row.patientName}</bdi>}
          </p>
        ) : null}
        <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm" dir="auto">{row.reason}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          <span className={cn("font-medium", row.status === "cancelled" ? "text-muted-foreground line-through decoration-1" : closed ? "text-foreground" : "text-amber-700 dark:text-amber-400")}>
            {statusLabel(row.direction, row.status)}
          </span>
          {" · "}
          <span className="tabular-nums">{formatDateOnly(row.referredOn)}</span>
          {row.provider ? <> · <bdi>{row.provider}</bdi></> : null}
        </p>
        {row.letterDocument || row.letterFile ? (
          <p className="mt-1 text-xs text-muted-foreground">
            {row.letterDocument ? <span>{t("referrals.letterShort")} <bdi>{row.letterDocument.number}</bdi></span> : null}
            {row.letterFile ? <a href={fileUrl(row.letterFile.id)} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">{t("referrals.letterShort")} <bdi>{row.letterFile.title}</bdi></a> : null}
          </p>
        ) : null}
        {row.events.length > 1 || row.events.some((e) => e.note || e.file || e.document) ? (
          <ol className="mt-2 space-y-1 border-s ps-3 text-xs text-muted-foreground">
            {row.events.map((event) => (
              <li key={event.kind}>
                <span className="text-foreground">{t(`events.done.${event.kind}`)}</span> · <span className="tabular-nums">{formatDateOnly(event.occurredOn)}</span>
                {event.document ? <> · <bdi>{event.document.number}</bdi></> : null}
                {event.file ? <> · <a href={fileUrl(event.file.id)} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline"><bdi>{event.file.title}</bdi></a></> : null}
                {event.note ? <p className="mt-0.5 whitespace-pre-line text-muted-foreground" dir="auto">{event.note}</p> : null}
              </li>
            ))}
          </ol>
        ) : null}
      </div>
      {onStep && !closed ? (
        <div className="-ms-2.5 flex shrink-0 flex-wrap gap-1 @2xl:ms-0 @2xl:max-w-[45%] @2xl:justify-end">
          {next ? <Button size="sm" variant="outline" onClick={() => onStep(next)}>{t(`events.action.${next}`)}</Button> : null}
          {others.map((kind) => <Button key={kind} size="sm" variant="ghost" onClick={() => onStep(kind)}>{t(`events.action.${kind}`)}</Button>)}
          <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => onStep("cancelled")}>{t("events.action.cancelled")}</Button>
        </div>
      ) : null}
    </li>
  );
}

export function ReferralStepDialog({ patientId, step, support, today, onClose }: {
  patientId: string; step: { referral: ReferralRow; kind: ReferralEventKind } | null; support: ReferralSupport; today: string; onClose: () => void;
}) {
  const t = useTranslations("correspondence");
  return (
    <Dialog open={step !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{step ? t(`events.title.${step.kind}`) : ""}</DialogTitle>
          <DialogDescription>{step ? t(`events.description.${step.kind}`) : ""}</DialogDescription>
        </DialogHeader>
        {step ? <EventForm patientId={patientId} referral={step.referral} kind={step.kind} support={support} today={today} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

export function ReferralsSection({ patientId, referrals, editable, support, today }: {
  patientId: string; referrals: ReferralRow[]; editable: boolean; support: ReferralSupport | null; today: string;
}) {
  const t = useTranslations("correspondence");
  const [creating, setCreating] = useState(false);
  const [step, setStep] = useState<{ referral: ReferralRow; kind: ReferralEventKind } | null>(null);
  const closeCreate = useCallback(() => setCreating(false), []);
  const closeStep = useCallback(() => setStep(null), []);
  return (
    <section className="@container overflow-hidden rounded-xl border bg-card" aria-labelledby="referrals-title">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4 sm:px-5">
        <div>
          <h2 id="referrals-title" className="flex items-center gap-2 font-semibold"><ArrowLeftRightIcon className="size-4 text-muted-foreground" aria-hidden />{t("referrals.sectionTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("referrals.sectionDescription")}</p>
        </div>
        {editable && support ? <Button size="sm" onClick={() => setCreating(true)}><PlusIcon aria-hidden />{t("referrals.new")}</Button> : null}
      </header>
      {referrals.length ? (
        <ul className="divide-y">
          {referrals.map((row) => (
            <ReferralItem key={row.id} row={row} onStep={editable && support ? (kind) => setStep({ referral: row, kind }) : undefined} />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">{t("referrals.empty")}</p>
      )}
      {support ? (
        <>
          <Dialog open={creating} onOpenChange={(open) => !open && closeCreate()}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>{t("referrals.newTitle")}</DialogTitle>
                <DialogDescription>{t("referrals.newDescription")}</DialogDescription>
              </DialogHeader>
              {creating ? <NewReferralForm patientId={patientId} support={support} today={today} onClose={closeCreate} /> : null}
            </DialogContent>
          </Dialog>
          <ReferralStepDialog patientId={patientId} step={step} support={support} today={today} onClose={closeStep} />
        </>
      ) : null}
    </section>
  );
}
