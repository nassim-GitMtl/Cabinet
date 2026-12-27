"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2Icon, CircleAlertIcon, LinkIcon, PlusIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { initialActionState } from "@/lib/action-state";
import { cn } from "@/lib/utils";
import type { ServiceSnapshot } from "@/server/db/schema";
import { createOdontogramFindingAction, changeOdontogramFindingStatusAction, setDentitionAction } from "../actions/odontogram";
import { DENTITIONS, isPrimaryTooth, PERMANENT_QUADRANTS, PRIMARY_QUADRANTS, teethOf, type DentitionChoice } from "../dentition";
import { FINDING_KINDS, PRIMARY_ONLY_KINDS } from "../schemas/odontogram";
import { SURFACES } from "@/features/procedures/schemas";
import { withTitle } from "@/lib/person-name";
import { useErrorText } from "@/components/form";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

type Finding = {
  id: string; toothNumber: string; surfaces: string[]; kind: typeof FINDING_KINDS[number];
  status: "active" | "resolved" | "entered_in_error"; note: string | null; observedOn: string;
  providerName: string; providerTitle: string | null; treatmentPlanItemId: string | null;
  performedProcedureId: string | null;
};
type LinkOption = { id: string; toothNumber: string | null; serviceSnapshot: ServiceSnapshot };
type PlanOption = LinkOption & { planTitle: string; planStatus: string };
type ProcedureOption = LinkOption & { serviceDate: string };


const KIND_TONE: Record<typeof FINDING_KINDS[number], string> = {
  caries: "border-destructive/60 bg-destructive/10 text-destructive",
  existing_filling: "border-blue-500/50 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  crown: "border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  bridge: "border-orange-500/60 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  missing: "border-muted-foreground/40 bg-muted text-muted-foreground line-through",
  implant: "border-teal-500/60 bg-teal-500/10 text-teal-700 dark:text-teal-300",
  root_canal: "border-violet-500/60 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  fracture: "border-rose-500/60 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  mobility: "border-yellow-500/60 bg-yellow-500/10 text-yellow-800 dark:text-yellow-200",
  other: "border-slate-500/50 bg-slate-500/10 text-slate-700 dark:text-slate-300",
  unerupted: "border-dashed border-muted-foreground/50 bg-background text-muted-foreground",
  erupting: "border-sky-500/60 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  exfoliated: "border-muted-foreground/40 bg-muted text-muted-foreground line-through",
};

