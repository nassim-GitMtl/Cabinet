"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckIcon, Clock3Icon, CopyIcon, MessageCircleIcon, UserRoundXIcon } from "lucide-react";
import { toast } from "sonner";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField, useErrorText } from "@/components/form";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { initialActionState } from "@/lib/action-state";
import {
  createWaitlistEntryAction,
  createWaitlistOfferAction,
  withdrawWaitlistEntryAction,
} from "../actions";

type Option = { value: string; label: string };
type Setup = { patients: Option[]; providers: Option[]; branches: Option[]; types: Option[] };
type Entry = {
  id: string;
  patientId: string;
  patientName: string;
  patientNumber: string;
  phone: string | null;
  providerName: string | null;
  branchName: string | null;
  typeName: string | null;
  weekdays: number[];
  windowStart: string;
  windowEnd: string;
  durationMin: number;
  priority: "low" | "standard" | "high";
  expiresOn: string | null;
  note: string | null;
};
type Match = Entry & { offer: { status: string; expiresAt: string } | null };
type Slot = {
  id: string;
  when: string;
  durationMin: number;
  providerName: string;
  branchName: string;
  typeName: string | null;
  reason: string;
  matches: Match[];
};

export function WaitlistBoard({ setup, entries, slots, origin, clinicName }: { setup: Setup; entries: Entry[]; slots: Slot[]; origin: string; clinicName: string }) {
  const t = useTranslations("waitlist");
  return (
    <div className="grid gap-8 xl:grid-cols-[23rem_minmax(0,1fr)]">
      <section className="self-start rounded-xl border bg-card p-5 xl:sticky xl:top-6" aria-labelledby="waitlist-new-title">
        <h2 id="waitlist-new-title" className="font-semibold">{t("newTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("newHint")}</p>
        <EntryForm setup={setup} />
      </section>
      <div className="min-w-0 space-y-8">
        <section aria-labelledby="waitlist-slots-title">
          <div className="mb-3 flex items-baseline justify-between gap-3 border-b pb-2">
            <div>
              <h2 id="waitlist-slots-title" className="font-semibold">{t("freedSlots")}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{t("freedSlotsHint")}</p>
            </div>
            <span className="text-sm text-muted-foreground tabular-nums">{t("slotCount", { count: slots.length })}</span>
          </div>
          {slots.length ? <ol className="divide-y border-y">
            {slots.map((slot) => <SlotRow key={slot.id} slot={slot} origin={origin} clinicName={clinicName} />)}
          </ol> : <EmptyState text={t("noSlots")} />}
        </section>
        <section aria-labelledby="waitlist-active-title">
          <div className="mb-3 flex items-baseline justify-between gap-3 border-b pb-2">
            <div>
              <h2 id="waitlist-active-title" className="font-semibold">{t("activeRequests")}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{t("activeHint")}</p>
            </div>
            <span className="text-sm text-muted-foreground tabular-nums">{t("requestCount", { count: entries.length })}</span>
          </div>
          {entries.length ? <ul className="divide-y border-y">{entries.map((entry) => <EntryRow key={entry.id} entry={entry} />)}</ul> : <EmptyState text={t("noRequests")} />}
        </section>
      </div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <p className="border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">{text}</p>;
}

function EntryForm({ setup }: { setup: Setup }) {
  const t = useTranslations("waitlist");
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action] = useActionState(createWaitlistEntryAction, initialActionState);
  useEffect(() => { if (state.ok) { formRef.current?.reset(); toast.success(t("created")); } }, [state.ok, t]);
  return <form ref={formRef} action={action} className="mt-5 grid gap-4" noValidate>
    <FormError error={state.error} />
    <SelectField label={t("patient")} name="patientId" options={setup.patients} placeholder={t("choosePatient")} required defaultValue={state.values?.patientId} error={state.fieldErrors?.patientId} />
    <SelectField label={t("type")} name="appointmentTypeId" options={setup.types} placeholder={t("anyType")} defaultValue={state.values?.appointmentTypeId} />
    <SelectField label={t("provider")} name="preferredProviderId" options={setup.providers} placeholder={t("anyProvider")} defaultValue={state.values?.preferredProviderId} />
    <SelectField label={t("site")} name="preferredBranchId" options={setup.branches} placeholder={t("anySite")} defaultValue={state.values?.preferredBranchId} />
    <fieldset>
      <legend className="text-sm font-medium">{t("days")}</legend>
      <p className="mt-1 text-xs text-muted-foreground">{t("daysHint")}</p>
      <div className="mt-2 grid grid-cols-4 overflow-hidden rounded-lg border bg-border sm:grid-cols-7 xl:grid-cols-4">
        {Array.from({ length: 7 }, (_, index) => index + 1).map((day) => <label key={day} className="flex min-h-11 cursor-pointer items-center justify-center gap-2 bg-card px-2 text-xs hover:bg-muted/50">
          <Checkbox name="preferredWeekdays" value={String(day)} defaultChecked={(state.values?.preferredWeekdays?.split(",") ?? []).includes(String(day))} />{t(`weekdays.${day}` as never)}
        </label>)}
      </div>
    </fieldset>
    <div className="grid grid-cols-2 gap-3">
      <TextField label={t("from")} name="windowStart" type="time" required defaultValue={state.values?.windowStart ?? "08:00"} error={state.fieldErrors?.windowStart} />
      <TextField label={t("to")} name="windowEnd" type="time" required defaultValue={state.values?.windowEnd ?? "18:00"} error={state.fieldErrors?.windowEnd} />
    </div>
    <div className="grid grid-cols-2 gap-3">
      <TextField label={t("duration")} name="durationMin" type="number" min={5} max={480} step={5} required defaultValue={state.values?.durationMin ?? "30"} error={state.fieldErrors?.durationMin} />
      <SelectField label={t("priorityLabel")} name="priority" options={(["low", "standard", "high"] as const).map((value) => ({ value, label: t(`priority.${value}`) }))} defaultValue={state.values?.priority ?? "standard"} />
    </div>
    <TextField label={t("expiresOn")} name="expiresOn" type="date" optionalLabel defaultValue={state.values?.expiresOn} error={state.fieldErrors?.expiresOn} />
    <TextAreaField label={t("note")} name="note" optionalLabel rows={2} maxLength={500} defaultValue={state.values?.note} error={state.fieldErrors?.note} />
    <SubmitButton>{t("add")}</SubmitButton>
  </form>;
}

function SlotRow({ slot, origin, clinicName }: { slot: Slot; origin: string; clinicName: string }) {
  const t = useTranslations("waitlist");
  return <li className="py-4">
    <div className="grid gap-3 lg:grid-cols-[15rem_1fr]">
      <div>
        <p className="font-medium tabular-nums"><bdi>{slot.when}</bdi></p>
        <p className="mt-1 text-sm"><bdi>{slot.providerName}</bdi></p>
        <p className="text-xs text-muted-foreground"><bdi>{slot.branchName}</bdi> · {t("minutes", { count: slot.durationMin })}{slot.typeName ? <> · <bdi>{slot.typeName}</bdi></> : null}</p>
        <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3Icon className="size-3.5" aria-hidden />{t(`slotReason.${slot.reason}` as never)}</p>
      </div>
      <div>
        <p className="mb-2 text-xs font-medium text-muted-foreground">{t("matchingPatients", { count: slot.matches.length })}</p>
        {slot.matches.length ? <ul className="divide-y rounded-lg border">
          {slot.matches.map((match) => <li key={match.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium"><bdi>{match.patientName}</bdi> <span className="font-normal text-muted-foreground">· {match.patientNumber}</span></p>
              <p className="text-xs text-muted-foreground">{t(`priority.${match.priority}`)} · {t("minutes", { count: match.durationMin })}{match.phone ? <> · <bdi dir="ltr">{match.phone}</bdi></> : null}</p>
            </div>
            {match.offer ? <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-1.5 rounded-full bg-primary" aria-hidden />{t("offerActive")}</span>
              : <OfferForm entry={match} slotId={slot.id} origin={origin} clinicName={clinicName} />}
          </li>)}
        </ul> : <p className="rounded-lg border border-dashed px-3 py-5 text-center text-sm text-muted-foreground">{t("noMatch")}</p>}
      </div>
    </div>
  </li>;
}

function OfferForm({ entry, slotId, origin, clinicName }: { entry: Match; slotId: string; origin: string; clinicName: string }) {
  const t = useTranslations("waitlist");
  const [state, action] = useActionState(createWaitlistOfferAction, initialActionState);
  const [copied, setCopied] = useState(false);
  const data = state.data as { token: string; channel: "whatsapp" | "sms" } | undefined;
  const url = data ? `${origin}/waitlist/${data.token}` : null;
  const message = url ? t("offerMessage", { clinic: clinicName, url }) : "";
  const phone = entry.phone?.replace(/[^0-9+]/g, "") ?? "";
  const shareHref = data?.channel === "whatsapp"
    ? `https://wa.me/${phone.replace(/^\+/, "")}?text=${encodeURIComponent(message)}`
    : `sms:${phone}?body=${encodeURIComponent(message)}`;
  if (url && data) return <div className="flex flex-wrap items-center justify-end gap-2">
    <Button type="button" size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(url).then(() => { setCopied(true); toast.success(t("copied")); })}>{copied ? <CheckIcon /> : <CopyIcon />}{t("copyLink")}</Button>
    {phone ? <ButtonLink href={shareHref} size="sm"><MessageCircleIcon className="size-4" aria-hidden />{t(`send.${data.channel}`)}</ButtonLink> : null}
  </div>;
  return <form action={action} className="flex flex-wrap items-end justify-end gap-2">
    <input type="hidden" name="entryId" value={entry.id} />
    <input type="hidden" name="slotId" value={slotId} />
    <FormError error={state.error} />
    <SelectField label={t("channel")} hideLabel name="channel" options={[{ value: "whatsapp", label: "WhatsApp" }, { value: "sms", label: "SMS" }]} defaultValue="whatsapp" fieldClassName="w-28" />
    <SelectField label={t("validFor")} hideLabel name="expiresInHours" options={[1, 2, 4, 8, 24].map((hours) => ({ value: String(hours), label: t("hours", { count: hours }) }))} defaultValue="4" fieldClassName="w-24" />
    <SubmitButton size="sm" disabled={!entry.phone}><MessageCircleIcon aria-hidden />{t("createOffer")}</SubmitButton>
  </form>;
}

function EntryRow({ entry }: { entry: Entry }) {
  const t = useTranslations("waitlist");
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, start] = useTransition();
  const criteria = [entry.providerName || t("anyProvider"), entry.branchName || t("anySite"), entry.typeName || t("anyType")];
  return <li className="flex flex-wrap items-start justify-between gap-4 py-4">
    <div className="min-w-0">
      <p className="font-medium"><bdi>{entry.patientName}</bdi> <span className="font-normal text-muted-foreground">· {entry.patientNumber}</span></p>
      <p className="mt-1 text-sm">{criteria.map((item, index) => <span key={`${item}-${index}`}>{index ? " · " : ""}<bdi>{item}</bdi></span>)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{t(`priority.${entry.priority}`)} · {t("minutes", { count: entry.durationMin })} · <bdi dir="ltr">{entry.windowStart.slice(0, 5)}–{entry.windowEnd.slice(0, 5)}</bdi>{entry.expiresOn ? ` · ${t("until", { date: entry.expiresOn })}` : ""}</p>
      {entry.note ? <p className="mt-2 text-sm text-muted-foreground" dir="auto">{entry.note}</p> : null}
    </div>
    <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => start(async () => {
      const result = await withdrawWaitlistEntryAction(entry.id);
      if (result.error) toast.error(errorText(result.error)); else { toast.success(t("withdrawn")); router.refresh(); }
    })}><UserRoundXIcon aria-hidden />{t("withdraw")}</Button>
  </li>;
}
