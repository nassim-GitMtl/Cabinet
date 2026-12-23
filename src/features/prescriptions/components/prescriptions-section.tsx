"use client";

import { Fragment, useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { PillIcon, PlusIcon, PrinterIcon, StarIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField, useErrorText } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { isolatedNumber } from "@/features/medical-documents/model";
import { IMAGING_EXAM_LINES, IMAGING_EXAMS, LAB_PANEL_LINES } from "@/features/diagnostics/model";
import { cancelPrescriptionAction, issuePrescriptionAction, saveFavouriteAction, switchOffFavouriteAction } from "../actions";
import {
  composeLine,
  DURATION_UNITS,
  emptyLine,
  FREQUENCY_UNITS,
  KIND_LINE_FIELDS,
  PRESCRIPTION_KINDS,
  PRESCRIPTION_LANGUAGES,
  prescriptionWarnings,
  ROUTES,
  stripLine,
  TIMINGS,
  type LineField,
  type PrescriptionKind,
  type PrescriptionLanguage,
  type PrescriptionLine,
  type WarningContext,
} from "../model";

export type PrescriptionRow = {
  id: string;
  kind: PrescriptionKind;
  language: PrescriptionLanguage;
  number: string;
  issuedOn: string;
  doctor: string;
  authoredByMe: boolean;
  cancelled: boolean;
  cancelReason: string | null;
  renewsNumber: string | null;
  notes: string | null;
  warnings: { code: string; value?: string }[];
  items: (PrescriptionLine & { position: number; text: string })[];
};

export type Favourite = { id: string; name: string; kind: PrescriptionKind; lines: PrescriptionLine[]; notes: string | null };

export type PrescribingSupport = {
  allergies: string[];
  context: WarningContext;
  weighedOn: string | null;
  favourites: Favourite[];
  /** Directory entries that can perform a laboratory or imaging order. */
  performers: { id: string; name: string; kind: string }[];
};

const PERFORMER_KINDS: Partial<Record<PrescriptionKind, string[]>> = {
  laboratory: ["laboratory", "hospital", "other"],
  imaging: ["imaging_centre", "hospital", "other"],
};

/** Laboratory and imaging orders: common requests in one click, urgency, what the laboratory should know, who does it. */
function OrderFields({ kind, language, performers, onAdd }: {
  kind: "laboratory" | "imaging";
  language: PrescriptionLanguage;
  performers: PrescribingSupport["performers"];
  onAdd: (label: string) => void;
}) {
  const t = useTranslations("diagnostics");
  const choices = kind === "laboratory"
    ? (Object.keys(LAB_PANEL_LINES) as (keyof typeof LAB_PANEL_LINES)[]).map((key) => ({ key, label: t(`panels.${key}`), line: LAB_PANEL_LINES[key][language] }))
    : IMAGING_EXAMS.map((key) => ({ key, label: t(`exams.${key}`), line: IMAGING_EXAM_LINES[key][language] }));
  const options = performers.filter((p) => PERFORMER_KINDS[kind]?.includes(p.kind));
  const [urgent, setUrgent] = useState(false);
  return (
    <div className="space-y-4 rounded-lg border bg-muted/20 p-3">
      <div>
        <p className="mb-2 text-sm font-medium">{t("order.quickAdd")}</p>
        <div className="flex flex-wrap gap-1.5">
          {choices.map((choice) => (
            <Button key={choice.key} type="button" variant="outline" size="xs" onClick={() => onAdd(choice.line)}>
              <PlusIcon aria-hidden />{choice.label}
            </Button>
          ))}
        </div>
      </div>
      <TextAreaField label={t("order.clinicalInfo")} name="clinicalInfo" optionalLabel rows={2} hint={t("order.clinicalInfoHint")} dir="auto" />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={kind === "laboratory" ? t("order.laboratory") : t("order.imagingCentre")}
          name="performerId"
          optionalLabel
          placeholder={options.length ? t("order.patientChooses") : t("order.noPerformers")}
          hint={t("order.performerHint")}
          options={options.map((p) => ({ value: p.id, label: p.name }))}
        />
        <div className="flex items-center gap-2 sm:pt-7">
          <Checkbox id="order-urgent" checked={urgent} onCheckedChange={(checked) => setUrgent(checked === true)} />
          <input type="hidden" name="urgency" value={urgent ? "urgent" : "routine"} />
          <Label htmlFor="order-urgent">{t("order.urgent")}</Label>
        </div>
      </div>
    </div>
  );
}

const toLine = (item: PrescriptionRow["items"][number]): PrescriptionLine => ({
  label: item.label, dose: item.dose, frequencyCount: item.frequencyCount, frequencyUnit: item.frequencyUnit, asNeeded: item.asNeeded,
  timing: item.timing, route: item.route, durationValue: item.durationValue, durationUnit: item.durationUnit, quantity: item.quantity,
  nonSubstitutable: item.nonSubstitutable, renewals: item.renewals, sessions: item.sessions, instructions: item.instructions,
});
const wholeOrNull = (value: string) => (/^\d{1,4}$/.test(value.trim()) ? Number(value) : null);

/** A count and its unit on one row ("2 | times a day", "7 | days"); the count shows only when the unit takes one. */
function CountAndUnit({ legend, count, unit }: {
  legend: string;
  count: { name: string; label: string; value: number | null; onChange: (value: number | null) => void } | null;
  unit: { name: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }> };
}) {
  return (
    <fieldset className="col-span-2 grid min-w-0 gap-1.5">
      <legend className="mb-1.5 text-sm leading-none font-medium">{legend}</legend>
      <div className="flex gap-2">
        {count ? (
          <Input
            name={count.name}
            aria-label={count.label}
            title={count.label}
            inputMode="numeric"
            className="w-16 shrink-0 text-center tabular"
            value={count.value ?? ""}
            onChange={(event) => count.onChange(wholeOrNull(event.target.value))}
          />
        ) : null}
        <NativeSelect name={unit.name} aria-label={legend} value={unit.value} onChange={(event) => unit.onChange(event.target.value)} className="w-full min-w-0 flex-1">
          {unit.options.map((option) => (
            <NativeSelectOption key={option.value} value={option.value}>{option.label}</NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </fieldset>
  );
}

function LineEditor({ kind, index, line, onChange, onRemove }: {
  kind: PrescriptionKind;
  index: number;
  line: PrescriptionLine;
  onChange: (line: PrescriptionLine) => void;
  onRemove: (() => void) | null;
}) {
  const t = useTranslations("prescriptions");
  const tl = useTranslations("prescriptions.line");
  const fields = KIND_LINE_FIELDS[kind];
  const has = (field: LineField) => fields.includes(field);
  const set = (patch: Partial<PrescriptionLine>) => onChange({ ...line, ...patch });
  const n = index + 1;
  const preview = line.label.trim() ? composeLine(line, (key, values) => tl(key as never, values as never)).split("\n").slice(1).join("\n") : "";
  const notSet = { value: "", label: t("notSet") };

  return (
    <fieldset className="space-y-3 rounded-lg border p-3">
      <legend className="sr-only">{t("fields.lineNumber", { n })}</legend>
      <div className="flex items-end gap-2">
        <span className="mb-2.5 w-5 shrink-0 text-sm tabular-nums text-muted-foreground">{n}</span>
        <TextField
          label={t(`fields.labelFor.${kind}`)}
          name={`line-${n}-label`}
          required
          value={line.label}
          onChange={(event) => set({ label: event.target.value })}
          dir="auto"
          autoComplete="off"
          fieldClassName="min-w-0 flex-1"
        />
        {onRemove ? (
          <Button type="button" variant="ghost" size="icon" className="mb-0.5 shrink-0" onClick={onRemove} aria-label={t("fields.removeLine", { n })}>
            <XIcon aria-hidden />
          </Button>
        ) : null}
      </div>

      {fields.some((field) => field !== "instructions" && field !== "asNeeded" && field !== "nonSubstitutable") ? (
        <div className="grid grid-cols-2 gap-3 ps-7 sm:grid-cols-4">
          {has("sessions") ? (
            <TextField label={t("fields.sessions")} name={`line-${n}-sessions`} inputMode="numeric" fieldClassName="col-span-2 sm:col-span-1" value={line.sessions ?? ""} onChange={(event) => set({ sessions: wholeOrNull(event.target.value) })} />
          ) : null}
          {has("dose") ? (
            <TextField
              label={kind === "oxygen" ? t("fields.doseOxygen") : t("fields.dose")}
              name={`line-${n}-dose`}
              placeholder={kind === "oxygen" ? undefined : t("fields.dosePlaceholder")}
              fieldClassName="col-span-2 sm:col-span-1"
              value={line.dose ?? ""}
              onChange={(event) => set({ dose: event.target.value || null })}
              dir="auto"
            />
          ) : null}
          {has("frequency") ? (
            <CountAndUnit
              legend={t("fields.frequency")}
              count={line.frequencyUnit && line.frequencyUnit !== "once" ? {
                name: `line-${n}-frequencyCount`,
                label: line.frequencyUnit === "hours" ? t("fields.frequencyHours") : t("fields.frequencyCount"),
                value: line.frequencyCount,
                onChange: (value) => set({ frequencyCount: value }),
              } : null}
              unit={{
                name: `line-${n}-frequencyUnit`,
                value: line.frequencyUnit ?? "",
                onChange: (value) => set({ frequencyUnit: value || null, frequencyCount: value && value !== "once" ? line.frequencyCount ?? 1 : null }),
                options: [notSet, ...FREQUENCY_UNITS.map((unit) => ({ value: unit, label: t(`fields.frequencyUnits.${unit}`) }))],
              }}
            />
          ) : null}
          {has("timing") ? (
            <SelectField label={t("fields.timing")} name={`line-${n}-timing`} value={line.timing ?? ""} onChange={(event) => set({ timing: event.target.value || null })} options={[notSet, ...TIMINGS.map((item) => ({ value: item, label: t(`fields.timings.${item}`) }))]} />
          ) : null}
          {has("route") ? (
            <SelectField label={t("fields.route")} name={`line-${n}-route`} value={line.route ?? ""} onChange={(event) => set({ route: event.target.value || null })} options={[notSet, ...ROUTES.map((item) => ({ value: item, label: t(`fields.routes.${item}`) }))]} />
          ) : null}
          {has("duration") ? (
            <CountAndUnit
              legend={t("fields.duration")}
              count={line.durationUnit && line.durationUnit !== "ongoing" ? {
                name: `line-${n}-durationValue`,
                label: t("fields.durationValue"),
                value: line.durationValue,
                onChange: (value) => set({ durationValue: value }),
              } : null}
              unit={{
                name: `line-${n}-durationUnit`,
                value: line.durationUnit ?? "",
                onChange: (value) => set({ durationUnit: value || null, durationValue: value && value !== "ongoing" ? line.durationValue : null }),
                options: [notSet, ...DURATION_UNITS.map((unit) => ({ value: unit, label: t(`fields.durationUnits.${unit}`) }))],
              }}
            />
          ) : null}
          {has("quantity") ? (
            <TextField label={t("fields.quantity")} name={`line-${n}-quantity`} placeholder={t("fields.quantityPlaceholder")} value={line.quantity ?? ""} onChange={(event) => set({ quantity: event.target.value || null })} dir="auto" />
          ) : null}
          {has("renewals") ? (
            <TextField label={t("fields.renewals")} name={`line-${n}-renewals`} inputMode="numeric" placeholder="0" value={line.renewals || ""} onChange={(event) => set({ renewals: wholeOrNull(event.target.value) ?? 0 })} />
          ) : null}
        </div>
      ) : null}

      {has("asNeeded") || has("nonSubstitutable") ? (
        <div className="flex flex-wrap gap-x-6 gap-y-2 ps-7">
          {has("asNeeded") ? (
            <div className="flex items-center gap-2">
              <Checkbox id={`line-${n}-asNeeded`} checked={line.asNeeded} onCheckedChange={(checked) => set({ asNeeded: checked === true })} />
              <Label htmlFor={`line-${n}-asNeeded`} className="font-normal">{t("fields.asNeeded")}</Label>
            </div>
          ) : null}
          {has("nonSubstitutable") ? (
            <div className="flex items-center gap-2">
              <Checkbox id={`line-${n}-nonSubstitutable`} checked={line.nonSubstitutable} onCheckedChange={(checked) => set({ nonSubstitutable: checked === true })} />
              <Label htmlFor={`line-${n}-nonSubstitutable`} className="font-normal">{t("fields.nonSubstitutable")}</Label>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="ps-7">
        <TextAreaField label={t("fields.instructions")} name={`line-${n}-instructions`} optionalLabel rows={1} value={line.instructions ?? ""} onChange={(event) => set({ instructions: event.target.value || null })} dir="auto" />
      </div>
      {preview ? <p className="whitespace-pre-line ps-7 text-sm text-muted-foreground">{preview}</p> : null}
    </fieldset>
  );
}

function IssueForm({ patientId, appointmentId, support, defaultLanguage, renewing, onClose }: {
  patientId: string;
  appointmentId: string | null;
  support: PrescribingSupport;
  defaultLanguage: PrescriptionLanguage;
  renewing: PrescriptionRow | null;
  onClose: () => void;
}) {
  const t = useTranslations("prescriptions");
  const errorText = useErrorText();
  const [state, action] = useActionState(issuePrescriptionAction.bind(null, patientId), initialActionState);
  const [kind, setKind] = useState<PrescriptionKind>(renewing?.kind ?? "medication");
  const [language, setLanguage] = useState<PrescriptionLanguage>(renewing?.language ?? defaultLanguage);
  const [lines, setLines] = useState<PrescriptionLine[]>(() => (renewing ? renewing.items.map(toLine) : [emptyLine()]));
  const [notes, setNotes] = useState(renewing?.notes ?? "");
  const [favouriteId, setFavouriteId] = useState("");
  const [favourites, setFavourites] = useState(support.favourites);
  const [savingFavourite, setSavingFavourite] = useState(false);
  const [favouriteName, setFavouriteName] = useState("");
  const [favouriteState, setFavouriteState] = useState<ActionState & { name?: string }>({});
  const [pending, startTransition] = useTransition();

  const filled = useMemo(() => lines.filter((line) => line.label.trim()), [lines]);
  const warnings = useMemo(() => prescriptionWarnings(kind, filled, support.context), [kind, filled, support.context]);
  const issued = state.ok ? (state.data as { id: string; number: string }) : null;
  const age = support.context.age;

  if (issued) {
    return (
      <div className="space-y-4">
        <p className="text-sm">{t("issue.done", { number: isolatedNumber(issued.number) })}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>{t("close")}</Button>
          <ButtonLink href={`/print/prescriptions/${issued.id}?format=a4`} target="_blank" rel="noopener" variant="outline">{t("printA4")}</ButtonLink>
          <ButtonLink href={`/print/prescriptions/${issued.id}`} target="_blank" rel="noopener"><PrinterIcon aria-hidden />{t("printA5")}</ButtonLink>
        </div>
      </div>
    );
  }

  const chooseKind = (next: PrescriptionKind) => {
    setKind(next);
    setLines((current) => current.map((line) => stripLine(next, line)));
  };
  const chooseFavourite = (id: string) => {
    setFavouriteId(id);
    const favourite = favourites.find((item) => item.id === id);
    if (!favourite) return;
    setKind(favourite.kind);
    setLines(favourite.lines.map((line) => ({ ...line })));
    setNotes(favourite.notes ?? "");
  };
  const saveFavourite = () =>
    startTransition(async () => {
      const name = favouriteName.trim();
      const result = await saveFavouriteAction(patientId, { name, kind, lines: filled, notes: notes || null });
      setFavouriteState({ ...result, name });
      if (result.ok) {
        const id = (result.data as { id: string }).id;
        setFavourites((current) => [...current.filter((item) => item.id !== id), { id, name, kind, lines: filled, notes: notes || null }].sort((a, b) => a.name.localeCompare(b.name)));
        setFavouriteId(id);
        setSavingFavourite(false);
      }
    });
  const switchOffFavourite = () =>
    startTransition(async () => {
      const result = await switchOffFavouriteAction(patientId, favouriteId);
      setFavouriteState(result);
      if (result.ok) {
        setFavourites((current) => current.filter((item) => item.id !== favouriteId));
        setFavouriteId("");
      }
    });

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="appointmentId" value={appointmentId ?? ""} />
      <input type="hidden" name="renewsId" value={renewing?.id ?? ""} />
      <input type="hidden" name="lines" value={JSON.stringify(filled)} />
      <FormError error={state.error} />
      {renewing ? <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">{t("renew.notice", { number: isolatedNumber(renewing.number) })}</p> : null}

      <div className="space-y-1 rounded-lg bg-muted/40 px-3 py-2 text-sm">
        <p className={support.allergies.length ? "font-medium" : "text-muted-foreground"} dir="auto">
          {support.allergies.length ? t("context.allergies", { list: support.allergies.join(" · ") }) : t("context.noAllergies")}
        </p>
        {age !== null && age < 15 ? (
          <p className="text-muted-foreground">
            {t("context.child", { age })} · {support.context.weightKg !== null && support.weighedOn
              ? t("context.weight", { weight: support.context.weightKg, date: formatDateOnly(support.weighedOn) })
              : t("context.noWeight")}
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label={t("kind")} name="kind" value={kind} onChange={(event) => chooseKind(event.target.value as PrescriptionKind)} options={PRESCRIPTION_KINDS.map((item) => ({ value: item, label: t(`kinds.${item}`) }))} />
        <SelectField label={t("language")} name="language" value={language} onChange={(event) => setLanguage(event.target.value as PrescriptionLanguage)} options={PRESCRIPTION_LANGUAGES.map((item) => ({ value: item, label: t(`languages.${item}`) }))} />
        {favourites.length ? (
          <SelectField
            label={t("favourite")}
            name="favourite"
            value={favouriteId}
            onChange={(event) => chooseFavourite(event.target.value)}
            options={[{ value: "", label: t("favouriteNone") }, ...favourites.map((item) => ({ value: item.id, label: `${item.name} · ${t(`kinds.${item.kind}`)}` }))]}
          />
        ) : null}
      </div>

      <div className="space-y-3">
        {lines.map((line, index) => (
          <LineEditor
            key={index}
            kind={kind}
            index={index}
            line={line}
            onChange={(next) => setLines((current) => current.map((item, i) => (i === index ? next : item)))}
            onRemove={lines.length > 1 ? () => setLines((current) => current.filter((_, i) => i !== index)) : null}
          />
        ))}
        {lines.length < 30 ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setLines((current) => [...current, emptyLine()])}>
            <PlusIcon aria-hidden />{t("fields.addLine")}
          </Button>
        ) : null}
      </div>

      {kind === "laboratory" || kind === "imaging" ? (
        <OrderFields
          kind={kind}
          language={language}
          performers={support.performers}
          onAdd={(label) =>
            setLines((current) => {
              if (current.some((line) => line.label.trim() === label)) return current;
              const kept = current.filter((line) => line.label.trim());
              return [...kept, { ...emptyLine(), label }].slice(0, 30);
            })
          }
        />
      ) : null}

      <TextAreaField label={t("fields.notes")} name="notes" optionalLabel rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} dir="auto" />

      {warnings.length ? (
        <section className="rounded-lg border border-amber-300/70 bg-amber-50/60 px-3 py-2.5 text-sm dark:border-amber-500/30 dark:bg-amber-500/5" aria-labelledby="prescription-warnings">
          <h3 id="prescription-warnings" className="flex items-center gap-2 font-medium"><TriangleAlertIcon className="size-4 text-amber-700 dark:text-amber-400" aria-hidden />{t("warnings.title")}</h3>
          <ul className="mt-1.5 list-disc space-y-0.5 ps-9">
            {warnings.map((warning, index) => <li key={index} dir="auto">{t(`warnings.${warning.code}`, { value: warning.value ?? "" })}</li>)}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">{t("warnings.hint")}</p>
        </section>
      ) : null}

      <div className="flex flex-wrap items-end gap-2 border-t pt-3">
        {savingFavourite ? (
          <>
            <TextField label={t("favourites.name")} name="favouriteName" value={favouriteName} onChange={(event) => setFavouriteName(event.target.value)} dir="auto" fieldClassName="min-w-48 flex-1" hint={t("favourites.hint")} />
            <Button type="button" variant="outline" disabled={pending || !favouriteName.trim() || !filled.length} onClick={saveFavourite}>{t("favourites.submit")}</Button>
            <Button type="button" variant="ghost" onClick={() => setSavingFavourite(false)}>{t("cancel")}</Button>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" size="sm" disabled={!filled.length} onClick={() => { setSavingFavourite(true); setFavouriteState({}); }}>
              <StarIcon aria-hidden />{t("favourites.save")}
            </Button>
            {favouriteId ? <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={switchOffFavourite}>{t("favourites.switchOff")}</Button> : null}
          </>
        )}
        {favouriteState.ok && favouriteState.name ? <p className="text-sm text-muted-foreground" role="status">{t("favourites.saved", { name: favouriteState.name })}</p> : null}
        {favouriteState.error ? <p className="text-sm text-destructive" role="alert">{errorText(favouriteState.error)}</p> : null}
      </div>

      <p className="text-xs text-muted-foreground">{t("issue.immutable")}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
        <SubmitButton disabled={!filled.length}>{t("issue.submit")}</SubmitButton>
      </div>
    </form>
  );
}

function CancelForm({ row, patientId, onClose }: { row: PrescriptionRow; patientId: string; onClose: () => void }) {
  const t = useTranslations("prescriptions");
  const [state, action] = useActionState(cancelPrescriptionAction.bind(null, row.id, patientId), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextAreaField label={t("cancelPrescription.reason")} name="reason" required rows={3} defaultValue={state.values?.reason} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("close")}</Button>
        <SubmitButton variant="destructive">{t("cancelPrescription.submit")}</SubmitButton>
      </div>
    </form>
  );
}

export function PrescriptionsSection({ patientId, appointmentId = null, support, canManageOthers, defaultLanguage, prescriptions }: {
  patientId: string;
  /** Set in the visit cockpit: prescriptions join that appointment's encounter. */
  appointmentId?: string | null;
  /** Present when the signed-in member is an active practitioner allowed to sign and the file is open. */
  support: PrescribingSupport | null;
  /** The clinic owner may cancel a colleague's prescription. */
  canManageOthers: boolean;
  defaultLanguage: PrescriptionLanguage;
  prescriptions: PrescriptionRow[];
}) {
  const t = useTranslations("prescriptions");
  const [issuing, setIssuing] = useState<{ renewing: PrescriptionRow | null } | null>(null);
  const [cancelling, setCancelling] = useState<PrescriptionRow | null>(null);
  const canIssue = support !== null;
  const mayCancel = (row: PrescriptionRow) => !row.cancelled && ((row.authoredByMe && canIssue) || canManageOthers);

  return (
    <section className="overflow-hidden rounded-xl border bg-card" aria-labelledby="prescriptions-title">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4 sm:px-5">
        <div>
          <h2 id="prescriptions-title" className="flex items-center gap-2 font-semibold"><PillIcon className="size-4 text-muted-foreground" aria-hidden />{t("sectionTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("sectionDescription")}</p>
        </div>
        {canIssue ? <Button size="sm" onClick={() => setIssuing({ renewing: null })}><PlusIcon aria-hidden />{t("new")}</Button> : null}
      </header>
      {prescriptions.length ? (
        <ul className="divide-y">
          {prescriptions.map((row) => (
            <li key={row.id} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-3 sm:px-5">
              <div className="min-w-0 sm:flex-1">
                <p className="font-medium">
                  {t(`kinds.${row.kind}`)} <span className="font-normal text-muted-foreground">· {t("linesCount", { count: row.items.length })}</span>
                </p>
                <p className="mt-0.5 line-clamp-2 text-sm">
                  {/* Each name isolated, so a Latin medicine name keeps its place in an Arabic screen and vice versa. */}
                  {row.items.map((item, position) => (
                    <Fragment key={position}>{position ? " · " : null}<bdi>{item.label}</bdi></Fragment>
                  ))}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  <bdi dir="ltr" className="font-mono tabular-nums">{row.number}</bdi> · <span className="tabular-nums">{formatDateOnly(row.issuedOn)}</span> · <bdi className="whitespace-nowrap">{row.doctor}</bdi>
                </p>
                {row.cancelled || row.renewsNumber || row.warnings.length ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {row.cancelled ? <Badge variant="outline" className="border-destructive/40 text-destructive">{t("status.cancelled")}</Badge> : null}
                    {row.renewsNumber ? <span>{t("status.renews", { number: isolatedNumber(row.renewsNumber) })}</span> : null}
                    {row.warnings.length ? <span>{t("warnings.seen", { count: row.warnings.length })}</span> : null}
                    {row.cancelled && row.cancelReason ? <span dir="auto">{row.cancelReason}</span> : null}
                  </div>
                ) : null}
              </div>
              {/* Under the text on a phone, its labels lined up with the text; beside it from sm up. */}
              <div className="-ms-3 flex flex-wrap items-center gap-1 sm:ms-0 sm:shrink-0">
                <ButtonLink href={`/print/prescriptions/${row.id}`} target="_blank" rel="noopener" variant="ghost" size="sm"><PrinterIcon aria-hidden />{t("print")}</ButtonLink>
                {canIssue ? <Button size="sm" variant="ghost" onClick={() => setIssuing({ renewing: row })}>{t("renew.action")}</Button> : null}
                {mayCancel(row) ? <Button size="sm" variant="ghost" onClick={() => setCancelling(row)}>{t("cancelPrescription.action")}</Button> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">{t("empty")}</p>
      )}

      <Dialog open={issuing !== null} onOpenChange={(open) => !open && setIssuing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{issuing?.renewing ? t("renew.title") : t("issue.title")}</DialogTitle>
            <DialogDescription>{t("issue.description")}</DialogDescription>
          </DialogHeader>
          {issuing && support ? (
            <IssueForm patientId={patientId} appointmentId={appointmentId} support={support} defaultLanguage={defaultLanguage} renewing={issuing.renewing} onClose={() => setIssuing(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={cancelling !== null} onOpenChange={(open) => !open && setCancelling(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("cancelPrescription.title", { number: isolatedNumber(cancelling?.number ?? "") })}</DialogTitle>
            <DialogDescription>{t("cancelPrescription.description")}</DialogDescription>
          </DialogHeader>
          {cancelling ? <CancelForm row={cancelling} patientId={patientId} onClose={() => setCancelling(null)} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
