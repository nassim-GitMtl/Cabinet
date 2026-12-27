"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PenLineIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField, useErrorText } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { initialActionState } from "@/lib/action-state";
import { withTitle } from "@/lib/person-name";
import {
  createPerioChartAction, discardPerioDraftAction, markPerioInErrorAction, signPerioChartAction, updatePerioDraftAction,
} from "../actions/perio";
import { summarize, type PerioTooth } from "../perio";
import { PerioEditor, PerioFigures } from "./perio-chart";

type Provider = { id: string; displayName: string; title: string | null };
const providerOptions = (providers: Provider[]) => providers.map((p) => ({ value: p.id, label: withTitle(p.title, p.displayName) }));

export function NewPerioChartButton({ patientId, providers, defaultProviderId, today }: { patientId: string; providers: Provider[]; defaultProviderId?: string; today: string }) {
  const t = useTranslations("specialtyModules.dentistry.perio");
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(createPerioChartAction.bind(null, patientId), initialActionState);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}><PlusIcon aria-hidden />{t("new")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("new")}</DialogTitle>
            <DialogDescription>{t("newHint")}</DialogDescription>
          </DialogHeader>
          <form action={action} className="space-y-4" noValidate>
            <FormError error={state.error} />
            <TextField label={t("examinedOn")} name="examinedOn" type="date" max={today} required defaultValue={state.values?.examinedOn ?? today} error={state.fieldErrors?.examinedOn} />
            <SelectField label={t("provider")} name="providerId" required defaultValue={state.values?.providerId ?? defaultProviderId ?? providers[0]?.id} options={providerOptions(providers)} error={state.fieldErrors?.providerId} />
            <TextAreaField label={t("note")} name="note" optionalLabel rows={2} defaultValue={state.values?.note} error={state.fieldErrors?.note} />
            <SubmitButton className="w-full">{t("create")}</SubmitButton>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Draft workspace: live figures above the chart, updated as each tooth is saved. */
export function PerioDraftWorkspace({ chartId, teeth }: { chartId: string; teeth: PerioTooth[] }) {
  const [summary, setSummary] = useState(() => summarize(teeth));
  return (
    <div className="space-y-4">
      <PerioFigures summary={summary} />
      <PerioEditor chartId={chartId} initialTeeth={teeth} onSummary={setSummary} />
    </div>
  );
}

export function PerioDraftDetails({ chartId, examinedOn, providerId, note, providers, today }: {
  chartId: string; examinedOn: string; providerId: string; note: string | null; providers: Provider[]; today: string;
}) {
  const t = useTranslations("specialtyModules.dentistry.perio");
  const [state, action] = useActionState(updatePerioDraftAction.bind(null, chartId), initialActionState);
  return (
    <details className="rounded-xl border bg-card p-4">
      <summary className="cursor-pointer text-sm font-medium">{t("editDetails")}</summary>
      <form action={action} className="mt-3 grid gap-3 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2"><FormError error={state.error} /></div>
        <TextField label={t("examinedOn")} name="examinedOn" type="date" max={today} required defaultValue={state.values?.examinedOn ?? examinedOn} error={state.fieldErrors?.examinedOn} />
        <SelectField label={t("provider")} name="providerId" required defaultValue={state.values?.providerId ?? providerId} options={providerOptions(providers)} error={state.fieldErrors?.providerId} />
        <div className="sm:col-span-2"><TextAreaField label={t("note")} name="note" optionalLabel rows={2} defaultValue={state.values?.note ?? note ?? ""} error={state.fieldErrors?.note} /></div>
        <div className="sm:col-span-2 flex items-center gap-3">
          <SubmitButton size="sm" variant="outline">{t("saveDetails")}</SubmitButton>
          {state.ok ? <span className="text-xs text-success">{t("detailsSaved")}</span> : null}
        </div>
      </form>
    </details>
  );
}

/** Signing and discarding a draft. Signing needs the attestation and freezes the chart. */
export function PerioSignPanel({ chartId, canSign }: { chartId: string; canSign: boolean }) {
  const t = useTranslations("specialtyModules.dentistry.perio");
  const errorText = useErrorText();
  const router = useRouter();
  const [attested, setAttested] = useState(false);
  const [pending, start] = useTransition();
  const sign = () => start(async () => {
    const result = await signPerioChartAction(chartId, attested);
    if (result.error) toast.error(errorText(result.error));
    else { toast.success(t("signed")); router.refresh(); }
  });
  const discard = () => start(async () => {
    const result = await discardPerioDraftAction(chartId);
    if (result?.error) toast.error(errorText(result.error));
  });
  return (
    <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
      {canSign ? (
        <>
          <div className="flex items-start gap-3">
            <Checkbox id="perio-attest" checked={attested} onCheckedChange={(v) => setAttested(Boolean(v))} />
            <Label htmlFor="perio-attest" className="text-sm leading-snug font-normal">{t("attestation")}</Label>
          </div>
          <Button disabled={!attested || pending} onClick={sign}><PenLineIcon aria-hidden />{t("sign")}</Button>
        </>
      ) : <p className="text-sm text-muted-foreground">{t("signerOnly")}</p>}
      <Button variant="ghost" disabled={pending} onClick={discard}><Trash2Icon aria-hidden />{t("discard")}</Button>
    </div>
  );
}

export function PerioErrorForm({ chartId }: { chartId: string }) {
  const t = useTranslations("specialtyModules.dentistry.perio");
  const [state, action] = useActionState(markPerioInErrorAction.bind(null, chartId), initialActionState);
  return (
    <details className="rounded-xl border bg-card p-4">
      <summary className="cursor-pointer text-sm font-medium text-muted-foreground">{t("markError")}</summary>
      <form action={action} className="mt-3 space-y-3" noValidate>
        <FormError error={state.error} />
        <TextField label={t("errorReason")} name="reason" required error={state.fieldErrors?.reason} defaultValue={state.values?.reason} />
        <SubmitButton size="sm" variant="destructive">{t("confirmError")}</SubmitButton>
      </form>
    </details>
  );
}
