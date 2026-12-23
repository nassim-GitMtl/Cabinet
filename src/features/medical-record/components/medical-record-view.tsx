"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { PillIcon, PlusIcon, ShieldAlertIcon, TriangleAlertIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";
import {
  addMedicationFromPrescriptionAction,
  changeAllergyStatusAction,
  changeMedicationStatusAction,
  reactivateAllergyAction,
  removeHistoryAction,
  resumeMedicationAction,
  saveAllergyAction,
  saveHistoryAction,
  saveMedicationAction,
  saveProfileAction,
} from "../actions";
import {
  ALCOHOL_STATUSES,
  ALLERGY_CATEGORIES,
  ALLERGY_CERTAINTIES,
  ALLERGY_SEVERITIES,
  ALLERGY_TYPES,
  allergyAlertLevel,
  BLOOD_GROUPS,
  FAMILY_RELATIVES,
  HISTORY_CATEGORIES,
  packYears,
  RECORD_SOURCES,
  RH_FACTORS,
  TOBACCO_STATUSES,
  type AllergyCategory,
  type AllergyCertainty,
  type AllergySeverity,
  type AllergyStatus,
  type AllergyType,
  type FamilyRelative,
  type HistoryCategory,
  type MedicationOrigin,
  type MedicationStatus,
  type ProfileSection,
  type ProfileValues,
  type RecordSource,
} from "../model";

export type AllergyRow = {
  allergyId: string; status: AllergyStatus; allergyType: AllergyType; category: AllergyCategory; substance: string;
  reaction: string | null; severity: AllergySeverity; certainty: AllergyCertainty; source: RecordSource;
  onsetDate: string | null; note: string | null; statusReason: string | null; recordedLabel: string; author: string;
};
export type HistoryRow = {
  historyId: string; category: HistoryCategory; label: string; relative: FamilyRelative | null; occurredYear: number | null;
  occurredOn: string | null; details: string | null; source: RecordSource; recordedLabel: string; author: string;
};
export type MedicationRow = {
  medicationId: string; status: MedicationStatus; name: string; dosage: string | null; indication: string | null;
  origin: MedicationOrigin; prescriber: string | null; fromPrescription: boolean; startDate: string | null; stopDate: string | null;
  statusReason: string | null; note: string | null; recordedLabel: string; author: string;
};
export type SuggestionRow = { id: string; label: string; text: string; issuedOn: string; number: string };

type Dialogs =
  | { kind: "allergy"; row: AllergyRow | null }
  | { kind: "allergyStatus"; row: AllergyRow; status: "inactive" | "entered_in_error" }
  | { kind: "history"; category: HistoryCategory; row: HistoryRow | null }
  | { kind: "historyRemove"; row: HistoryRow }
  | { kind: "medication"; row: MedicationRow | null }
  | { kind: "medicationStatus"; row: MedicationRow; status: "stopped" | "entered_in_error" }
  | { kind: "profile"; section: ProfileSection };

function useClose(state: ActionState, onClose: () => void) {
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
}

function Actions({ onClose, submit }: { onClose: () => void; submit: string }) {
  const t = useTranslations("medicalRecord");
  return <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button><SubmitButton>{submit}</SubmitButton></div>;
}

const severityTone: Record<AllergySeverity, string> = {
  unknown: "text-muted-foreground", mild: "text-muted-foreground", moderate: "text-warning-foreground",
  severe: "text-destructive", life_threatening: "text-destructive",
};

