"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { PlusIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { initialActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { endCoverageAction, saveCoverageAction } from "../actions";
import {
  BENEFICIARY_RELATIONS,
  COVERAGE_HOLDERS,
  COVERAGE_PAYERS,
  NAMED_PAYERS,
  type BeneficiaryRelation,
  type CoverageHolder,
  type CoveragePayer,
} from "../model";

export type CoverageRow = {
  coverageId: string; payer: CoveragePayer; payerName: string | null; insuredNumber: string | null; chifaCardNumber: string | null;
  holder: CoverageHolder; insuredName: string | null; beneficiaryRelation: BeneficiaryRelation | null; fullCoverage: boolean;
  fullCoverageUntil: string | null; validUntil: string | null; note: string | null; statusReason: string | null;
  recordedLabel: string; author: string;
};

function CoverageForm({ patientId, row, onClose }: { patientId: string; row: CoverageRow | null; onClose: () => void }) {
  const t = useTranslations("medicalRecord.coverage");
  const tc = useTranslations("medicalRecord");
  const [state, action] = useActionState(saveCoverageAction.bind(null, patientId, row?.coverageId ?? null), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  const v = state.values;
  const [payer, setPayer] = useState<CoveragePayer>((v?.payer as CoveragePayer) ?? row?.payer ?? "cnas");
  const [holder, setHolder] = useState<CoverageHolder>((v?.holder as CoverageHolder) ?? row?.holder ?? "self");
  const [full, setFull] = useState(v ? v.fullCoverage === "on" : row?.fullCoverage ?? false);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t("payer")} name="payer" value={payer} onChange={(event) => setPayer(event.target.value as CoveragePayer)} options={COVERAGE_PAYERS.map((x) => ({ value: x, label: t(`payers.${x}`) }))} />
        {NAMED_PAYERS.includes(payer) ? <TextField label={t("payerName")} name="payerName" required defaultValue={v?.payerName ?? row?.payerName ?? ""} /> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("insuredNumber")} name="insuredNumber" dir="ltr" autoComplete="off" optionalLabel defaultValue={v?.insuredNumber ?? row?.insuredNumber ?? ""} />
        <TextField label={t("chifaCardNumber")} name="chifaCardNumber" dir="ltr" autoComplete="off" optionalLabel defaultValue={v?.chifaCardNumber ?? row?.chifaCardNumber ?? ""} />
      </div>
      <SelectField label={t("holder")} name="holder" value={holder} onChange={(event) => setHolder(event.target.value as CoverageHolder)} options={COVERAGE_HOLDERS.map((x) => ({ value: x, label: t(`holders.${x}`) }))} />
      {holder === "beneficiary" ? <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("insuredName")} name="insuredName" required defaultValue={v?.insuredName ?? row?.insuredName ?? ""} />
        <SelectField label={t("relation")} name="beneficiaryRelation" required defaultValue={v?.beneficiaryRelation ?? row?.beneficiaryRelation ?? "spouse"} options={BENEFICIARY_RELATIONS.map((x) => ({ value: x, label: t(`relations.${x}`) }))} />
      </div> : null}
      <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
        <input type="checkbox" name="fullCoverage" checked={full} onChange={(event) => setFull(event.target.checked)} className="mt-0.5 size-4 accent-primary" />
        <span><span className="font-medium">{t("fullCoverage")}</span><span className="block text-xs text-muted-foreground">{t("fullCoverageHint")}</span></span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {full ? <TextField label={t("fullCoverageUntil")} name="fullCoverageUntil" type="date" optionalLabel defaultValue={v?.fullCoverageUntil ?? row?.fullCoverageUntil ?? ""} error={state.fieldErrors?.fullCoverageUntil} /> : null}
        <TextField label={t("validUntil")} name="validUntil" type="date" optionalLabel defaultValue={v?.validUntil ?? row?.validUntil ?? ""} error={state.fieldErrors?.validUntil} />
      </div>
      <TextAreaField label={tc("note")} name="note" optionalLabel rows={2} defaultValue={v?.note ?? row?.note ?? ""} />
      <p className="text-xs text-muted-foreground">{t("formatNotice")}</p>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>{tc("cancel")}</Button><SubmitButton>{row ? tc("saveCorrection") : t("record")}</SubmitButton></div>
    </form>
  );
}

function EndForm({ patientId, row, onClose }: { patientId: string; row: CoverageRow; onClose: () => void }) {
  const t = useTranslations("medicalRecord.coverage");
  const tc = useTranslations("medicalRecord");
  const [state, action] = useActionState(endCoverageAction.bind(null, patientId, row.coverageId), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextAreaField label={tc("reason")} name="reason" required rows={2} hint={t("endHint")} defaultValue={state.values?.reason} />
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>{tc("cancel")}</Button><SubmitButton>{t("end")}</SubmitButton></div>
    </form>
  );
}

