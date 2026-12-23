"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { PlusIcon, PrinterIcon, SyringeIcon, TriangleAlertIcon } from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { addDays, formatDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { saveVaccinationAction, vaccinationErrorAction, vaccinationReactionAction } from "../actions";
import {
  ELSEWHERE_SOURCES,
  MAX_DOSE_NUMBER,
  SITELESS_ROUTES,
  VACCINATION_ROUTES,
  VACCINATION_SITES,
  VACCINES,
  type DueState,
  type ElsewhereSource,
  type Vaccine,
  type VaccinationOrigin,
  type VaccinationRoute,
  type VaccinationSite,
} from "../model";

export type DoseView = {
  vaccinationId: string;
  vaccineCode: Vaccine;
  vaccineName: string | null;
  key: string;
  product: string | null;
  doseNumber: number | null;
  booster: boolean;
  givenOn: string;
  origin: VaccinationOrigin;
  administeredById: string | null;
  vaccinator: string | null;
  place: string | null;
  source: ElsewhereSource | null;
  lot: string | null;
  expiresOn: string | null;
  route: VaccinationRoute | null;
  site: VaccinationSite | null;
  nextDueOn: string | null;
  reaction: string | null;
  note: string | null;
  recordedLabel: string;
  author: string;
  corrected: boolean;
};
export type PendingView = { vaccinationId: string; vaccineCode: Vaccine; vaccineName: string | null; nextDueOn: string; state: DueState };

type Dialogs =
  | { kind: "dose"; row: DoseView | null }
  | { kind: "reaction"; row: DoseView }
  | { kind: "error"; row: DoseView };

const meta = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

/** "Hépatite B", or the name typed for a vaccine outside the list. */
export function useVaccineLabel() {
  const t = useTranslations("vaccination.vaccines");
  return (row: { vaccineCode: Vaccine; vaccineName: string | null }) => (row.vaccineCode === "other" ? row.vaccineName ?? t("other") : t(row.vaccineCode));
}

/** "Dose 2", "Rappel", "Rappel 2", or nothing when the dose was not specified. */
export function useDoseLabel() {
  const t = useTranslations("vaccination");
  return (row: { doseNumber: number | null; booster: boolean }) =>
    row.booster ? (row.doseNumber ? t("doseLabel.boosterNumber", { number: row.doseNumber }) : t("doseLabel.booster"))
      : row.doseNumber ? t("doseLabel.dose", { number: row.doseNumber }) : null;
}

function useClose(state: ActionState, onClose: () => void) {
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
}

function Actions({ onClose, submit }: { onClose: () => void; submit: string }) {
  const t = useTranslations("vaccination");
  return <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button><SubmitButton>{submit}</SubmitButton></div>;
}