function AllergyForm({ patientId, row, today, onClose, onMarkError }: { patientId: string; row: AllergyRow | null; today: string; onClose: () => void; onMarkError: () => void }) {
  const t = useTranslations("medicalRecord");
  const [state, action] = useActionState(saveAllergyAction.bind(null, patientId, row?.allergyId ?? null), initialActionState);
  useClose(state, onClose);
  const v = state.values;
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextField label={t("allergies.substance")} name="substance" required defaultValue={v?.substance ?? row?.substance} hint={t("allergies.substanceHint")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t("allergies.type")} name="allergyType" defaultValue={v?.allergyType ?? row?.allergyType ?? "allergy"} options={ALLERGY_TYPES.map((x) => ({ value: x, label: t(`allergies.types.${x}`) }))} />
        <SelectField label={t("allergies.category")} name="category" defaultValue={v?.category ?? row?.category ?? "medication"} options={ALLERGY_CATEGORIES.map((x) => ({ value: x, label: t(`allergies.categories.${x}`) }))} />
      </div>
      <TextField label={t("allergies.reaction")} name="reaction" optionalLabel defaultValue={v?.reaction ?? row?.reaction ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t("allergies.severity")} name="severity" defaultValue={v?.severity ?? row?.severity ?? "unknown"} options={ALLERGY_SEVERITIES.map((x) => ({ value: x, label: t(`allergies.severities.${x}`) }))} />
        <SelectField label={t("allergies.certainty")} name="certainty" defaultValue={v?.certainty ?? row?.certainty ?? "suspected"} options={ALLERGY_CERTAINTIES.map((x) => ({ value: x, label: t(`allergies.certainties.${x}`) }))} />
        <SelectField label={t("source")} name="source" defaultValue={v?.source ?? row?.source ?? "patient"} options={RECORD_SOURCES.map((x) => ({ value: x, label: t(`sources.${x}`) }))} />
        <TextField label={t("allergies.onsetDate")} name="onsetDate" type="date" max={today} optionalLabel defaultValue={v?.onsetDate ?? row?.onsetDate ?? ""} error={state.fieldErrors?.onsetDate} />
      </div>
      <TextAreaField label={t("note")} name="note" optionalLabel rows={2} defaultValue={v?.note ?? row?.note ?? ""} />
      {row ? <ErrorLink onMarkError={onMarkError} /> : null}
      <Actions onClose={onClose} submit={row ? t("saveCorrection") : t("allergies.record")} />
    </form>
  );
}

/** Under a correction: the record stays in the history; a record that was never true is marked as an error instead. */
function ErrorLink({ onMarkError }: { onMarkError: () => void }) {
  const t = useTranslations("medicalRecord");
  return (
    <p className="text-xs text-muted-foreground">
      {t("correctionKept")}{" "}
      <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={onMarkError}>{t("markErrorInstead")}</button>
    </p>
  );
}

function ReasonForm({ action: bound, label, submit, onClose, extra }: { action: (state: ActionState, formData: FormData) => Promise<ActionState>; label: string; submit: string; onClose: () => void; extra?: ReactNode }) {
  const [state, action] = useActionState(bound, initialActionState);
  useClose(state, onClose);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      {extra}
      <TextAreaField label={label} name="reason" required rows={2} defaultValue={state.values?.reason} />
      <Actions onClose={onClose} submit={submit} />
    </form>
  );
}

function HistoryForm({ patientId, category, row, today, onClose }: { patientId: string; category: HistoryCategory; row: HistoryRow | null; today: string; onClose: () => void }) {
  const t = useTranslations("medicalRecord");
  const [state, action] = useActionState(saveHistoryAction.bind(null, patientId, row?.historyId ?? null), initialActionState);
  useClose(state, onClose);
  const v = state.values;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="category" value={category} />
      <FormError error={state.error} />
      {category === "family" ? <SelectField label={t("history.relative")} name="relative" required defaultValue={v?.relative ?? row?.relative ?? "mother"} options={FAMILY_RELATIVES.map((x) => ({ value: x, label: t(`history.relatives.${x}`) }))} /> : null}
      <TextField label={t(`history.labelFor.${category}`)} name="label" required defaultValue={v?.label ?? row?.label} />
      {category !== "family" ? <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("history.year")} name="occurredYear" inputMode="numeric" optionalLabel defaultValue={v?.occurredYear ?? (row?.occurredYear ? String(row.occurredYear) : "")} error={state.fieldErrors?.occurredYear} />
        <TextField label={t("history.exactDate")} name="occurredOn" type="date" max={today} optionalLabel defaultValue={v?.occurredOn ?? row?.occurredOn ?? ""} error={state.fieldErrors?.occurredOn} />
      </div> : null}
      <TextAreaField label={t(`history.detailsFor.${category}`)} name="details" optionalLabel rows={2} defaultValue={v?.details ?? row?.details ?? ""} />
      <SelectField label={t("source")} name="source" defaultValue={v?.source ?? row?.source ?? "patient"} options={RECORD_SOURCES.map((x) => ({ value: x, label: t(`sources.${x}`) }))} />
      {row ? <p className="text-xs text-muted-foreground">{t("correctionKept")}</p> : null}
      <Actions onClose={onClose} submit={row ? t("saveCorrection") : t("history.record")} />
    </form>
  );
}

