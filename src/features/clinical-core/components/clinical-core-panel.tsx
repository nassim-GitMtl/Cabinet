"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ActivityIcon, ClipboardListIcon, HeartPulseIcon, PlusIcon, RotateCcwIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { initialActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";
import {
  changeChronicCareAction,
  changeProblemStatusAction,
  recordProblemAction,
  recordVitalAction,
  startChronicCareAction,
} from "../actions";
import { CHRONIC_PROGRAMS, VITAL_KINDS, type ChronicProgram, type VitalKind } from "../model";

type Provider = { value: string; label: string };
type VitalRow = {
  id: string;
  kind: VitalKind;
  value: number;
  secondaryValue: number | null;
  unit: string;
  method: string | null;
  observedAt: string;
  observedLabel: string;
  provider: string;
  enteredBy: string | null;
};
type ProblemRow = {
  id: string;
  problemId: string;
  status: "active" | "resolved";
  role: "problem" | "primary" | "secondary";
  label: string;
  codeSystem: string | null;
  code: string | null;
  onsetDate: string | null;
  resolvedDate: string | null;
  recordedLabel: string;
  provider: string;
  author: string;
};
type CareRow = {
  id: string;
  carePlanId: string;
  program: ChronicProgram;
  customLabel: string | null;
  status: "active" | "paused" | "completed";
  nextReviewDate: string | null;
  goals: string | null;
  plan: string | null;
  recordedLabel: string;
  provider: string;
  author: string;
};

const unitOptions: Record<VitalKind, string[]> = {
  blood_pressure: ["mmHg"], heart_rate: ["bpm"], temperature: ["°C"], weight: ["kg"], height: ["cm"],
  head_circumference: ["cm"], oxygen_saturation: ["%"], respiratory_rate: ["/min"],
  capillary_glucose: ["mmol/L", "mg/dL"], pain_score: ["/10"],
};

function valueLabel(row: Pick<VitalRow, "value" | "secondaryValue" | "unit">) {
  const value = row.secondaryValue === null ? `${row.value}` : `${row.value}/${row.secondaryValue}`;
  return `${value} ${row.unit}`;
}

function VitalTrend({ rows, kind }: { rows: VitalRow[]; kind: VitalKind }) {
  const t = useTranslations("clinicalCore");
  const series = rows.filter((row) => row.kind === kind).slice(0, 12).reverse();
  if (series.length < 2) return <p className="text-sm text-muted-foreground">{t("vitals.trendPending")}</p>;
  const values = series.map((row) => row.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((value, index) => `${8 + (index * 284) / Math.max(values.length - 1, 1)},${70 - ((value - min) / range) * 52}`).join(" ");
  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-2">
      <svg viewBox="0 0 300 78" className="h-20 w-full" role="img" aria-label={t("vitals.trendLabel", { kind: t(`vitals.kinds.${kind}`) })}>
        <line x1="8" y1="70" x2="292" y2="70" className="stroke-border" />
        <polyline points={points} fill="none" className="stroke-primary" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {values.map((value, index) => {
          const x = 8 + (index * 284) / Math.max(values.length - 1, 1);
          const y = 70 - ((value - min) / range) * 52;
          return <circle key={`${series[index]!.id}-${value}`} cx={x} cy={y} r="3" className="fill-card stroke-primary" strokeWidth="2" />;
        })}
      </svg>
      <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{series[0]!.observedLabel}</span><span>{series.at(-1)!.observedLabel}</span>
      </div>
    </div>
  );
}

function VitalDialog({ patientId, appointmentId, providers, defaultProvider, today, currentTime, onClose }: { patientId: string; appointmentId: string | null; providers: Provider[]; defaultProvider: string; today: string; currentTime: string; onClose: () => void }) {
  const t = useTranslations("clinicalCore");
  const [kind, setKind] = useState<VitalKind>("blood_pressure");
  const [state, action] = useActionState(recordVitalAction.bind(null, patientId), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="appointmentId" value={appointmentId ?? ""} />
      <FormError error={state.error} />
      <SelectField label={t("vitals.kind")} name="kind" value={kind} onChange={(event) => setKind(event.target.value as VitalKind)} options={VITAL_KINDS.map((item) => ({ value: item, label: t(`vitals.kinds.${item}`) }))} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={kind === "blood_pressure" ? t("vitals.systolic") : t("vitals.value")} name="value" inputMode="decimal" required defaultValue={state.values?.value} />
        {kind === "blood_pressure" ? <TextField label={t("vitals.diastolic")} name="secondaryValue" inputMode="numeric" required defaultValue={state.values?.secondaryValue} /> : null}
        <SelectField label={t("vitals.unit")} name="unit" defaultValue={state.values?.unit ?? unitOptions[kind][0]} options={unitOptions[kind].map((unit) => ({ value: unit, label: unit }))} />
        <TextField label={t("vitals.method")} name="method" optionalLabel defaultValue={state.values?.method} />
        <TextField label={t("vitals.date")} name="observedDate" type="date" max={today} required defaultValue={state.values?.observedDate ?? today} />
        <TextField label={t("vitals.time")} name="observedTime" type="time" required defaultValue={state.values?.observedTime ?? currentTime} />
      </div>
      <SelectField label={t("provider")} name="providerId" defaultValue={state.values?.providerId ?? defaultProvider} options={providers} required />
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button><SubmitButton>{t("vitals.record")}</SubmitButton></div>
    </form>
  );
}

