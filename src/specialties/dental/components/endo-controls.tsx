"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckIcon, PenLineIcon, PlusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField, useErrorText } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { withTitle } from "@/lib/person-name";
import {
  abandonEndoTreatmentAction, completeEndoTreatmentAction, createEndoTreatmentAction, markEndoInErrorAction,
  markEndoSessionInErrorAction, recordEndoSessionAction, removeEndoCanalAction, saveEndoCanalAction, updateEndoDetailsAction,
} from "../actions/endo";
import {
  APICAL_DIAGNOSES, CANAL_NAMES, ENDO_KINDS, IRRIGANTS, ISO_SIZES, LENGTH_METHODS, MAX_TAPER, MEDICATIONS, MIN_TAPER,
  OBTURATION_TECHNIQUES, PULP_DIAGNOSES, SEALERS, SESSION_STEPS, type CanalName, type EndoCanal,
} from "../endo";

type Provider = { id: string; displayName: string; title: string | null };
type Option = { value: string; label: string };
const providerOptions = (providers: Provider[]) => providers.map((p) => ({ value: p.id, label: withTitle(p.title, p.displayName) }));
/** Remounts a form with the values sent back after an error: React resets uncontrolled selects to their first default. */
const echoKey = (state: ActionState) => JSON.stringify(state.values ?? {});
const TAPERS = Array.from({ length: MAX_TAPER - MIN_TAPER + 1 }, (_, i) => MIN_TAPER + i);

function useEndoOptions() {
  const t = useTranslations("specialtyModules.dentistry.endo");
  return {
    kinds: ENDO_KINDS.map((value) => ({ value, label: t(`kinds.${value}`) })),
    pulp: PULP_DIAGNOSES.map((value) => ({ value, label: t(`pulp.${value}`) })),
    apical: APICAL_DIAGNOSES.map((value) => ({ value, label: t(`apical.${value}`) })),
  };
}

/** Kind, diagnoses, start, practitioner and comment: shared by the opening dialog and the details form. */
function TreatmentFields({ state, values, providers, today }: {
  state: ActionState; values: Partial<Record<string, string>>; providers: Provider[]; today: string;
}) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const options = useEndoOptions();
  const v = (key: string) => state.values?.[key] ?? values[key] ?? "";
  return (
    <>
      <SelectField label={t("kind")} name="kind" required defaultValue={v("kind") || "initial"} options={options.kinds} error={state.fieldErrors?.kind} />
      <TextField label={t("startedOn")} name="startedOn" type="date" max={today} required defaultValue={v("startedOn") || today} error={state.fieldErrors?.startedOn} />
      <SelectField label={t("pulpDiagnosis")} name="pulpDiagnosis" optionalLabel placeholder={t("notSpecified")} defaultValue={v("pulpDiagnosis")} options={options.pulp} error={state.fieldErrors?.pulpDiagnosis} />
      <SelectField label={t("apicalDiagnosis")} name="apicalDiagnosis" optionalLabel placeholder={t("notSpecified")} defaultValue={v("apicalDiagnosis")} options={options.apical} error={state.fieldErrors?.apicalDiagnosis} />
      <p className="text-xs text-muted-foreground sm:col-span-2">{t("diagnosisSource")}</p>
      <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") || providers[0]?.id} options={providerOptions(providers)} error={state.fieldErrors?.providerId} fieldClassName="sm:col-span-2" />
      <div className="sm:col-span-2">
        <TextAreaField label={t("note")} name="note" optionalLabel rows={2} defaultValue={v("note")} error={state.fieldErrors?.note} />
      </div>
    </>
  );
}

export function NewEndoTreatmentButton({ patientId, teeth, providers, defaultProviderId, today }: {
  patientId: string; teeth: string[]; providers: Provider[]; defaultProviderId?: string; today: string;
}) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(createEndoTreatmentAction.bind(null, patientId), initialActionState);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}><PlusIcon aria-hidden />{t("new")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("new")}</DialogTitle>
            <DialogDescription>{t("newHint")}</DialogDescription>
          </DialogHeader>
          <form key={echoKey(state)} action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
            <div className="sm:col-span-2"><FormError error={state.error} /></div>
            <SelectField label={t("tooth")} name="toothNumber" required placeholder="—" defaultValue={state.values?.toothNumber}
              options={teeth.map((tooth) => ({ value: tooth, label: tooth }))} error={state.fieldErrors?.toothNumber} fieldClassName="sm:col-span-2" />
            <TreatmentFields state={state} values={{ providerId: defaultProviderId }} providers={providers} today={today} />
            <SubmitButton className="w-full sm:col-span-2">{t("create")}</SubmitButton>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EndoDetailsForm({ treatmentId, values, providers, today }: {
  treatmentId: string; values: Record<string, string>; providers: Provider[]; today: string;
}) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const [state, action] = useActionState(updateEndoDetailsAction.bind(null, treatmentId), initialActionState);
  return (
    <details className="rounded-xl border bg-card p-4">
      <summary className="cursor-pointer text-sm font-medium">{t("editDetails")}</summary>
      <form key={echoKey(state)} action={action} className="mt-3 grid gap-3 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2"><FormError error={state.error} /></div>
        <TreatmentFields state={state} values={values} providers={providers} today={today} />
        <div className="flex items-center gap-3 sm:col-span-2">
          <SubmitButton size="sm" variant="outline">{t("saveDetails")}</SubmitButton>
          {state.ok ? <span className="text-xs text-success">{t("detailsSaved")}</span> : null}
        </div>
      </form>
    </details>
  );
}