function DoseForm({ patientId, row, today, vaccinators, onClose, onMarkError }: {
  patientId: string; row: DoseView | null; today: string; vaccinators: { id: string; name: string }[]; onClose: () => void; onMarkError: () => void;
}) {
  const t = useTranslations("vaccination");
  const tv = useTranslations("vaccination.vaccines");
  const [state, action] = useActionState(saveVaccinationAction.bind(null, patientId, row?.vaccinationId ?? null), initialActionState);
  useClose(state, onClose);
  const v = state.values;
  const [vaccine, setVaccine] = useState<string>(v?.vaccineCode ?? row?.vaccineCode ?? "");
  const [origin, setOrigin] = useState<VaccinationOrigin>((v?.origin as VaccinationOrigin) ?? row?.origin ?? "this_clinic");
  const [route, setRoute] = useState<string>(v?.route ?? row?.route ?? "");
  const [givenOn, setGivenOn] = useState<string>(v?.givenOn ?? row?.givenOn ?? today);
  const [expiresOn, setExpiresOn] = useState<string>(v?.expiresOn ?? row?.expiresOn ?? "");
  const [booster, setBooster] = useState<boolean>(v ? v.booster === "yes" : row?.booster ?? false);
  const expired = Boolean(expiresOn && givenOn && expiresOn < givenOn);
  const unset = (label: string) => ({ value: "", label });
  // Sorted by name in the interface language; "other" stays last.
  const vaccineOptions = [...VACCINES.filter((x) => x !== "other")].sort((a, b) => tv(a).localeCompare(tv(b)));

  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={t("form.vaccine")}
          name="vaccineCode"
          required
          value={vaccine}
          onChange={(event) => setVaccine(event.target.value)}
          options={[unset(t("form.chooseVaccine")), ...vaccineOptions.map((x) => ({ value: x, label: tv(x) })), { value: "other", label: tv("other") }]}
        />
        {vaccine === "other"
          ? <TextField label={t("form.vaccineName")} name="vaccineName" required defaultValue={v?.vaccineName ?? row?.vaccineName ?? ""} />
          : <TextField label={t("form.product")} name="product" optionalLabel hint={t("form.productHint")} defaultValue={v?.product ?? row?.product ?? ""} />}
      </div>
      {vaccine === "other" ? <TextField label={t("form.product")} name="product" optionalLabel hint={t("form.productHint")} defaultValue={v?.product ?? row?.product ?? ""} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={t("form.dose")}
          name="doseNumber"
          optionalLabel
          defaultValue={v?.doseNumber ?? (row?.doseNumber ? String(row.doseNumber) : "")}
          error={state.fieldErrors?.doseNumber}
          options={[unset(t("form.doseUnknown")), ...Array.from({ length: MAX_DOSE_NUMBER }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))]}
        />
        <div className="flex items-center gap-2 sm:pt-7">
          <Checkbox id="dose-booster" checked={booster} onCheckedChange={(checked) => setBooster(checked === true)} />
          <input type="hidden" name="booster" value={booster ? "yes" : "no"} />
          <Label htmlFor="dose-booster">{t("form.booster")}</Label>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("form.givenOn")} name="givenOn" type="date" required max={today} value={givenOn} onChange={(event) => setGivenOn(event.target.value)} error={state.fieldErrors?.givenOn} />
        {row ? <input type="hidden" name="origin" value={origin} /> : (
          <SelectField
            label={t("form.origin")}
            name="origin"
            value={origin}
            onChange={(event) => setOrigin(event.target.value as VaccinationOrigin)}
            options={(["this_clinic", "elsewhere"] as const).map((x) => ({ value: x, label: t(`origins.${x}`) }))}
          />
        )}
      </div>

      {origin === "this_clinic" ? (
        <SelectField
          label={t("form.vaccinator")}
          name="administeredById"
          defaultValue={v?.administeredById ?? row?.administeredById ?? vaccinators[0]?.id ?? ""}
          options={vaccinators.map((m) => ({ value: m.id, label: m.name }))}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t("form.place")} name="place" optionalLabel hint={t("form.placeHint")} defaultValue={v?.place ?? row?.place ?? ""} />
          <SelectField
            label={t("form.source")}
            name="source"
            defaultValue={v?.source ?? row?.source ?? "document"}
            options={ELSEWHERE_SOURCES.map((x) => ({ value: x, label: t(`sources.${x}`) }))}
          />
        </div>
      )}

      <fieldset className="grid gap-4 rounded-lg border p-3 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">{t("form.administration")}</legend>
        <TextField label={t("form.lot")} name="lot" optionalLabel dir="ltr" defaultValue={v?.lot ?? row?.lot ?? ""} />
        <TextField
          label={t("form.expiresOn")}
          name="expiresOn"
          type="date"
          optionalLabel
          value={expiresOn}
          onChange={(event) => setExpiresOn(event.target.value)}
          error={state.fieldErrors?.expiresOn}
        />
        {expired ? (
          <p className="flex items-start gap-1.5 text-xs font-medium text-warning-foreground sm:col-span-2" role="status">
            <TriangleAlertIcon className="mt-px size-3.5 shrink-0" aria-hidden />{t("form.expiredWarning")}
          </p>
        ) : null}
        <SelectField
          label={t("form.route")}
          name="route"
          optionalLabel
          value={route}
          onChange={(event) => setRoute(event.target.value)}
          options={[unset(t("form.notSpecified")), ...VACCINATION_ROUTES.map((x) => ({ value: x, label: t(`routes.${x}`) }))]}
        />
        {SITELESS_ROUTES.includes(route as VaccinationRoute) ? null : (
          <SelectField
            label={t("form.site")}
            name="site"
            optionalLabel
            defaultValue={v?.site ?? row?.site ?? ""}
            options={[unset(t("form.notSpecified")), ...VACCINATION_SITES.map((x) => ({ value: x, label: t(`sites.${x}`) }))]}
          />
        )}
      </fieldset>

      <TextField
        label={t("form.nextDueOn")}
        name="nextDueOn"
        type="date"
        optionalLabel
        min={givenOn ? addDays(givenOn, 1) : undefined}
        hint={t("form.nextDueHint")}
        defaultValue={v?.nextDueOn ?? row?.nextDueOn ?? ""}
        error={state.fieldErrors?.nextDueOn}
      />
      <TextAreaField label={t("form.note")} name="note" optionalLabel rows={2} defaultValue={v?.note ?? row?.note ?? ""} />
      {row ? (
        <p className="text-xs text-muted-foreground">
          {t("correctionKept")}{" "}
          <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={onMarkError}>{t("markErrorInstead")}</button>
        </p>
      ) : null}
      <Actions onClose={onClose} submit={row ? t("saveCorrection") : t("record")} />
    </form>
  );
}