function ProblemDialog({ patientId, appointmentId, providers, defaultProvider, today, onClose }: { patientId: string; appointmentId: string | null; providers: Provider[]; defaultProvider: string; today: string; onClose: () => void }) {
  const t = useTranslations("clinicalCore");
  const [state, action] = useActionState(recordProblemAction.bind(null, patientId), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="appointmentId" value={appointmentId ?? ""} />
      <FormError error={state.error} />
      <TextField label={t("problems.label")} name="label" required defaultValue={state.values?.label} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t("problems.role")} name="diagnosisRole" defaultValue={state.values?.diagnosisRole ?? "problem"} options={(["problem", "primary", "secondary"] as const).map((role) => ({ value: role, label: t(`problems.roles.${role}`) }))} />
        <TextField label={t("problems.onsetDate")} name="onsetDate" type="date" max={today} optionalLabel defaultValue={state.values?.onsetDate} error={state.fieldErrors?.onsetDate} />
      </div>
      <TextAreaField label={t("problems.note")} name="note" optionalLabel rows={3} defaultValue={state.values?.note} />
      <p className="text-xs text-muted-foreground">{t("problems.icdPending")}</p>
      <SelectField label={t("provider")} name="providerId" defaultValue={state.values?.providerId ?? defaultProvider} options={providers} required />
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button><SubmitButton>{t("problems.record")}</SubmitButton></div>
    </form>
  );
}

function CareDialog({ patientId, providers, defaultProvider, onClose }: { patientId: string; providers: Provider[]; defaultProvider: string; onClose: () => void }) {
  const t = useTranslations("clinicalCore");
  const [program, setProgram] = useState<ChronicProgram>("hypertension");
  const [state, action] = useActionState(startChronicCareAction.bind(null, patientId), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <SelectField label={t("chronic.program")} name="program" value={program} onChange={(event) => setProgram(event.target.value as ChronicProgram)} options={CHRONIC_PROGRAMS.map((item) => ({ value: item, label: t(`chronic.programs.${item}`) }))} />
      {program === "other" ? <TextField label={t("chronic.customLabel")} name="customLabel" required defaultValue={state.values?.customLabel} /> : null}
      <TextField label={t("chronic.nextReview")} name="nextReviewDate" type="date" optionalLabel defaultValue={state.values?.nextReviewDate} error={state.fieldErrors?.nextReviewDate} />
      <TextAreaField label={t("chronic.goals")} name="goals" optionalLabel rows={2} defaultValue={state.values?.goals} />
      <TextAreaField label={t("chronic.plan")} name="plan" optionalLabel rows={3} defaultValue={state.values?.plan} />
      <p className="text-xs text-muted-foreground">{t("chronic.clinicianDates")}</p>
      <SelectField label={t("provider")} name="providerId" defaultValue={state.values?.providerId ?? defaultProvider} options={providers} required />
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button><SubmitButton>{t("chronic.start")}</SubmitButton></div>
    </form>
  );
}

function CareUpdateDialog({ patientId, row, providers, defaultProvider, onClose }: { patientId: string; row: CareRow; providers: Provider[]; defaultProvider: string; onClose: () => void }) {
  const t = useTranslations("clinicalCore");
  const [state, action] = useActionState(changeChronicCareAction.bind(null, row.carePlanId, patientId), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <SelectField label={t("chronic.statusLabel")} name="status" defaultValue={state.values?.status ?? row.status} options={(["active", "paused", "completed"] as const).map((status) => ({ value: status, label: t(`chronic.status.${status}`) }))} />
      <TextField label={t("chronic.nextReview")} name="nextReviewDate" type="date" optionalLabel defaultValue={state.values?.nextReviewDate ?? row.nextReviewDate ?? ""} error={state.fieldErrors?.nextReviewDate} />
      <TextAreaField label={t("chronic.goals")} name="goals" optionalLabel rows={2} defaultValue={state.values?.goals ?? row.goals ?? ""} />
      <TextAreaField label={t("chronic.plan")} name="plan" optionalLabel rows={3} defaultValue={state.values?.plan ?? row.plan ?? ""} />
      <SelectField label={t("provider")} name="providerId" defaultValue={state.values?.providerId ?? defaultProvider} options={providers} required />
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button><SubmitButton>{t("save")}</SubmitButton></div>
    </form>
  );
}