/** One canal of an open treatment: its own small form, saved on its own. */
export function CanalCard({ treatmentId, canal }: { treatmentId: string; canal: EndoCanal }) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const errorText = useErrorText();
  const locale = useLocale();
  const [state, action] = useActionState(saveEndoCanalAction.bind(null, treatmentId), initialActionState);
  const [pending, start] = useTransition();
  const short = t(`canals.${canal.name}`);
  useEffect(() => {
    if (state.ok) toast.success(t("canal.saved", { name: short }));
  }, [state, short, t]);
  const length = canal.workingLengthTenths === null ? ""
    : new Intl.NumberFormat(locale, { maximumFractionDigits: 1, numberingSystem: "latn", useGrouping: false }).format(canal.workingLengthTenths / 10);
  const v = (key: string, fallback: string) => state.values?.[key] ?? fallback;
  const remove = () => start(async () => {
    const result = await removeEndoCanalAction(treatmentId, canal.name);
    if (result.error) toast.error(errorText(result.error));
    else toast.success(t("canal.removed", { name: short }));
  });
  return (
    <form action={action} className="space-y-3 rounded-xl border bg-card p-4" noValidate aria-label={t("canalNames." + canal.name)}>
      <input type="hidden" name="name" value={canal.name} />
      <div className="flex items-baseline justify-between gap-3">
        <p><span className="font-semibold">{short}</span>{short !== t(`canalNames.${canal.name}`) ? <span className="ms-2 text-sm text-muted-foreground">{t(`canalNames.${canal.name}`)}</span> : null}</p>
        <Button type="button" size="xs" variant="ghost" disabled={pending} onClick={remove}><XIcon aria-hidden />{t("canal.remove")}</Button>
      </div>
      <FormError error={state.error} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <TextField label={t("canal.referencePoint")} name="referencePoint" placeholder={t("canal.referencePlaceholder")} defaultValue={v("referencePoint", canal.referencePoint ?? "")} error={state.fieldErrors?.referencePoint} fieldClassName="col-span-2" />
        <TextField label={t("canal.workingLength")} name="workingLength" inputMode="decimal" dir="ltr" defaultValue={v("workingLength", length)} error={state.fieldErrors?.workingLength} />
        <SelectField label={t("canal.lengthMethod")} name="lengthMethod" placeholder="—" defaultValue={v("lengthMethod", canal.lengthMethod ?? "")}
          options={LENGTH_METHODS.map((value) => ({ value, label: t(`methods.${value}`) }))} error={state.fieldErrors?.lengthMethod} />
        <SelectField label={t("canal.fileSize")} name="masterFileSize" placeholder="—" defaultValue={v("masterFileSize", canal.masterFileSize === null ? "" : String(canal.masterFileSize))}
          options={ISO_SIZES.map((size) => ({ value: String(size), label: `#${size}` }))} error={state.fieldErrors?.masterFileSize} />
        <SelectField label={t("canal.taper")} name="masterTaper" placeholder="—" defaultValue={v("masterTaper", canal.masterTaper === null ? "" : String(canal.masterTaper))}
          options={TAPERS.map((taper) => ({ value: String(taper), label: `.${String(taper).padStart(2, "0")}` }))} error={state.fieldErrors?.masterTaper} />
      </div>
      <SubmitButton size="sm" variant="outline"><CheckIcon aria-hidden />{t("canal.save")}</SubmitButton>
    </form>
  );
}