function MedicationForm({ patientId, row, today, onClose, onMarkError }: { patientId: string; row: MedicationRow | null; today: string; onClose: () => void; onMarkError: () => void }) {
  const t = useTranslations("medicalRecord");
  const [state, action] = useActionState(saveMedicationAction.bind(null, patientId, row?.medicationId ?? null), initialActionState);
  useClose(state, onClose);
  const v = state.values;
  const [origin, setOrigin] = useState<MedicationOrigin>((v?.origin as MedicationOrigin) ?? row?.origin ?? "other_doctor");
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextField label={t("medications.name")} name="name" required defaultValue={v?.name ?? row?.name} hint={t("medications.nameHint")} />
      <TextField label={t("medications.dosage")} name="dosage" optionalLabel defaultValue={v?.dosage ?? row?.dosage ?? ""} />
      <TextField label={t("medications.indication")} name="indication" optionalLabel defaultValue={v?.indication ?? row?.indication ?? ""} />
      {row ? null : <SelectField label={t("medications.origin")} name="origin" value={origin} onChange={(event) => setOrigin(event.target.value as MedicationOrigin)} options={(["other_doctor", "self_medication"] as const).map((x) => ({ value: x, label: t(`medications.origins.${x}`) }))} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {origin !== "self_medication" && !row?.fromPrescription ? <TextField label={t("medications.prescriber")} name="prescriber" optionalLabel defaultValue={v?.prescriber ?? row?.prescriber ?? ""} /> : null}
        <TextField label={t("medications.startDate")} name="startDate" type="date" max={today} optionalLabel defaultValue={v?.startDate ?? row?.startDate ?? ""} error={state.fieldErrors?.startDate} />
      </div>
      <TextAreaField label={t("note")} name="note" optionalLabel rows={2} defaultValue={v?.note ?? row?.note ?? ""} />
      {row ? <ErrorLink onMarkError={onMarkError} /> : null}
      <Actions onClose={onClose} submit={row ? t("saveCorrection") : t("medications.record")} />
    </form>
  );
}

const asText = (value: number | null) => (value === null ? "" : String(value));