export function ClinicalCorePanel({ patientId, appointmentId = null, canWrite, providers, currentProviderId, showChronicCare, today, currentTime, vitals, problems, carePlans, bmi }: {
  patientId: string;
  /** Set in the visit cockpit: records join that appointment's encounter. */
  appointmentId?: string | null;
  canWrite: boolean;
  providers: Provider[];
  /** The signed-in member, preselected when they are a practitioner. */
  currentProviderId: string;
  /** Chronic follow-up programmes belong to medical practice; a dental-only clinic does not see them. */
  showChronicCare: boolean;
  today: string;
  currentTime: string;
  vitals: VitalRow[];
  problems: ProblemRow[];
  carePlans: CareRow[];
  bmi: number | null;
}) {
  const t = useTranslations("clinicalCore");
  const [dialog, setDialog] = useState<"vital" | "problem" | "care" | null>(null);
  const [editingCare, setEditingCare] = useState<CareRow | null>(null);
  const availableKinds = useMemo(() => [...new Set(vitals.map((row) => row.kind))], [vitals]);
  const [trendKind, setTrendKind] = useState<VitalKind>(availableKinds[0] ?? "blood_pressure");
  const activeProblems = problems.filter((row) => row.status === "active");
  const visibleCare = carePlans.filter((row) => row.status !== "completed");
  const defaultProvider = providers.find((p) => p.value === currentProviderId)?.value ?? providers[0]?.value ?? "";

  return (
    <section className="@container overflow-hidden rounded-xl border bg-card" aria-labelledby="clinical-core-title">
      <header className="border-b px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="clinical-core-title" className="flex items-center gap-2 font-semibold"><HeartPulseIcon className="size-4 text-muted-foreground" aria-hidden />{t("title")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
          </div>
          {canWrite ? <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setDialog("vital")}><PlusIcon aria-hidden />{t("vitals.add")}</Button>
            <Button size="sm" variant="outline" onClick={() => setDialog("problem")}><PlusIcon aria-hidden />{t("problems.add")}</Button>
            {showChronicCare ? <Button size="sm" variant="outline" onClick={() => setDialog("care")}><PlusIcon aria-hidden />{t("chronic.add")}</Button> : null}
          </div> : null}
        </div>
      </header>

      <div className={cn("grid divide-y", showChronicCare ? "@4xl:grid-cols-3 @4xl:divide-x @4xl:divide-y-0 rtl:@4xl:divide-x-reverse" : "@xl:grid-cols-2 @xl:divide-x @xl:divide-y-0 rtl:@xl:divide-x-reverse")}>
        <div className="min-w-0 p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold"><ActivityIcon className="size-4" aria-hidden />{t("vitals.title")}</h3>{bmi !== null ? <span className="text-xs text-muted-foreground tabular-nums">{t("vitals.bmi", { value: bmi })}</span> : null}</div>
          {availableKinds.length ? <>
            <SelectField hideLabel label={t("vitals.trendKind")} name="trendKind" value={trendKind} onChange={(event) => setTrendKind(event.target.value as VitalKind)} options={availableKinds.map((kind) => ({ value: kind, label: t(`vitals.kinds.${kind}`) }))} />
            <div className="mt-3"><VitalTrend rows={vitals} kind={trendKind} /></div>
            <ul className="mt-3 divide-y">
              {vitals.slice(0, 4).map((row) => <li key={row.id} className="py-2 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2"><span className="text-sm">{t(`vitals.kinds.${row.kind}`)}</span><strong className="font-medium tabular-nums"><bdi dir="ltr">{valueLabel(row)}</bdi></strong></div>
                <p className="text-xs text-muted-foreground"><bdi>{row.observedLabel}</bdi> · <bdi>{row.provider}</bdi>{row.enteredBy ? <> · {t("enteredBy", { name: row.enteredBy })}</> : null}</p>
              </li>)}
            </ul>
          </> : <p className="text-sm text-muted-foreground">{t("vitals.empty")}</p>}
        </div>

        <div className="min-w-0 p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold"><ClipboardListIcon className="size-4" aria-hidden />{t("problems.title")}</h3><span className="text-xs text-muted-foreground tabular-nums">{activeProblems.length}</span></div>
          {activeProblems.length ? <ul className="divide-y">
            {activeProblems.map((row) => <li key={row.problemId} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-medium" dir="auto">{row.label}</p><p className="text-xs text-muted-foreground">{t(`problems.roles.${row.role}`)}{row.onsetDate ? ` · ${t("problems.since", { date: formatDateOnly(row.onsetDate) })}` : ""}</p></div>
              {canWrite && defaultProvider ? <form action={changeProblemStatusAction.bind(null, row.problemId, patientId, "resolved", defaultProvider)}><Button size="sm" variant="ghost">{t("problems.resolve")}</Button></form> : null}</div>
              <p className="mt-1 text-xs text-muted-foreground"><bdi>{row.recordedLabel}</bdi> · <bdi>{row.provider}</bdi></p>
            </li>)}
          </ul> : <p className="text-sm text-muted-foreground">{t("problems.empty")}</p>}
          {problems.some((row) => row.status === "resolved") ? <details className="mt-3 border-t pt-3"><summary className="cursor-pointer text-sm text-muted-foreground">{t("problems.resolved", { count: problems.filter((row) => row.status === "resolved").length })}</summary><ul className="mt-2 space-y-2">{problems.filter((row) => row.status === "resolved").map((row) => <li key={row.problemId} className="flex items-center justify-between gap-2 text-sm"><span dir="auto">{row.label}</span>{canWrite && defaultProvider ? <form action={changeProblemStatusAction.bind(null, row.problemId, patientId, "active", defaultProvider)}><Button size="sm" variant="ghost"><RotateCcwIcon aria-hidden />{t("problems.reopen")}</Button></form> : null}</li>)}</ul></details> : null}
        </div>

        {showChronicCare ? <div className="min-w-0 p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{t("chronic.title")}</h3><span className="text-xs text-muted-foreground tabular-nums">{visibleCare.length}</span></div>
          {visibleCare.length ? <ul className="divide-y">
            {visibleCare.map((row) => {
              const overdue = row.status === "active" && row.nextReviewDate !== null && row.nextReviewDate < today;
              return <li key={row.carePlanId} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-medium" dir="auto">{row.program === "other" ? row.customLabel : t(`chronic.programs.${row.program}`)}</p><div className="mt-1 flex flex-wrap gap-1.5"><Badge variant="outline" className={cn(overdue && "border-warning/60 text-warning-foreground")}>{overdue ? t("chronic.overdue") : t(`chronic.status.${row.status}`)}</Badge>{row.nextReviewDate ? <span className="text-xs text-muted-foreground tabular-nums">{t("chronic.reviewOn", { date: formatDateOnly(row.nextReviewDate) })}</span> : null}</div></div>{canWrite ? <Button size="sm" variant="ghost" onClick={() => setEditingCare(row)}>{t("chronic.update")}</Button> : null}</div>
                {row.goals ? <p className="mt-2 text-sm" dir="auto">{row.goals}</p> : null}
                <p className="mt-1 text-xs text-muted-foreground"><bdi>{row.recordedLabel}</bdi> · <bdi>{row.provider}</bdi></p>
              </li>;
            })}
          </ul> : <p className="text-sm text-muted-foreground">{t("chronic.empty")}</p>}
        </div> : null}
      </div>

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{dialog === "vital" ? t("vitals.dialogTitle") : dialog === "problem" ? t("problems.dialogTitle") : t("chronic.dialogTitle")}</DialogTitle><DialogDescription>{dialog === "vital" ? t("vitals.dialogDescription") : dialog === "problem" ? t("problems.dialogDescription") : t("chronic.dialogDescription")}</DialogDescription></DialogHeader>{dialog === "vital" ? <VitalDialog patientId={patientId} appointmentId={appointmentId} providers={providers} defaultProvider={defaultProvider} today={today} currentTime={currentTime} onClose={() => setDialog(null)} /> : dialog === "problem" ? <ProblemDialog patientId={patientId} appointmentId={appointmentId} providers={providers} defaultProvider={defaultProvider} today={today} onClose={() => setDialog(null)} /> : dialog === "care" ? <CareDialog patientId={patientId} providers={providers} defaultProvider={defaultProvider} onClose={() => setDialog(null)} /> : null}</DialogContent></Dialog>
      <Dialog open={editingCare !== null} onOpenChange={(open) => !open && setEditingCare(null)}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{t("chronic.updateTitle")}</DialogTitle><DialogDescription>{t("chronic.updateDescription")}</DialogDescription></DialogHeader>{editingCare ? <CareUpdateDialog patientId={patientId} row={editingCare} providers={providers} defaultProvider={defaultProvider} onClose={() => setEditingCare(null)} /> : null}</DialogContent></Dialog>
    </section>
  );
}
