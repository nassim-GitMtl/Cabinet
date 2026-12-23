"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { FlaskConicalIcon, PaperclipIcon, PlusIcon } from "lucide-react";
import { FormError, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { initialActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { markResultInErrorAction, recordOrderEventAction, resultEventAction } from "../actions";
import { formatRange, formatResultNumber, isAnalyteCode, type OrderEventKind, type ResultEventKind } from "../model";
import type { OrderRow, PatientDiagnostics, ResultRow } from "../server";
import { FlagMark, ResultForm, type ResultFormSupport } from "./result-form";
import { TrendChart } from "./trend-chart";

type Dialogs =
  | { mode: "result"; result: ResultRow | null; order: OrderRow | null }
  | { mode: "order"; order: OrderRow; kind: OrderEventKind }
  | { mode: "event"; result: ResultRow; kind: ResultEventKind }
  | { mode: "error"; result: ResultRow };

const fileUrl = (id: string) => `/api/clinical-files/${id}`;
/** One status word per order, coloured only when something is waiting. */
export function OrderStatusText({ order }: { order: OrderRow }) {
  const t = useTranslations("diagnostics");
  const waiting = order.status === "ordered" || order.status === "performed" || order.status === "result_received";
  return (
    <span className={cn("font-medium", order.overdue ? "text-destructive" : waiting ? "text-amber-700 dark:text-amber-400" : "text-foreground", order.status === "cancelled" && "text-muted-foreground line-through decoration-1")}>
      {order.overdue ? t("status.overdue") : t(`status.${order.status}`)}
    </span>
  );
}

function OrderItem({ order, canWrite, open }: { order: OrderRow; canWrite: boolean; open: (d: Dialogs) => void }) {
  const t = useTranslations("diagnostics");
  const pending = order.status === "ordered" || order.status === "performed";
  return (
    <li className="flex flex-col gap-2 px-4 py-3 @2xl:flex-row @2xl:items-start @2xl:justify-between @2xl:gap-3 sm:px-5">
      <div className="min-w-0 @2xl:flex-1">
        <p className="text-sm">
          <span className="font-medium">{t(`kinds.${order.kind}`)}</span>
          {order.urgency === "urgent" ? <span className="ms-2 inline-flex rounded-md bg-destructive/10 px-1.5 py-0.5 text-xs font-medium text-destructive">{t("urgent")}</span> : null}
        </p>
        <p className="mt-0.5 line-clamp-2 text-sm"><bdi>{order.lines.join(" · ")}</bdi></p>
        <p className="mt-1 text-xs text-muted-foreground">
          <OrderStatusText order={order} />
          {" · "}<bdi dir="ltr" className="font-mono tabular-nums">{order.number}</bdi>
          {" · "}<span className="tabular-nums">{formatDateOnly(order.issuedOn)}</span>
          {order.performerName ? <> · <bdi>{order.performerName}</bdi></> : null}
          {order.performedOn ? <> · {t(`performedOn.${order.kind}`, { date: formatDateOnly(order.performedOn) })}</> : null}
        </p>
        {order.closedReason ? <p className="mt-1 text-xs text-muted-foreground" dir="auto">{order.closedReason}</p> : null}
      </div>
      {canWrite && pending ? (
        <div className="-ms-2.5 flex shrink-0 flex-wrap gap-1 @2xl:ms-0 @2xl:justify-end">
          <Button size="sm" variant="outline" onClick={() => open({ mode: "result", result: null, order })}>{t("actions.enterResult")}</Button>
          {order.status === "ordered" ? <Button size="sm" variant="ghost" onClick={() => open({ mode: "order", order, kind: "performed" })}>{t(`actions.performed.${order.kind}`)}</Button> : null}
          <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => open({ mode: "order", order, kind: "closed" })}>{t("actions.close")}</Button>
        </div>
      ) : null}
    </li>
  );
}

export function ResultValues({ result }: { result: ResultRow }) {
  const t = useTranslations("diagnostics");
  const locale = useLocale();
  if (!result.values.length) return null;
  return (
    <div className="@container mt-2 overflow-x-auto">
      {/* Fixed columns: every report on the page lines its values, ranges and marks up the same way.
          On a narrow card the mark keeps its arrow and drops the word, so nothing scrolls out of sight. */}
      <table className="w-full min-w-[18rem] table-fixed text-sm">
        <colgroup>
          <col />
          <col className="w-24 @md:w-32" />
          <col className="w-20 @md:w-28" />
          <col className="w-6 @md:w-20" />
        </colgroup>
        <thead>
          <tr className="text-start text-xs text-muted-foreground">
            <th className="py-1 pe-3 text-start font-normal">{t("form.analyte")}</th>
            <th className="py-1 pe-3 text-end font-normal">{t("form.value")}</th>
            <th className="py-1 pe-3 text-start font-normal">{t("form.range")}</th>
            <th className="py-1 text-start font-normal"><span className="sr-only">{t("flags.title")}</span></th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {result.values.map((v, i) => (
            <tr key={i}>
              <td className="py-1.5 pe-3"><bdi>{v.analyte}</bdi></td>
              <td className={cn("py-1.5 pe-3 text-end tabular-nums", v.flag && "font-semibold")}>
                {/* Value and unit read as one left-to-right measure ("10,9 g/dL") in every language. */}
                <bdi dir="ltr" className="whitespace-nowrap">
                  {v.valueNumeric !== null ? formatResultNumber(v.valueNumeric, locale) : v.valueText}
                  {v.unit ? <span className="ms-1 text-xs font-normal text-muted-foreground">{v.unit}</span> : null}
                </bdi>
              </td>
              <td className="py-1.5 pe-3 text-xs text-muted-foreground tabular-nums"><bdi dir="ltr">{formatRange(v, locale)}</bdi></td>
              <td className="py-1.5"><FlagMark flag={v.flag} labelClassName="@max-md:sr-only" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Reviewed by whom, patient told or not: the two things a doctor checks before closing a result. */
export function ReviewLine({ result }: { result: ResultRow }) {
  const t = useTranslations("diagnostics");
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      {result.reviewed ? (
        <span>{t("review.reviewedBy", { name: result.reviewed.by })}</span>
      ) : (
        <span className="font-medium text-amber-700 dark:text-amber-400">{t("review.toReview")}</span>
      )}
      {result.patientInformed ? <> · <span>{t("review.patientInformed")}</span></> : null}
      {result.reviewed?.note ? <span className="mt-0.5 block text-foreground" dir="auto">{result.reviewed.note}</span> : null}
    </p>
  );
}

function ResultItem({ result, canWrite, canReview, open }: { result: ResultRow; canWrite: boolean; canReview: boolean; open: (d: Dialogs) => void }) {
  const t = useTranslations("diagnostics");
  const flagged = result.values.filter((v) => v.flag).length;
  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex flex-col gap-2 @2xl:flex-row @2xl:items-start @2xl:justify-between @2xl:gap-3">
        <div className="min-w-0 @2xl:flex-1">
          <p className="font-medium"><bdi>{result.title}</bdi></p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t(`kinds.${result.kind}`)} · <span className="tabular-nums">{formatDateOnly(result.collectedOn ?? result.reportedOn)}</span>
            {result.performerName ? <> · <bdi>{result.performerName}</bdi></> : null}
            {result.orderNumber ? <> · <bdi dir="ltr" className="font-mono tabular-nums">{result.orderNumber}</bdi></> : null}
            {flagged ? <> · <span className="font-medium text-amber-700 dark:text-amber-400">{t("flags.count", { count: flagged })}</span></> : null}
            {result.corrected ? <> · {t("corrected")}</> : null}
          </p>
        </div>
        {canWrite ? (
          <div className="-ms-2.5 flex shrink-0 flex-wrap gap-1 @2xl:ms-0 @2xl:justify-end">
            {canReview && !result.reviewed ? <Button size="sm" variant="outline" onClick={() => open({ mode: "event", result, kind: "reviewed" })}>{t("actions.review")}</Button> : null}
            {!result.patientInformed ? <Button size="sm" variant="ghost" onClick={() => open({ mode: "event", result, kind: "patient_informed" })}>{t("actions.patientInformed")}</Button> : null}
            <Button size="sm" variant="ghost" onClick={() => open({ mode: "result", result, order: null })}>{t("actions.correct")}</Button>
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => open({ mode: "error", result })}>{t("actions.error")}</Button>
          </div>
        ) : null}
      </div>
      <ResultValues result={result} />
      {result.conclusion ? <p className="mt-2 whitespace-pre-line text-sm" dir="auto">{result.conclusion}</p> : null}
      {result.file ? (
        <a href={fileUrl(result.file.id)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
          <PaperclipIcon className="size-3.5" aria-hidden /><bdi>{result.file.title}</bdi>
        </a>
      ) : null}
      <ReviewLine result={result} />
    </li>
  );
}

function OrderEventForm({ patientId, order, kind, today, onClose }: { patientId: string; order: OrderRow; kind: OrderEventKind; today: string; onClose: () => void }) {
  const t = useTranslations("diagnostics");
  const [state, action] = useActionState(recordOrderEventAction.bind(null, patientId, order.id, kind), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  const closing = kind === "closed";
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextField label={t("orderEvents.date")} name="occurredOn" type="date" min={order.issuedOn} max={today} defaultValue={state.values?.occurredOn ?? today} error={state.fieldErrors?.occurredOn} />
      <TextAreaField label={closing ? t("orderEvents.reason") : t("orderEvents.note")} name="note" rows={2} required={closing} optionalLabel={!closing} defaultValue={state.values?.note} dir="auto" />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
        <SubmitButton>{closing ? t("orderEvents.saveClose") : t("orderEvents.save")}</SubmitButton>
      </div>
    </form>
  );
}

function ResultEventForm({ patientId, result, kind, onClose }: { patientId: string; result: ResultRow; kind: ResultEventKind; onClose: () => void }) {
  const t = useTranslations("diagnostics");
  const [state, action] = useActionState(resultEventAction.bind(null, patientId, result.resultId, kind), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextAreaField label={kind === "reviewed" ? t("review.comment") : t("review.howInformed")} name="note" rows={2} optionalLabel defaultValue={state.values?.note} dir="auto" />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
        <SubmitButton>{t(`review.save.${kind}`)}</SubmitButton>
      </div>
    </form>
  );
}

function ErrorForm({ patientId, result, onClose }: { patientId: string; result: ResultRow; onClose: () => void }) {
  const t = useTranslations("diagnostics");
  const [state, action] = useActionState(markResultInErrorAction.bind(null, patientId, result.resultId), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextAreaField label={t("errorForm.reason")} name="reason" rows={2} required defaultValue={state.values?.reason} dir="auto" />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
        <SubmitButton variant="destructive">{t("errorForm.save")}</SubmitButton>
      </div>
    </form>
  );
}

export function DiagnosticsDialogs({ patientId, dialog, orders, support, today, onClose }: {
  patientId: string; dialog: Dialogs | null; orders: OrderRow[]; support: ResultFormSupport; today: string; onClose: () => void;
}) {
  const t = useTranslations("diagnostics");
  const title = !dialog ? "" : dialog.mode === "result" ? (dialog.result ? t("dialogs.correct") : t("dialogs.newResult"))
    : dialog.mode === "order" ? t(`dialogs.order.${dialog.kind}`) : dialog.mode === "event" ? t(`dialogs.event.${dialog.kind}`) : t("dialogs.error");
  const description = !dialog ? "" : dialog.mode === "result" ? t("dialogs.resultDescription")
    : dialog.mode === "order" ? t(`dialogs.orderDescription.${dialog.kind}`) : dialog.mode === "event" ? t(`dialogs.eventDescription.${dialog.kind}`) : t("dialogs.errorDescription");
  return (
    <Dialog open={dialog !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={cn("max-h-[90dvh] overflow-y-auto", dialog?.mode === "result" ? "sm:max-w-4xl" : "sm:max-w-lg")}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {dialog?.mode === "result" ? <ResultForm patientId={patientId} result={dialog.result} order={dialog.order} orders={orders} support={support} today={today} onClose={onClose} /> : null}
        {dialog?.mode === "order" ? <OrderEventForm patientId={patientId} order={dialog.order} kind={dialog.kind} today={today} onClose={onClose} /> : null}
        {dialog?.mode === "event" ? <ResultEventForm patientId={patientId} result={dialog.result} kind={dialog.kind} onClose={onClose} /> : null}
        {dialog?.mode === "error" ? <ErrorForm patientId={patientId} result={dialog.result} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

export function DiagnosticsView({ patientId, data, today, canWrite, canReview, support }: {
  patientId: string; data: PatientDiagnostics; today: string; canWrite: boolean; canReview: boolean; support: ResultFormSupport;
}) {
  const t = useTranslations("diagnostics");
  const ta = useTranslations("diagnostics.analytes");
  const [dialog, setDialog] = useState<Dialogs | null>(null);
  const close = useCallback(() => setDialog(null), []);
  const open = data.orders.filter((o) => o.status === "ordered" || o.status === "performed");
  const past = data.orders.filter((o) => !open.includes(o));
  return (
    <section className="@container space-y-4" aria-labelledby="diagnostics-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="diagnostics-title" className="flex items-center gap-2 font-semibold"><FlaskConicalIcon className="size-4 text-muted-foreground" aria-hidden />{t("title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
        </div>
        {canWrite ? <Button size="sm" onClick={() => setDialog({ mode: "result", result: null, order: null })}><PlusIcon aria-hidden />{t("actions.newResult")}</Button> : null}
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <h3 className="border-b px-4 py-3 text-sm font-medium sm:px-5">{t("sections.pending")}</h3>
        {open.length ? (
          <ul className="divide-y">{open.map((order) => <OrderItem key={order.id} order={order} canWrite={canWrite} open={setDialog} />)}</ul>
        ) : (
          <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">{t("empty.pending")}</p>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <h3 className="border-b px-4 py-3 text-sm font-medium sm:px-5">{t("sections.results")}</h3>
        {data.results.length ? (
          <ul className="divide-y">{data.results.map((result) => <ResultItem key={result.resultId} result={result} canWrite={canWrite} canReview={canReview} open={setDialog} />)}</ul>
        ) : (
          <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">{t("empty.results")}</p>
        )}
      </div>

      {data.trends.length ? (
        <div className="rounded-xl border bg-card p-4 sm:p-5">
          <h3 className="text-sm font-medium">{t("sections.trends")}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{t("trends.hint")}</p>
          <div className="mt-3 grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
            {data.trends.map((trend) => (
              <TrendChart key={trend.key} trend={trend} label={isAnalyteCode(trend.analyteCode) ? ta(trend.analyteCode) : trend.analyte} />
            ))}
          </div>
        </div>
      ) : null}

      {past.length ? (
        <details className="rounded-xl border bg-card">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium sm:px-5">{t("sections.pastOrders", { count: past.length })}</summary>
          <ul className="divide-y border-t">{past.map((order) => <OrderItem key={order.id} order={order} canWrite={false} open={setDialog} />)}</ul>
        </details>
      ) : null}

      <DiagnosticsDialogs patientId={patientId} dialog={dialog} orders={data.orders} support={support} today={today} onClose={close} />
    </section>
  );
}