function ProfileForm({ patientId, section, profile, onClose }: { patientId: string; section: ProfileSection; profile: ProfileValues; onClose: () => void }) {
  const t = useTranslations("medicalRecord");
  const [state, action] = useActionState(saveProfileAction.bind(null, patientId, section), initialActionState);
  useClose(state, onClose);
  const v = state.values;
  const [tobacco, setTobacco] = useState<string>(v?.tobaccoStatus ?? profile.tobaccoStatus ?? "");
  const [perDay, setPerDay] = useState("");
  const [years, setYears] = useState("");
  const [packs, setPacks] = useState(v?.tobaccoPackYears ?? asText(profile.tobaccoPackYears));
  const computed = packYears(perDay ? Number(perDay) : null, years ? Number(years) : null);
  const unset = { value: "", label: t("profile.notRecorded") };
  const status = (name: string, list: readonly string[], prefix: string, current: string | null) =>
    <SelectField label={t(`profile.${name}`)} name={name} defaultValue={v?.[name] ?? current ?? ""} options={[unset, ...list.map((x) => ({ value: x, label: t(`${prefix}.${x}`) }))]} />;
  const yesNo = [unset, { value: "yes", label: t("profile.yes") }, { value: "no", label: t("profile.no") }];
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      {section === "blood" ? <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t("profile.bloodGroup")} name="bloodGroup" defaultValue={v?.bloodGroup ?? profile.bloodGroup ?? ""} options={[unset, ...BLOOD_GROUPS.map((x) => ({ value: x, label: x }))]} />
        <SelectField label={t("profile.rhFactor")} name="rhFactor" defaultValue={v?.rhFactor ?? profile.rhFactor ?? ""} options={[unset, ...RH_FACTORS.map((x) => ({ value: x, label: t(`profile.rh.${x}`) }))]} />
        <p className="text-xs text-muted-foreground sm:col-span-2">{t("profile.bloodHint")}</p>
      </div> : null}
      {section === "lifestyle" ? <>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label={t("profile.tobaccoStatus")} name="tobaccoStatus" value={tobacco} onChange={(event) => setTobacco(event.target.value)} options={[unset, ...TOBACCO_STATUSES.map((x) => ({ value: x, label: t(`profile.tobacco.${x}`) }))]} />
          {status("smokelessStatus", TOBACCO_STATUSES, "profile.tobacco", profile.smokelessStatus)}
        </div>
        {tobacco === "former" || tobacco === "current" ? <fieldset className="space-y-3 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">{t("profile.packYearsTitle")}</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label={t("profile.cigarettesPerDay")} name="cigarettesPerDay" inputMode="numeric" optionalLabel value={perDay} onChange={(event) => setPerDay(event.target.value)} />
            <TextField label={t("profile.yearsSmoked")} name="yearsSmoked" inputMode="numeric" optionalLabel value={years} onChange={(event) => setYears(event.target.value)} />
            <TextField label={t("profile.packYears")} name="tobaccoPackYears" inputMode="decimal" optionalLabel value={packs} onChange={(event) => setPacks(event.target.value)} error={state.fieldErrors?.tobaccoPackYears} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{t("profile.packYearsFormula")}</span>
            {computed !== null ? <Button type="button" size="sm" variant="outline" onClick={() => setPacks(String(computed))}>{t("profile.usePackYears", { value: computed })}</Button> : null}
          </div>
          {tobacco === "former" ? <TextField label={t("profile.quitYear")} name="tobaccoQuitYear" inputMode="numeric" optionalLabel defaultValue={v?.tobaccoQuitYear ?? asText(profile.tobaccoQuitYear)} error={state.fieldErrors?.tobaccoQuitYear} /> : null}
        </fieldset> : null}
        {status("alcoholStatus", ALCOHOL_STATUSES, "profile.alcohol", profile.alcoholStatus)}
        <TextField label={t("profile.physicalActivity")} name="physicalActivity" optionalLabel defaultValue={v?.physicalActivity ?? profile.physicalActivity ?? ""} />
        <TextField label={t("profile.diet")} name="diet" optionalLabel defaultValue={v?.diet ?? profile.diet ?? ""} />
        <TextField label={t("profile.sleep")} name="sleep" optionalLabel defaultValue={v?.sleep ?? profile.sleep ?? ""} />
      </> : null}
      {section === "occupation" ? <>
        <TextField label={t("profile.occupation")} name="occupation" optionalLabel defaultValue={v?.occupation ?? profile.occupation ?? ""} />
        <TextAreaField label={t("profile.exposures")} name="exposures" optionalLabel rows={3} hint={t("profile.exposuresHint")} defaultValue={v?.exposures ?? profile.exposures ?? ""} />
      </> : null}
      {section === "social" ? <>
        <SelectField label={t("profile.livesAlone")} name="livesAlone" defaultValue={v?.livesAlone ?? (profile.livesAlone === null ? "" : profile.livesAlone ? "yes" : "no")} options={yesNo} />
        <TextField label={t("profile.caregiver")} name="caregiver" optionalLabel defaultValue={v?.caregiver ?? profile.caregiver ?? ""} />
        <TextAreaField label={t("profile.socialNote")} name="socialNote" optionalLabel rows={2} defaultValue={v?.socialNote ?? profile.socialNote ?? ""} />
      </> : null}
      {section === "obstetric" ? <>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {(["gravidity", "parity", "caesareans", "pregnancyLosses", "livingChildren"] as const).map((field) => (
            <TextField key={field} label={t(`profile.${field}`)} name={field} inputMode="numeric" optionalLabel defaultValue={v?.[field] ?? asText(profile[field])} error={state.fieldErrors?.[field]} />
          ))}
        </div>
        <TextAreaField label={t("profile.obstetricNote")} name="obstetricNote" optionalLabel rows={2} defaultValue={v?.obstetricNote ?? profile.obstetricNote ?? ""} />
      </> : null}
      <Actions onClose={onClose} submit={t("save")} />
    </form>
  );
}