/** Shortcuts for the canals this tooth usually has, and any other canal. */
export function AddCanal({ treatmentId, usual, present }: { treatmentId: string; usual: CanalName[]; present: CanalName[] }) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const errorText = useErrorText();
  const [pending, start] = useTransition();
  const missingUsual = usual.filter((name) => !present.includes(name));
  const others = CANAL_NAMES.filter((name) => !present.includes(name) && !missingUsual.includes(name));
  const [other, setOther] = useState("");
  const add = (name: string) => start(async () => {
    const data = new FormData();
    data.set("name", name);
    const result = await saveEndoCanalAction(treatmentId, initialActionState, data);
    if (result.error) toast.error(errorText(result.error));
    else setOther("");
  });
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
      {missingUsual.length ? (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">{t("usualCanals")}</p>
          <div className="flex flex-wrap gap-2">
            {missingUsual.map((name) => (
              <Button key={name} type="button" size="sm" variant="outline" disabled={pending} onClick={() => add(name)} title={t(`canalNames.${name}`)}>
                <PlusIcon aria-hidden />{t(`canals.${name}`)}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      {others.length ? (
        <div className="flex items-end gap-2">
          <SelectField label={t("otherCanal")} name="otherCanal" placeholder="—" value={other} onChange={(event) => setOther(event.target.value)}
            options={others.map((name) => ({ value: name, label: `${t(`canals.${name}`)} · ${t(`canalNames.${name}`)}` }))} fieldClassName="min-w-48" />
          <Button type="button" size="sm" variant="outline" disabled={!other || pending} onClick={() => add(other)}>{t("addCanal")}</Button>
        </div>
      ) : null}
    </div>
  );
}

function CheckGroup({ legend, name, items, checked, onChange, error }: {
  legend: string; name: string; items: Option[]; checked: string[]; onChange: (values: string[]) => void; error?: string;
}) {
  const errorText = useErrorText();
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {items.map((item) => (
          <label key={item.value} className="flex items-center gap-2 text-sm">
            <Checkbox name={name} value={item.value} checked={checked.includes(item.value)}
              onCheckedChange={(on) => onChange(on ? [...checked, item.value] : checked.filter((value) => value !== item.value))} />
            {item.label}
          </label>
        ))}
      </div>
      {error ? <p className="text-xs text-destructive">{errorText(error)}</p> : null}
    </fieldset>
  );
}

type SessionFormProps = {
  treatmentId: string; providers: Provider[]; defaultProviderId?: string; procedures: Option[]; today: string; minDate: string;
};

/**
 * Records one session. Each result carries a fresh stamp, so the fields remount: empty after a save, with the values
 * sent back after an error.
 */
export function SessionForm(props: SessionFormProps) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const [submit] = useState(() => async (previous: ActionState, data: FormData): Promise<ActionState> =>
    ({ ...(await recordEndoSessionAction(props.treatmentId, previous, data)), data: Date.now() }));
  const [state, action] = useActionState(submit, initialActionState);
  useEffect(() => {
    if (state.ok) toast.success(t("sessionRecorded"));
  }, [state, t]);
  return <SessionFields key={String(state.data ?? "first")} state={state} action={action} {...props} />;
}

/** Medication and obturation fields appear with their step. */
function SessionFields({ state, action, providers, defaultProviderId, procedures, today, minDate }: SessionFormProps & {
  state: ActionState; action: (data: FormData) => void;
}) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const echoed = (key: string) => (!state.ok && state.values?.[key] ? state.values[key]!.split(",") : []);
  const [steps, setSteps] = useState<string[]>(() => echoed("steps"));
  const [irrigants, setIrrigants] = useState<string[]>(() => echoed("irrigants"));
  const v = (key: string) => (state.ok ? undefined : state.values?.[key]);
  return (
    <form action={action} className="space-y-4 rounded-xl border bg-card p-4" noValidate aria-labelledby="endo-new-session">
      <h3 id="endo-new-session" className="font-medium">{t("newSession")}</h3>
      <FormError error={state.error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t("performedOn")} name="performedOn" type="date" min={minDate} max={today} required defaultValue={v("performedOn") ?? today} error={state.fieldErrors?.performedOn} />
        <SelectField label={t("provider")} name="providerId" required defaultValue={v("providerId") ?? defaultProviderId ?? providers[0]?.id} options={providerOptions(providers)} error={state.fieldErrors?.providerId} />
      </div>
      <CheckGroup legend={t("steps")} name="steps" items={SESSION_STEPS.map((value) => ({ value, label: t(`stepLabels.${value}`) }))}
        checked={steps} onChange={setSteps} error={state.fieldErrors?.steps} />
      <CheckGroup legend={t("irrigants")} name="irrigants" items={IRRIGANTS.map((value) => ({ value, label: t(`irrigantLabels.${value}`) }))}
        checked={irrigants} onChange={setIrrigants} error={state.fieldErrors?.irrigants} />
      {steps.includes("medication") || state.fieldErrors?.medication ? (
        <SelectField label={t("medication")} name="medication" optionalLabel placeholder="—" defaultValue={v("medication")}
          options={MEDICATIONS.map((value) => ({ value, label: t(`medications.${value}`) }))} error={state.fieldErrors?.medication} />
      ) : null}
      {steps.includes("obturation") ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label={t("technique")} name="obturationTechnique" required placeholder="—" defaultValue={v("obturationTechnique")}
            options={OBTURATION_TECHNIQUES.map((value) => ({ value, label: t(`techniques.${value}`) }))} error={state.fieldErrors?.obturationTechnique} />
          <SelectField label={t("sealer")} name="sealer" optionalLabel placeholder="—" defaultValue={v("sealer")}
            options={SEALERS.map((value) => ({ value, label: t(`sealers.${value}`) }))} error={state.fieldErrors?.sealer} />
        </div>
      ) : null}
      {procedures.length ? (
        <SelectField label={t("procedure")} name="performedProcedureId" optionalLabel hint={t("procedureHint")} placeholder={t("noProcedure")}
          defaultValue={v("performedProcedureId")} options={procedures} error={state.fieldErrors?.performedProcedureId} />
      ) : null}
      <TextAreaField label={t("note")} name="note" optionalLabel rows={2} defaultValue={v("note")} error={state.fieldErrors?.note} />
      <SubmitButton size="sm">{t("recordSession")}</SubmitButton>
    </form>
  );
}

