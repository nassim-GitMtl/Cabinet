"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDownIcon, ArrowUpIcon, CircleAlertIcon, PlusIcon, XIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { initialActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { saveResultAction } from "../actions";
import {
  ANALYTES,
  computeFlag,
  DIAGNOSTIC_KINDS,
  formatResultNumber,
  LAB_PANELS,
  parseNumber,
  type AnalyteCode,
  type DiagnosticKind,
  type LabPanel,
  type ResultFlag,
} from "../model";
import type { OrderRow, ResultRow } from "../server";

export type ResultFormSupport = {
  performers: { id: string; name: string; kind: string }[];
  files: { id: string; label: string; date: string }[] | null;
};

type Row = { analyteCode: string | null; analyte: string; value: string; unit: string; refLow: string; refHigh: string; refText: string; abnormal: boolean };
const emptyRow = (): Row => ({ analyteCode: null, analyte: "", value: "", unit: "", refLow: "", refHigh: "", refText: "", abnormal: false });
const TYPED = "__typed";
const PERFORMER_KINDS: Record<DiagnosticKind, string[]> = { laboratory: ["laboratory", "hospital", "other"], imaging: ["imaging_centre", "hospital", "other"] };

/** Live mark while typing, the same rule the server applies. */
export function rowFlag(row: Pick<Row, "value" | "refLow" | "refHigh" | "abnormal">): ResultFlag | null {
  const value = parseNumber(row.value);
  if (value === null || Number.isNaN(value)) return row.value.trim() && row.abnormal ? "abnormal" : null;
  const low = parseNumber(row.refLow);
  const high = parseNumber(row.refHigh);
  return computeFlag(value, low === null || Number.isNaN(low) ? null : low, high === null || Number.isNaN(high) ? null : high);
}

/** Arrow and word; `labelClassName` can hide the word visually (kept for screen readers) where space is short. */
export function FlagMark({ flag, className, labelClassName }: { flag: ResultFlag | null; className?: string; labelClassName?: string }) {
  const t = useTranslations("diagnostics");
  if (!flag) return null;
  const Icon = flag === "low" ? ArrowDownIcon : flag === "high" ? ArrowUpIcon : CircleAlertIcon;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium text-amber-700 dark:text-amber-400", className)} title={t(`flags.${flag}`)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className={labelClassName}>{t(`flags.${flag}`)}</span>
    </span>
  );
}