export function CoverageView({ patientId, canWrite, today, active, ended }: { patientId: string; canWrite: boolean; today: string; active: CoverageRow[]; ended: CoverageRow[] }) {
  const t = useTranslations("medicalRecord.coverage");
  const tc = useTranslations("medicalRecord");
  const [dialog, setDialog] = useState<{ kind: "edit"; row: CoverageRow | null } | { kind: "end"; row: CoverageRow } | null>(null);
  const close = () => setDialog(null);
  const payerLabel = (row: CoverageRow) => (row.payerName ? `${t(`payers.${row.payer}`)} — ${row.payerName}` : t(`payers.${row.payer}`));
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="coverage-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="coverage-title" className="text-sm font-semibold">{t("title")}</h2>
        {canWrite ? <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "edit", row: null })}><PlusIcon aria-hidden />{t("add")}</Button> : null}
      </div>
      {active.length ? <ul className="divide-y">
        {active.map((row) => {
          const expired = row.validUntil !== null && row.validUntil < today;
          const fullExpired = row.fullCoverage && row.fullCoverageUntil !== null && row.fullCoverageUntil < today;
          return <li key={row.coverageId} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium"><bdi>{payerLabel(row)}</bdi>
                  {row.fullCoverage ? <Badge variant="outline" className={fullExpired ? "border-warning/60 text-warning-foreground" : undefined}>{fullExpired ? t("fullCoverageExpired") : t("fullCoverageBadge")}</Badge> : null}
                  {expired ? <Badge variant="outline" className="border-warning/60 text-warning-foreground">{t("expired")}</Badge> : null}
                </p>
                <dl className="mt-1.5 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <div><dt className="text-xs text-muted-foreground">{t("insuredNumber")}</dt><dd className="tabular-nums"><bdi dir="ltr">{row.insuredNumber ?? "—"}</bdi></dd></div>
                  <div><dt className="text-xs text-muted-foreground">{t("chifaCardNumber")}</dt><dd className="tabular-nums"><bdi dir="ltr">{row.chifaCardNumber ?? "—"}</bdi></dd></div>
                  <div><dt className="text-xs text-muted-foreground">{t("holder")}</dt><dd>{row.holder === "beneficiary" ? <>{t("holders.beneficiary")} · {row.beneficiaryRelation ? t(`relations.${row.beneficiaryRelation}`) : null} · <bdi>{row.insuredName}</bdi></> : t("holders.self")}</dd></div>
                  {row.fullCoverage && row.fullCoverageUntil ? <div><dt className="text-xs text-muted-foreground">{t("fullCoverageUntil")}</dt><dd className="tabular-nums">{formatDateOnly(row.fullCoverageUntil)}</dd></div> : null}
                  {row.validUntil ? <div><dt className="text-xs text-muted-foreground">{t("validUntil")}</dt><dd className="tabular-nums">{formatDateOnly(row.validUntil)}</dd></div> : null}
                </dl>
                {row.note ? <p className="mt-1.5 text-sm"><bdi>{row.note}</bdi></p> : null}
                <p className="mt-1 text-xs text-muted-foreground"><bdi>{row.recordedLabel}</bdi> · <bdi>{row.author}</bdi></p>
              </div>
              {canWrite ? <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "edit", row })}>{tc("correct")}</Button>
                <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "end", row })}>{t("end")}</Button>
              </div> : null}
            </div>
          </li>;
        })}
      </ul> : <p className="text-sm text-muted-foreground">{t("empty")}</p>}
      {ended.length ? <details className="mt-3 border-t pt-3">
        <summary className="cursor-pointer text-sm text-muted-foreground">{t("endedCount", { count: ended.length })}</summary>
        <ul className="mt-2 space-y-1.5 text-sm">{ended.map((row) => <li key={row.coverageId}><bdi>{payerLabel(row)}</bdi>{row.statusReason ? <span className="text-muted-foreground"> · <bdi>{row.statusReason}</bdi></span> : null}</li>)}</ul>
      </details> : null}
      <Dialog open={dialog !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{dialog?.kind === "end" ? t("endTitle") : dialog?.row ? t("correctTitle") : t("addTitle")}</DialogTitle>
            <DialogDescription>{t("dialogDescription")}</DialogDescription>
          </DialogHeader>
          {dialog?.kind === "edit" ? <CoverageForm patientId={patientId} row={dialog.row} onClose={close} /> : null}
          {dialog?.kind === "end" ? <EndForm patientId={patientId} row={dialog.row} onClose={close} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