/** Permanent / mixed / primary switch. Practitioners change it for the patient; others see the current chart. */
function DentitionSwitch({ patientId, dentition, canWrite }: { patientId: string; dentition: DentitionChoice; canWrite: boolean }) {
  const t = useTranslations("specialtyModules.dentistry.odontogram.dentition");
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, start] = useTransition();
  const hint = dentition.source === "practitioner" ? t("practitioner") : dentition.source === "age" ? t("fromAge", { age: dentition.age ?? 0 }) : t("unknownAge");
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
    <div role="group" aria-label={t("label")} className="inline-flex rounded-lg border bg-muted/40 p-1">
      {DENTITIONS.map((value) => <button
        key={value}
        type="button"
        disabled={!canWrite || pending}
        aria-pressed={dentition.value === value}
        onClick={() => value !== dentition.value && start(async () => {
          const result = await setDentitionAction(patientId, value);
          if (result.error) toast.error(errorText(result.error));
          else router.refresh();
        })}
        className={cn("rounded-md px-3 py-1.5 text-sm transition-colors disabled:cursor-default", dentition.value === value ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground enabled:hover:text-foreground")}
      >{t(value)}</button>)}
    </div>
    <p className="text-xs text-muted-foreground">{hint}</p>
  </div>;
}

function FindingStatusActions({ findingId }: { findingId: string }) {
  const t = useTranslations("specialtyModules.dentistry.odontogram");
  const [resolved, resolveAction] = useActionState(changeOdontogramFindingStatusAction.bind(null, findingId), initialActionState);
  const [error, errorAction] = useActionState(changeOdontogramFindingStatusAction.bind(null, findingId), initialActionState);
  return <details className="mt-3 border-t pt-3">
    <summary className="cursor-pointer text-xs font-medium text-primary">{t("closeFinding")}</summary>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <form action={resolveAction} className="space-y-2"><input type="hidden" name="status" value="resolved" /><FormError error={resolved.error} /><TextField label={t("resolutionNote")} name="reason" required error={resolved.fieldErrors?.reason} /><SubmitButton size="sm" variant="outline"><CheckCircle2Icon />{t("resolve")}</SubmitButton></form>
      <form action={errorAction} className="space-y-2"><input type="hidden" name="status" value="entered_in_error" /><FormError error={error.error} /><TextField label={t("errorReason")} name="reason" required error={error.fieldErrors?.reason} /><SubmitButton size="sm" variant="destructive"><CircleAlertIcon />{t("enterInError")}</SubmitButton></form>
    </div>
  </details>;
}

export function OdontogramPanel({ patientId, findings, providers, planItems, procedures, canWrite, today, dentition }: {
  patientId: string; findings: Finding[]; providers: { id: string; displayName: string; title: string | null }[];
  planItems: PlanOption[]; procedures: ProcedureOption[]; canWrite: boolean; today: string; dentition: DentitionChoice;
}) {
  const t = useTranslations("specialtyModules.dentistry.odontogram");
  const procedureT = useTranslations("procedures");
  const locale = useLocale();
  const visibleTeeth = useMemo(() => new Set(teethOf(dentition.value)), [dentition.value]);
  const firstTooth = findings.find((f) => f.status === "active" && visibleTeeth.has(f.toothNumber))?.toothNumber ?? (dentition.value === "primary" ? "51" : "11");
  const [chosenTooth, setSelectedTooth] = useState(firstTooth);
  // A chart change can hide the selected tooth: fall back to the first one shown.
  const selectedTooth = visibleTeeth.has(chosenTooth) ? chosenTooth : firstTooth;
  const [surfaces, setSurfaces] = useState<string[]>([]);
  const [state, action] = useActionState(createOdontogramFindingAction.bind(null, patientId), initialActionState);
  const activeByTooth = useMemo(() => {
    const map = new Map<string, Finding[]>();
    findings.filter((finding) => finding.status === "active").forEach((finding) => map.set(finding.toothNumber, [...(map.get(finding.toothNumber) ?? []), finding]));
    return map;
  }, [findings]);
  const selectedFindings = findings.filter((finding) => finding.toothNumber === selectedTooth);
  const serviceName = (snapshot: ServiceSnapshot) => snapshot.name[locale as "fr"] ?? snapshot.name.fr;
  const hiddenTeeth = [...activeByTooth.keys()].filter((tooth) => !visibleTeeth.has(tooth)).sort();
  const kinds = FINDING_KINDS.filter((kind) => isPrimaryTooth(selectedTooth) || !PRIMARY_ONLY_KINDS.includes(kind));
  const toothButton = (tooth: string) => {
    const active = activeByTooth.get(tooth) ?? [];
    const first = active[0];
    const primary = isPrimaryTooth(tooth);
    return <Button key={tooth} type="button" variant="outline" className={cn("relative min-w-0 px-0 tabular", primary ? "h-10 rounded-full text-xs" : "h-12", selectedTooth === tooth && "ring-2 ring-primary", first && KIND_TONE[first.kind])} onClick={() => setSelectedTooth(tooth)} aria-label={t("toothLabel", { tooth, count: active.length })} aria-pressed={selectedTooth === tooth}>
      {tooth}{active.length > 1 ? <span className="absolute -end-1 -top-1 grid size-4 place-items-center rounded-full bg-foreground text-[9px] text-background">{active.length}</span> : null}
    </Button>;
  };
  // In the mixed chart the primary teeth sit under the permanent teeth that replace them (positions 1–5 from the midline).
  const primaryRow = (teeth: readonly string[], side: "right" | "left") => dentition.value === "mixed"
    ? <div className="grid grid-cols-8 gap-1">{side === "right" ? <span className="col-span-3" aria-hidden /> : null}{teeth.map(toothButton)}</div>
    : <div className="grid grid-cols-5 gap-1">{teeth.map(toothButton)}</div>;
  const permanentRow = (teeth: readonly string[]) => <div className="grid grid-cols-8 gap-1">{teeth.map(toothButton)}</div>;
  const showPermanent = dentition.value !== "primary";
  const showPrimary = dentition.value !== "permanent";

  return <section className="space-y-4" aria-labelledby="odontogram-heading">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="odontogram-heading" className="text-lg font-semibold">{t("title")}</h2><p className="text-sm text-muted-foreground">{t("subtitle")}</p></div>{canWrite ? <Badge variant="outline">{t("immutableHint")}</Badge> : null}</div>
    <DentitionSwitch patientId={patientId} dentition={dentition} canWrite={canWrite} />
    <div className="rounded-2xl border bg-card p-3 sm:p-5" dir="ltr">
      <div className="grid gap-x-3 gap-y-1 sm:grid-cols-2">
        <div className="space-y-1">{showPermanent ? permanentRow(PERMANENT_QUADRANTS.upperRight) : null}{showPrimary ? primaryRow(PRIMARY_QUADRANTS.upperRight, "right") : null}</div>
        <div className="space-y-1">{showPermanent ? permanentRow(PERMANENT_QUADRANTS.upperLeft) : null}{showPrimary ? primaryRow(PRIMARY_QUADRANTS.upperLeft, "left") : null}</div>
        <div className="mt-2 space-y-1 border-t pt-2">{showPrimary ? primaryRow(PRIMARY_QUADRANTS.lowerRight, "right") : null}{showPermanent ? permanentRow(PERMANENT_QUADRANTS.lowerRight) : null}</div>
        <div className="mt-2 space-y-1 border-t pt-2 max-sm:mt-1 max-sm:border-t-0 max-sm:pt-0">{showPrimary ? primaryRow(PRIMARY_QUADRANTS.lowerLeft, "left") : null}{showPermanent ? permanentRow(PERMANENT_QUADRANTS.lowerLeft) : null}</div>
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground" dir="auto">{t("chartHint")}</p>
    </div>
    {hiddenTeeth.length ? <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning-foreground">{t("hiddenFindings", { count: hiddenTeeth.length })} <bdi dir="ltr" className="font-medium tabular">{hiddenTeeth.join(" · ")}</bdi></p> : null}

    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-3">
        <h3 className="font-semibold">{t("selectedTooth", { tooth: selectedTooth })}</h3>
        {selectedFindings.length ? selectedFindings.map((finding) => <article key={finding.id} className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><div className="flex flex-wrap items-center gap-2"><Badge className={KIND_TONE[finding.kind]} variant="outline">{t(`kinds.${finding.kind}`)}</Badge><Badge variant="secondary">{t(`status.${finding.status}`)}</Badge></div><p className="mt-1 text-xs text-muted-foreground">{finding.observedOn} · <bdi>{withTitle(finding.providerTitle, finding.providerName)}</bdi></p></div>{finding.surfaces.length ? <span className="text-xs text-muted-foreground">{finding.surfaces.map((surface) => procedureT(`surfaces.${surface as "mesial"}`)).join(" · ")}</span> : null}</div>
          {finding.note ? <p className="mt-3 whitespace-pre-line text-sm" dir="auto"><bdi>{finding.note}</bdi></p> : null}
          {finding.treatmentPlanItemId || finding.performedProcedureId ? <p className="mt-3 flex items-center gap-1 text-xs text-primary"><LinkIcon className="size-3" />{finding.performedProcedureId ? t("linkedCompleted") : t("linkedPlanned")}</p> : null}
          {finding.status === "active" && canWrite ? <FindingStatusActions findingId={finding.id} /> : null}
        </article>) : <div className="rounded-xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">{t("noFindingForTooth")}</div>}
      </div>

      {canWrite ? <details className="h-fit rounded-xl border bg-card p-4" open={findings.length === 0}>
        <summary className="cursor-pointer font-semibold"><span className="inline-flex items-center gap-2"><PlusIcon className="size-4 text-primary" />{t("addFinding")}</span></summary>
        <form action={action} className="mt-4 space-y-3" noValidate>
          <FormError error={state.error} /><input type="hidden" name="toothNumber" value={selectedTooth} /><input type="hidden" name="surfaces" value={surfaces.join(",")} />
          <p className="rounded-lg bg-primary/5 p-2 text-center font-semibold tabular">{t("tooth")} {selectedTooth}</p>
          <SelectField label={t("kind")} name="kind" required defaultValue={state.values?.kind ?? "caries"} options={kinds.map((kind) => ({ value: kind, label: t(`kinds.${kind}`) }))} error={state.fieldErrors?.kind} />
          <div><Label>{t("surfaces")}</Label><div className="mt-2 flex flex-wrap gap-1.5">{SURFACES.map((surface) => <Button key={surface} type="button" size="sm" variant={surfaces.includes(surface) ? "secondary" : "outline"} aria-pressed={surfaces.includes(surface)} onClick={() => setSurfaces((current) => current.includes(surface) ? current.filter((item) => item !== surface) : [...current, surface])}>{procedureT(`surfaces.${surface}`)}</Button>)}</div></div>
          <TextField label={t("observedOn")} name="observedOn" type="date" required defaultValue={state.values?.observedOn ?? today} error={state.fieldErrors?.observedOn} />
          <SelectField label={t("provider")} name="providerId" required defaultValue={state.values?.providerId ?? providers[0]?.id} options={providers.map((provider) => ({ value: provider.id, label: withTitle(provider.title, provider.displayName) }))} error={state.fieldErrors?.providerId} />
          <TextAreaField label={t("note")} name="note" optionalLabel rows={3} defaultValue={state.values?.note} error={state.fieldErrors?.note} />
          <SelectField label={t("plannedLink")} name="treatmentPlanItemId" optionalLabel placeholder={t("noLink")} defaultValue={state.values?.treatmentPlanItemId ?? ""} options={planItems.filter((item) => item.toothNumber === selectedTooth).map((item) => ({ value: item.id, label: `${item.planTitle} · ${serviceName(item.serviceSnapshot)}` }))} error={state.fieldErrors?.treatmentPlanItemId} />
          <SelectField label={t("completedLink")} name="performedProcedureId" optionalLabel placeholder={t("noLink")} defaultValue={state.values?.performedProcedureId ?? ""} options={procedures.filter((item) => item.toothNumber === selectedTooth).map((item) => ({ value: item.id, label: `${item.serviceDate} · ${serviceName(item.serviceSnapshot)}` }))} error={state.fieldErrors?.performedProcedureId} />
          <SubmitButton className="w-full">{t("saveFinding")}</SubmitButton>
          {state.ok ? <p className="text-xs font-medium text-success">{t("saved")}</p> : null}
        </form>
      </details> : null}
    </div>
  </section>;
}