export function ResultForm({ patientId, result, order, orders, support, today, onClose }: {
  patientId: string;
  /** The result being corrected, if any. */
  result: ResultRow | null;
  /** The order being answered, when opened from it. */
  order: OrderRow | null;
  orders: OrderRow[];
  support: ResultFormSupport;
  today: string;
  onClose: () => void;
}) {
  const t = useTranslations("diagnostics");
  const ta = useTranslations("diagnostics.analytes");
  const locale = useLocale();
  const [state, action] = useActionState(saveResultAction.bind(null, patientId, result?.resultId ?? null), initialActionState);
  const [kind, setKind] = useState<DiagnosticKind>(result?.kind ?? order?.kind ?? "laboratory");
  const [orderId, setOrderId] = useState(result?.prescriptionId ?? order?.id ?? "");
  const linked = orders.find((o) => o.id === orderId) ?? null;
  const [title, setTitle] = useState(result?.title ?? (order ? order.lines.join(", ").slice(0, 160) : ""));
  const [performerId, setPerformerId] = useState(result ? (result.performerId ?? (result.performerName ? TYPED : "")) : "");
  const [rows, setRows] = useState<Row[]>(() =>
    result?.values.length
      ? result.values.map((v) => ({
          analyteCode: v.analyteCode,
          analyte: v.analyte,
          value: v.valueNumeric !== null ? formatResultNumber(v.valueNumeric, locale) : v.valueText ?? "",
          unit: v.unit ?? "",
          refLow: v.refLow !== null ? formatResultNumber(v.refLow, locale) : "",
          refHigh: v.refHigh !== null ? formatResultNumber(v.refHigh, locale) : "",
          refText: v.refText ?? "",
          abnormal: v.flag === "abnormal",
        }))
      : kind === "laboratory" ? [emptyRow()] : [],
  );
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);

  const openOrders = orders.filter((o) => o.kind === kind && o.status !== "cancelled" && o.status !== "closed");
  const performers = support.performers.filter((p) => PERFORMER_KINDS[kind].includes(p.kind));
  const filled = useMemo(() => rows.filter((r) => r.analyte.trim() || r.value.trim()), [rows]);
  const setRow = (index: number, patch: Partial<Row>) => setRows((list) => list.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const addPanel = (panel: LabPanel) =>
    setRows((list) => {
      const kept = list.filter((r) => r.analyte.trim() || r.value.trim());
      const present = new Set(kept.map((r) => r.analyteCode));
      const added = (LAB_PANELS[panel] as readonly AnalyteCode[])
        .filter((code) => !present.has(code))
        .map((code) => ({ ...emptyRow(), analyteCode: code, analyte: ta(code), unit: ANALYTES[code] }));
      return [...kept, ...added];
    });
  const chooseOrder = (id: string) => {
    setOrderId(id);
    const next = orders.find((o) => o.id === id);
    if (next && !title.trim()) setTitle(next.lines.join(", ").slice(0, 160));
  };

  return (
    <form action={action} className="@container space-y-4">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="rows" value={JSON.stringify(filled.map((r) => ({ ...r, analyteCode: r.analyteCode })))} />
      <FormError error={state.error} />
      {result ? <p className="rounded-lg bg-muted/40 px-3 py-2 text-sm text-muted-foreground">{t("form.correctionNotice")}</p> : null}

      <div className="grid gap-4 @lg:grid-cols-2">
        {result || order ? null : (
          <SelectField
            label={t("form.kind")}
            name="kindChoice"
            value={kind}
            onChange={(e) => { setKind(e.target.value as DiagnosticKind); setOrderId(""); setPerformerId(""); setRows(e.target.value === "laboratory" ? [emptyRow()] : []); }}
            options={DIAGNOSTIC_KINDS.map((k) => ({ value: k, label: t(`kinds.${k}`) }))}
          />
        )}
        <SelectField
          label={t("form.order")}
          name="prescriptionId"
          value={orderId}
          onChange={(e) => chooseOrder(e.target.value)}
          optionalLabel
          placeholder={t("form.noOrder")}
          hint={t("form.orderHint")}
          options={openOrders.map((o) => ({ value: o.id, label: `${o.number} · ${formatDateOnly(o.issuedOn)} · ${o.lines.join(", ").slice(0, 60)}` }))}
        />
      </div>
      <TextField label={t("form.title")} name="title" required value={title} onChange={(e) => setTitle(e.target.value)} hint={t(`form.titleHint.${kind}`)} dir="auto" />
      <div className="grid gap-4 @lg:grid-cols-2">
        <SelectField
          label={kind === "laboratory" ? t("form.laboratory") : t("form.imagingCentre")}
          name="performerId"
          value={performerId}
          onChange={(e) => setPerformerId(e.target.value)}
          optionalLabel
          placeholder={linked?.performerName ? t("form.sameAsOrder", { name: linked.performerName }) : t("form.noPerformer")}
          options={[...performers.map((p) => ({ value: p.id, label: p.name })), { value: TYPED, label: t("form.typedPerformer") }]}
        />
        {performerId === TYPED ? (
          <TextField label={t("form.performerName")} name="performerName" required defaultValue={state.values?.performerName ?? result?.performerName ?? ""} dir="auto" />
        ) : null}
      </div>
      <div className="grid gap-4 @lg:grid-cols-2">
        <TextField label={kind === "laboratory" ? t("form.collectedOn") : t("form.performedOn")} name="collectedOn" type="date" max={today} optionalLabel defaultValue={state.values?.collectedOn ?? result?.collectedOn ?? linked?.performedOn ?? ""} error={state.fieldErrors?.collectedOn} />
        <TextField label={t("form.reportedOn")} name="reportedOn" type="date" max={today} defaultValue={state.values?.reportedOn ?? result?.reportedOn ?? today} error={state.fieldErrors?.reportedOn} />
      </div>

      {kind === "laboratory" ? (
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">{t("form.values")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(LAB_PANELS) as LabPanel[]).map((panel) => (
              <Button key={panel} type="button" variant="outline" size="xs" onClick={() => addPanel(panel)}>
                <PlusIcon aria-hidden />{t(`panels.${panel}`)}
              </Button>
            ))}
          </div>
          <div className="hidden gap-2 px-0.5 text-xs text-muted-foreground @2xl:grid @2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_5rem_minmax(0,1.4fr)_5.5rem_2rem]">
            <span>{t("form.analyte")}</span><span>{t("form.value")}</span><span>{t("form.unit")}</span><span>{t("form.range")}</span><span /><span />
          </div>
          <ul className="space-y-3 @2xl:space-y-2">
            {rows.map((row, index) => {
              const flag = rowFlag(row);
              const numeric = parseNumber(row.value);
              const textValue = row.value.trim() !== "" && (numeric === null || Number.isNaN(numeric));
              return (
                <li key={index} className="grid grid-cols-2 gap-2 rounded-lg border p-2 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_5rem_minmax(0,1.4fr)_5.5rem_2rem] @2xl:items-center @2xl:border-0 @2xl:p-0">
                  <Input aria-label={t("form.analyte")} placeholder={t("form.analyte")} value={row.analyte} onChange={(e) => setRow(index, { analyte: e.target.value, analyteCode: null })} dir="auto" className="col-span-2 @2xl:col-span-1" />
                  <Input aria-label={t("form.value")} placeholder={t("form.value")} value={row.value} onChange={(e) => setRow(index, { value: e.target.value })} inputMode="decimal" dir="auto" className="tabular-nums" />
                  <Input aria-label={t("form.unit")} placeholder={t("form.unit")} value={row.unit} onChange={(e) => setRow(index, { unit: e.target.value })} dir="ltr" />
                  <div className="col-span-2 flex items-center gap-1 @2xl:col-span-1">
                    <Input aria-label={t("form.refLow")} placeholder={t("form.refLow")} value={row.refLow} onChange={(e) => setRow(index, { refLow: e.target.value })} inputMode="decimal" dir="ltr" className="tabular-nums" />
                    <span className="text-muted-foreground" aria-hidden>–</span>
                    <Input aria-label={t("form.refHigh")} placeholder={t("form.refHigh")} value={row.refHigh} onChange={(e) => setRow(index, { refHigh: e.target.value })} inputMode="decimal" dir="ltr" className="tabular-nums" />
                  </div>
                  <div className="flex min-h-8 items-center">
                    {textValue ? (
                      <label className="flex items-center gap-1.5 text-xs">
                        <Checkbox checked={row.abnormal} onCheckedChange={(checked) => setRow(index, { abnormal: checked === true })} />
                        {t("flags.abnormal")}
                      </label>
                    ) : <FlagMark flag={flag} />}
                  </div>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t("form.removeRow")} onClick={() => setRows((list) => list.filter((_, i) => i !== index))} className="justify-self-end">
                    <XIcon aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
          {rows.length < 60 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((list) => [...list, emptyRow()])}><PlusIcon aria-hidden />{t("form.addRow")}</Button>
          ) : null}
          <p className="text-xs text-muted-foreground">{t("form.valuesHint")}</p>
        </fieldset>
      ) : null}

      <TextAreaField label={kind === "laboratory" ? t("form.comment") : t("form.conclusion")} name="conclusion" rows={kind === "laboratory" ? 2 : 5} optionalLabel defaultValue={state.values?.conclusion ?? result?.conclusion ?? ""} dir="auto" />
      {support.files ? (
        <SelectField
          label={t("form.file")}
          name="fileId"
          defaultValue={state.values?.fileId ?? result?.file?.id ?? ""}
          optionalLabel
          placeholder={support.files.length ? t("form.noFile") : t("form.noFiles")}
          hint={t("form.fileHint")}
          options={support.files.map((f) => ({ value: f.id, label: `${formatDateOnly(f.date)} · ${f.label}` }))}
        />
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
        <SubmitButton>{result ? t("form.saveCorrection") : t("form.save")}</SubmitButton>
      </div>
    </form>
  );
}