function TextForm({ action: bound, name, label, hint, submit, onClose }: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>; name: string; label: string; hint?: string; submit: string; onClose: () => void;
}) {
  const [state, action] = useActionState(bound, initialActionState);
  useClose(state, onClose);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextAreaField label={label} name={name} required rows={3} hint={hint} defaultValue={state.values?.[name]} />
      <Actions onClose={onClose} submit={submit} />
    </form>
  );
}

const STATE_TONE: Record<DueState, string> = {
  late: "text-destructive",
  due_soon: "text-warning-foreground",
  planned: "text-muted-foreground",
};

export function VaccinationView({ patientId, canWrite, today, doses, pending, vaccinators }: {
  patientId: string;
  canWrite: boolean;
  today: string;
  doses: DoseView[];
  pending: PendingView[];
  vaccinators: { id: string; name: string }[];
}) {
  const t = useTranslations("vaccination");
  const vaccineLabel = useVaccineLabel();
  const doseLabel = useDoseLabel();
  const [dialog, setDialog] = useState<Dialogs | null>(null);
  const close = () => setDialog(null);

  // One group per vaccine, most recent dose first; doses inside a group in the order they were given.
  const groups = new Map<string, DoseView[]>();
  for (const dose of doses) groups.set(dose.key, [...(groups.get(dose.key) ?? []), dose]);
  const ordered = [...groups.values()].map((list) => [...list].sort((a, b) => a.givenOn.localeCompare(b.givenOn)));

  const titles: Record<Dialogs["kind"], string> = {
    dose: dialog?.kind === "dose" && dialog.row ? t("correctTitle") : t("addTitle"),
    reaction: t("reactionTitle"),
    error: t("errorTitle"),
  };
  const subject = dialog && dialog.kind !== "dose" ? meta(vaccineLabel(dialog.row), formatDateOnly(dialog.row.givenOn)) : null;

  return (
    <section aria-labelledby="vaccination-title" className="@container min-w-0 rounded-xl border bg-card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id="vaccination-title" className="flex items-center gap-2 text-sm font-semibold">
            <SyringeIcon className="size-4 text-muted-foreground" aria-hidden />{t("title")}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">{t("description")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {doses.length ? <ButtonLink href={`/print/vaccinations/${patientId}`} target="_blank" size="sm" variant="ghost"><PrinterIcon aria-hidden />{t("printCard")}</ButtonLink> : null}
          {canWrite ? <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "dose", row: null })}><PlusIcon aria-hidden />{t("add")}</Button> : null}
        </div>
      </div>

      {pending.length ? (
        <div className="mb-4 rounded-lg border bg-muted/40 p-3">
          <p className="text-sm font-medium">{t("pending.title")}</p>
          <ul className="mt-1.5 space-y-1">
            {pending.map((p) => (
              <li key={p.vaccinationId} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <bdi>{vaccineLabel(p)}</bdi>
                <span className={cn("tabular-nums", STATE_TONE[p.state], p.state !== "planned" && "font-medium")}>
                  {t(`pending.${p.state}`, { date: formatDateOnly(p.nextDueOn) })}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">{t("pending.hint")}</p>
        </div>
      ) : null}

      {ordered.length ? (
        <ul className="divide-y">
          {ordered.map((list) => (
            <li key={list[0]!.key} className="py-3 first:pt-0 last:pb-0">
              <p className="font-medium"><bdi>{vaccineLabel(list[0]!)}</bdi></p>
              <ol className="mt-1 space-y-2">
                {list.map((dose) => (
                  <li key={dose.vaccinationId} className="flex flex-col gap-1 @md:flex-row @md:items-start @md:justify-between @md:gap-3">
                    <div className="min-w-0 flex-1 text-sm">
                      <p>
                        <span className="tabular-nums">{formatDateOnly(dose.givenOn)}</span>
                        {doseLabel(dose) ? <> · {doseLabel(dose)}</> : null}
                        {dose.product ? <> · <bdi>{dose.product}</bdi></> : null}
                        {dose.lot ? <> · {t("lotValue")} <bdi dir="ltr">{dose.lot}</bdi></> : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {dose.origin === "this_clinic"
                          ? <>{t("givenHereBy")} <bdi>{dose.vaccinator ?? "—"}</bdi></>
                          : <>{meta(t("givenElsewhere"), dose.place)}{dose.source ? ` · ${t(`sources.${dose.source}`)}` : ""}</>}
                        {dose.route ? ` · ${t(`routes.${dose.route}`)}` : ""}
                        {dose.site ? ` · ${t(`sites.${dose.site}`)}` : ""}
                        {dose.corrected ? ` · ${t("corrected")}` : ""}
                      </p>
                      {dose.reaction ? (
                        <p className="mt-1 flex items-start gap-1.5 text-sm text-warning-foreground">
                          <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          <span><span className="font-medium">{t("reactionLabel")}</span> <bdi>{dose.reaction}</bdi></span>
                        </p>
                      ) : null}
                      {dose.note ? <p className="mt-1 text-xs"><bdi>{dose.note}</bdi></p> : null}
                    </div>
                    {canWrite ? (
                      <div className="-ms-2.5 flex shrink-0 gap-1 @md:ms-0">
                        <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "dose", row: dose })}>{t("correct")}</Button>
                        <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "reaction", row: dose })}>{t("reaction")}</Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      )}

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{dialog ? titles[dialog.kind] : ""}</DialogTitle>
            <DialogDescription>{subject ? <bdi>{subject}</bdi> : t("dialogDescription")}</DialogDescription>
          </DialogHeader>
          {dialog?.kind === "dose" ? (
            <DoseForm
              patientId={patientId}
              row={dialog.row}
              today={today}
              vaccinators={vaccinators}
              onClose={close}
              onMarkError={() => dialog.row && setDialog({ kind: "error", row: dialog.row })}
            />
          ) : null}
          {dialog?.kind === "reaction" ? (
            <TextForm
              action={vaccinationReactionAction.bind(null, patientId, dialog.row.vaccinationId)}
              name="reaction"
              label={t("form.reaction")}
              hint={t("form.reactionHint")}
              submit={t("recordReaction")}
              onClose={close}
            />
          ) : null}
          {dialog?.kind === "error" ? (
            <TextForm
              action={vaccinationErrorAction.bind(null, patientId, dialog.row.vaccinationId)}
              name="reason"
              label={t("form.errorReason")}
              hint={t("form.errorHint")}
              submit={t("markError")}
              onClose={close}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