function ReasonForm({ summary, action, confirm, hint, tone = "destructive" }: {
  summary: string; action: (state: ActionState, data: FormData) => Promise<ActionState>; confirm: string; hint?: string; tone?: "destructive" | "outline";
}) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const [state, formAction] = useActionState(action, initialActionState);
  return (
    <details className="rounded-xl border bg-card p-4">
      <summary className="cursor-pointer text-sm font-medium text-muted-foreground">{summary}</summary>
      <form action={formAction} className="mt-3 space-y-3" noValidate>
        {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
        <FormError error={state.error} />
        <TextField label={t("errorReason")} name="reason" required error={state.fieldErrors?.reason} defaultValue={state.values?.reason} />
        <SubmitButton size="sm" variant={tone}>{confirm}</SubmitButton>
      </form>
    </details>
  );
}

export function SessionErrorForm({ sessionId }: { sessionId: string }) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const [state, action] = useActionState(markEndoSessionInErrorAction.bind(null, sessionId), initialActionState);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs text-muted-foreground">{t("markSessionError")}</summary>
      <form action={action} className="mt-2 flex flex-wrap items-end gap-2" noValidate>
        <FormError error={state.error} />
        <TextField label={t("errorReason")} name="reason" required error={state.fieldErrors?.reason} defaultValue={state.values?.reason} fieldClassName="min-w-56 flex-1" />
        <SubmitButton size="sm" variant="destructive">{t("confirmError")}</SubmitButton>
      </form>
    </details>
  );
}

/** Completion needs the attestation and a complete record; abandoning needs a reason. */
export function CompletePanel({ treatmentId, canSign, gaps }: { treatmentId: string; canSign: boolean; gaps: string[] }) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  const errorText = useErrorText();
  const [attested, setAttested] = useState(false);
  const [pending, start] = useTransition();
  const complete = () => start(async () => {
    const result = await completeEndoTreatmentAction(treatmentId, attested);
    if (result.error) toast.error(errorText(result.error));
    else toast.success(t("completed"));
  });
  return (
    <section aria-labelledby="endo-complete" className="space-y-3 rounded-xl border bg-muted/30 p-4">
      <h2 id="endo-complete" className="font-medium">{t("completeTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("completeHint")}</p>
      {gaps.length ? (
        <ul className="list-disc space-y-1 ps-5 text-sm">
          {gaps.map((gap) => <li key={gap}>{t(`gaps.${gap}`)}</li>)}
        </ul>
      ) : null}
      {canSign ? (
        <>
          <div className="flex items-start gap-3">
            <Checkbox id="endo-attest" checked={attested} onCheckedChange={(value) => setAttested(Boolean(value))} disabled={gaps.length > 0} />
            <Label htmlFor="endo-attest" className="text-sm leading-snug font-normal">{t("attestation")}</Label>
          </div>
          <Button disabled={!attested || pending || gaps.length > 0} onClick={complete}><PenLineIcon aria-hidden />{t("complete")}</Button>
        </>
      ) : <p className="text-sm text-muted-foreground">{t("signerOnly")}</p>}
    </section>
  );
}

export function AbandonForm({ treatmentId }: { treatmentId: string }) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  return <ReasonForm summary={t("abandon")} hint={t("abandonHint")} confirm={t("confirmAbandon")} tone="outline" action={abandonEndoTreatmentAction.bind(null, treatmentId)} />;
}

export function EndoErrorForm({ treatmentId }: { treatmentId: string }) {
  const t = useTranslations("specialtyModules.dentistry.endo");
  return <ReasonForm summary={t("markError")} hint={t("inErrorHint")} confirm={t("confirmMarkError")} action={markEndoInErrorAction.bind(null, treatmentId)} />;
}