function Block({ title, icon, action, children, className }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("@container min-w-0 rounded-xl border bg-card p-4 sm:p-5", className)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">{icon}{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A row of a list: text, then its actions beside it when the card is wide enough, under it otherwise. */
const rowClass = "flex flex-col gap-1 @md:flex-row @md:items-start @md:justify-between @md:gap-3";
const actionsClass = "-ms-2.5 flex shrink-0 gap-1 @md:ms-0";

const meta = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

export function MedicalRecordView({ patientId, canWrite, today, sex, allergies, history, profile, profileUpdated, medications, suggestions }: {
  patientId: string;
  canWrite: boolean;
  today: string;
  sex: string | null;
  allergies: AllergyRow[];
  history: HistoryRow[];
  profile: ProfileValues;
  profileUpdated: string | null;
  medications: MedicationRow[];
  suggestions: SuggestionRow[];
}) {
  const t = useTranslations("medicalRecord");
  const [dialog, setDialog] = useState<Dialogs | null>(null);
  const close = () => setDialog(null);
  // Most dangerous first.
  const active = allergies.filter((a) => a.status === "active").sort((a, b) => ALLERGY_SEVERITIES.indexOf(b.severity) - ALLERGY_SEVERITIES.indexOf(a.severity));
  const inactive = allergies.filter((a) => a.status === "inactive");
  const current = medications.filter((m) => m.status === "active");
  const stopped = medications.filter((m) => m.status === "stopped");
  const when = (row: HistoryRow) => (row.occurredOn ? formatDateOnly(row.occurredOn) : row.occurredYear ? String(row.occurredYear) : null);
  const showObstetric = sex !== "male";
  const dash = <span className="text-muted-foreground">—</span>;
  const status = (prefix: string, value: string | null) => (value ? t(`${prefix}.${value}`) : null);

  const titles: Record<Dialogs["kind"], string> = {
    allergy: dialog?.kind === "allergy" && dialog.row ? t("allergies.correctTitle") : t("allergies.addTitle"),
    allergyStatus: dialog?.kind === "allergyStatus" && dialog.status === "entered_in_error" ? t("allergies.errorTitle") : t("allergies.inactivateTitle"),
    history: dialog?.kind === "history" ? t(dialog.row ? "history.correctTitle" : "history.addTitle", { category: t(`history.categories.${dialog.category}`) }) : "",
    historyRemove: t("history.removeTitle"),
    medication: dialog?.kind === "medication" && dialog.row ? t("medications.correctTitle") : t("medications.addTitle"),
    medicationStatus: dialog?.kind === "medicationStatus" && dialog.status === "entered_in_error" ? t("medications.errorTitle") : t("medications.stopTitle"),
    profile: dialog?.kind === "profile" ? t(`profile.sections.${dialog.section}`) : "",
  };

  const profileRows: { section: ProfileSection; items: { label: string; value: ReactNode }[] }[] = [
    { section: "blood", items: [{ label: t("profile.bloodGroup"), value: profile.bloodGroup ? <bdi dir="ltr">{profile.bloodGroup}{profile.rhFactor ? (profile.rhFactor === "positive" ? "+" : "−") : ""}</bdi> : null }] },
    { section: "lifestyle", items: [
      { label: t("profile.tobaccoStatus"), value: profile.tobaccoStatus ? meta(t(`profile.tobacco.${profile.tobaccoStatus}`), profile.tobaccoPackYears !== null && t("profile.packYearsValue", { value: profile.tobaccoPackYears }), profile.tobaccoQuitYear !== null && t("profile.quitIn", { year: profile.tobaccoQuitYear })) : null },
      { label: t("profile.smokelessStatus"), value: status("profile.tobacco", profile.smokelessStatus) },
      { label: t("profile.alcoholStatus"), value: status("profile.alcohol", profile.alcoholStatus) },
      { label: t("profile.physicalActivity"), value: profile.physicalActivity },
      { label: t("profile.diet"), value: profile.diet },
      { label: t("profile.sleep"), value: profile.sleep },
    ] },
    { section: "occupation", items: [{ label: t("profile.occupation"), value: profile.occupation }, { label: t("profile.exposures"), value: profile.exposures }] },
    { section: "social", items: [
      { label: t("profile.livesAlone"), value: profile.livesAlone === null ? null : t(profile.livesAlone ? "profile.yes" : "profile.no") },
      { label: t("profile.caregiver"), value: profile.caregiver },
      { label: t("profile.socialNote"), value: profile.socialNote },
    ] },
    ...(showObstetric ? [{ section: "obstetric" as const, items: [
      { label: t("profile.obstetricSummary"), value: profile.gravidity !== null || profile.parity !== null ? <bdi dir="ltr">{`G${profile.gravidity ?? "?"} P${profile.parity ?? "?"}`}</bdi> : null },
      { label: t("profile.caesareans"), value: profile.caesareans === null ? null : String(profile.caesareans) },
      { label: t("profile.pregnancyLosses"), value: profile.pregnancyLosses === null ? null : String(profile.pregnancyLosses) },
      { label: t("profile.livingChildren"), value: profile.livingChildren === null ? null : String(profile.livingChildren) },
      { label: t("profile.obstetricNote"), value: profile.obstetricNote },
    ] }] : []),
  ];

  return (
    <section aria-labelledby="medical-record-title" className="@container space-y-4">
      <div>
        <h2 id="medical-record-title" className="font-semibold">{t("title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-2">
        <Block
          title={t("allergies.title")}
          icon={<ShieldAlertIcon className="size-4 text-muted-foreground" aria-hidden />}
          action={canWrite ? <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "allergy", row: null })}><PlusIcon aria-hidden />{t("allergies.add")}</Button> : null}
        >
          {active.length ? <ul className="divide-y">
            {active.map((row) => {
              const level = allergyAlertLevel(row.severity);
              return <li key={row.allergyId} className="py-2.5 first:pt-0 last:pb-0">
                <div className={rowClass}>
                  <div className="min-w-0 flex-1">
                    <p className={cn("flex items-center gap-1.5 font-medium", level === "critical" && "text-destructive")}>
                      {level === "critical" ? <TriangleAlertIcon className="size-4 shrink-0" aria-hidden /> : null}
                      <bdi>{row.substance}</bdi>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {meta(t(`allergies.types.${row.allergyType}`), t(`allergies.categories.${row.category}`))}
                      {" · "}<span className={severityTone[row.severity]}>{t(`allergies.severities.${row.severity}`)}</span>
                      {" · "}{t(`allergies.certainties.${row.certainty}`)}
                    </p>
                    {row.reaction ? <p className="mt-1 text-sm"><bdi>{row.reaction}</bdi></p> : null}
                    <p className="mt-1 text-xs text-muted-foreground">{meta(t(`sources.${row.source}`), row.onsetDate && t("since", { date: formatDateOnly(row.onsetDate) }), row.recordedLabel)} · <bdi>{row.author}</bdi></p>
                  </div>
                  {canWrite ? <div className={actionsClass}>
                    <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "allergy", row })}>{t("correct")}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "allergyStatus", row, status: "inactive" })}>{t("allergies.inactivate")}</Button>
                  </div> : null}
                </div>
              </li>;
            })}
          </ul> : profile.noKnownAllergies ? (
            <p className="text-sm">{t("allergies.noneKnown")}{profileUpdated ? <span className="text-muted-foreground"> · {profileUpdated}</span> : null}</p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{t("allergies.notAsked")}</p>
              {canWrite ? <NoKnownAllergies patientId={patientId} /> : null}
            </div>
          )}
          {inactive.length ? <details className="mt-3 border-t pt-3">
            <summary className="cursor-pointer text-sm text-muted-foreground">{t("allergies.inactiveCount", { count: inactive.length })}</summary>
            <ul className="mt-2 space-y-2">{inactive.map((row) => <li key={row.allergyId} className="flex items-start justify-between gap-2 text-sm">
              <span className="min-w-0"><bdi>{row.substance}</bdi>{row.statusReason ? <span className="block text-xs text-muted-foreground"><bdi>{row.statusReason}</bdi></span> : null}</span>
              {canWrite ? <form action={reactivateAllergyAction.bind(null, patientId, row.allergyId)}><Button size="sm" variant="ghost">{t("allergies.reactivate")}</Button></form> : null}
            </li>)}</ul>
          </details> : null}
        </Block>

        <Block
          title={t("medications.title")}
          icon={<PillIcon className="size-4 text-muted-foreground" aria-hidden />}
          action={canWrite ? <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "medication", row: null })}><PlusIcon aria-hidden />{t("medications.add")}</Button> : null}
        >
          {current.length ? <ul className="divide-y">
            {current.map((row) => <li key={row.medicationId} className="py-2.5 first:pt-0 last:pb-0">
              <div className={rowClass}>
                <div className="min-w-0 flex-1">
                  <p className="font-medium"><bdi>{row.name}</bdi></p>
                  {row.dosage ? <p className="text-sm"><bdi>{row.dosage}</bdi></p> : null}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {meta(t(`medications.origins.${row.origin}`), row.indication, row.startDate && t("since", { date: formatDateOnly(row.startDate) }))}
                    {row.prescriber ? <> · <bdi>{row.prescriber}</bdi></> : null}
                  </p>
                </div>
                {canWrite ? <div className={actionsClass}>
                  <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "medication", row })}>{t("correct")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "medicationStatus", row, status: "stopped" })}>{t("medications.stop")}</Button>
                </div> : null}
              </div>
            </li>)}
          </ul> : <p className="text-sm text-muted-foreground">{t("medications.empty")}</p>}
          {canWrite && suggestions.length ? <div className="mt-3 border-t pt-3">
            <p className="text-sm font-medium">{t("medications.fromPrescriptions")}</p>
            <p className="text-xs text-muted-foreground">{t("medications.fromPrescriptionsHint")}</p>
            <ul className="mt-2 divide-y">{suggestions.map((s) => <li key={s.id} className="flex items-start justify-between gap-2 py-2">
              <span className="min-w-0 text-sm"><bdi className="font-medium">{s.label}</bdi><span className="block text-xs text-muted-foreground">{meta(formatDateOnly(s.issuedOn))} · <bdi dir="ltr">{s.number}</bdi></span></span>
              <form action={addMedicationFromPrescriptionAction.bind(null, patientId, s.id)}><SubmitButton size="sm" variant="outline">{t("medications.addToList")}</SubmitButton></form>
            </li>)}</ul>
          </div> : null}
          {stopped.length ? <details className="mt-3 border-t pt-3">
            <summary className="cursor-pointer text-sm text-muted-foreground">{t("medications.stoppedCount", { count: stopped.length })}</summary>
            <ul className="mt-2 space-y-2">{stopped.map((row) => <li key={row.medicationId} className="flex items-start justify-between gap-2 text-sm">
              <span className="min-w-0"><bdi>{row.name}</bdi><span className="block text-xs text-muted-foreground">{meta(row.stopDate && t("stoppedOn", { date: formatDateOnly(row.stopDate) }))}{row.statusReason ? <> · <bdi>{row.statusReason}</bdi></> : null}</span></span>
              {canWrite ? <form action={resumeMedicationAction.bind(null, patientId, row.medicationId)}><Button size="sm" variant="ghost">{t("medications.resume")}</Button></form> : null}
            </li>)}</ul>
          </details> : null}
        </Block>
      </div>

      <Block title={t("history.title")}>
        <div className="grid gap-x-6 gap-y-5 @2xl:grid-cols-2">
          {HISTORY_CATEGORIES.map((category) => {
            const rows = history.filter((row) => row.category === category);
            return <div key={category} className="min-w-0">
              <div className="mb-1.5 flex items-center justify-between gap-2 border-b pb-1.5">
                <h4 className="text-sm font-medium">{t(`history.categories.${category}`)}</h4>
                {canWrite ? <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "history", category, row: null })}><PlusIcon aria-hidden />{t("add")}</Button> : null}
              </div>
              {rows.length ? <ul className="space-y-2">{rows.map((row) => <li key={row.historyId} className={rowClass}>
                <div className="min-w-0 flex-1 text-sm">
                  <p>{row.relative ? <span className="text-muted-foreground">{t(`history.relatives.${row.relative}`)} · </span> : null}<bdi className="font-medium">{row.label}</bdi>{when(row) ? <span className="text-muted-foreground tabular-nums"> · {when(row)}</span> : null}</p>
                  {row.details ? <p className="text-xs text-muted-foreground"><bdi>{row.details}</bdi></p> : null}
                </div>
                {canWrite ? <div className={actionsClass}>
                  <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "history", category, row })}>{t("correct")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "historyRemove", row })}>{t("remove")}</Button>
                </div> : null}
              </li>)}</ul> : <p className="text-sm text-muted-foreground">{t("history.empty")}</p>}
            </div>;
          })}
        </div>
      </Block>

      <Block title={t("profile.title")} action={profileUpdated ? <span className="text-xs text-muted-foreground">{t("profile.updated", { when: profileUpdated })}</span> : null}>
        <div className="grid gap-x-6 gap-y-5 @2xl:grid-cols-2">
          {profileRows.map(({ section, items }) => <div key={section} className="min-w-0">
            <div className="mb-1.5 flex items-center justify-between gap-2 border-b pb-1.5">
              <h4 className="text-sm font-medium">{t(`profile.sections.${section}`)}</h4>
              {canWrite ? <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "profile", section })}>{t("edit")}</Button> : null}
            </div>
            <dl className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
              {items.map((item) => <div key={item.label} className="contents"><dt className="text-muted-foreground">{item.label}</dt><dd className="min-w-0 break-words">{item.value ? <bdi>{item.value}</bdi> : dash}</dd></div>)}
            </dl>
          </div>)}
        </div>
      </Block>

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{dialog ? titles[dialog.kind] : ""}</DialogTitle>
            <DialogDescription>{dialog?.kind === "profile" ? t("profile.dialogDescription") : t("dialogDescription")}</DialogDescription>
          </DialogHeader>
          {dialog?.kind === "allergy" ? <AllergyForm patientId={patientId} row={dialog.row} today={today} onClose={close} onMarkError={() => dialog.row && setDialog({ kind: "allergyStatus", row: dialog.row, status: "entered_in_error" })} /> : null}
          {dialog?.kind === "allergyStatus" ? <ReasonForm
            action={changeAllergyStatusAction.bind(null, patientId, dialog.row.allergyId, dialog.status)}
            label={t("reason")} submit={dialog.status === "inactive" ? t("allergies.inactivate") : t("markError")} onClose={close}
            extra={<p className="text-sm"><bdi className="font-medium">{dialog.row.substance}</bdi> — {t(dialog.status === "inactive" ? "allergies.inactivateHint" : "errorHint")}</p>}
          /> : null}
          {dialog?.kind === "history" ? <HistoryForm patientId={patientId} category={dialog.category} row={dialog.row} today={today} onClose={close} /> : null}
          {dialog?.kind === "historyRemove" ? <ReasonForm
            action={removeHistoryAction.bind(null, patientId, dialog.row.historyId)} label={t("reason")} submit={t("remove")} onClose={close}
            extra={<p className="text-sm"><bdi className="font-medium">{dialog.row.label}</bdi> — {t("history.removeHint")}</p>}
          /> : null}
          {dialog?.kind === "medication" ? <MedicationForm patientId={patientId} row={dialog.row} today={today} onClose={close} onMarkError={() => dialog.row && setDialog({ kind: "medicationStatus", row: dialog.row, status: "entered_in_error" })} /> : null}
          {dialog?.kind === "medicationStatus" ? <MedicationStatusForm patientId={patientId} row={dialog.row} status={dialog.status} today={today} onClose={close} /> : null}
          {dialog?.kind === "profile" ? <ProfileForm patientId={patientId} section={dialog.section} profile={profile} onClose={close} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function NoKnownAllergies({ patientId }: { patientId: string }) {
  const t = useTranslations("medicalRecord");
  const [state, action] = useActionState(saveProfileAction.bind(null, patientId, "allergyStatement"), initialActionState);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="noKnownAllergies" value="yes" />
      <FormError error={state.error} />
      <SubmitButton size="sm" variant="outline">{t("allergies.markNoneKnown")}</SubmitButton>
    </form>
  );
}

function MedicationStatusForm({ patientId, row, status, today, onClose }: { patientId: string; row: MedicationRow; status: "stopped" | "entered_in_error"; today: string; onClose: () => void }) {
  const t = useTranslations("medicalRecord");
  const [state, action] = useActionState(changeMedicationStatusAction.bind(null, patientId, row.medicationId, status), initialActionState);
  useClose(state, onClose);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <p className="text-sm"><bdi className="font-medium">{row.name}</bdi></p>
      {status === "stopped" ? <TextField label={t("medications.stopDate")} name="stopDate" type="date" max={today} required defaultValue={state.values?.stopDate ?? today} error={state.fieldErrors?.stopDate} /> : null}
      <TextAreaField label={t("reason")} name="reason" required={status === "entered_in_error"} optionalLabel={status === "stopped"} rows={2} defaultValue={state.values?.reason} />
      {status === "stopped" ? <p className="text-xs text-muted-foreground">{t("medications.stopHint")}</p> : null}
      <Actions onClose={onClose} submit={status === "stopped" ? t("medications.stop") : t("markError")} />
    </form>
  );
}
