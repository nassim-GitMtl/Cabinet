"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { PaperclipIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDateOnly } from "@/lib/dates";
import type { WorklistOrder, WorklistResult } from "../server";
import { DiagnosticsDialogs, OrderStatusText, ResultValues } from "./diagnostics-view";

type ReviewDialog = { mode: "event"; result: WorklistResult; kind: "reviewed" };

/** Results waiting for a doctor's reading, readable and acknowledged in place. */
export function ResultsToReview({ results, canReview, today }: { results: WorklistResult[]; canReview: boolean; today: string }) {
  const t = useTranslations("diagnostics");
  const [dialog, setDialog] = useState<ReviewDialog | null>(null);
  const close = useCallback(() => setDialog(null), []);
  if (!results.length) return <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">{t("worklist.noResults")}</p>;
  return (
    <>
      <ul className="divide-y">
        {results.map((result) => {
          const flagged = result.values.filter((v) => v.flag).length;
          return (
            <li key={result.resultId} className="px-4 py-3 sm:px-5">
              <div className="flex flex-col gap-2 @2xl:flex-row @2xl:items-start @2xl:justify-between @2xl:gap-3">
                <div className="min-w-0 @2xl:flex-1">
                  <Link href={`/patients/${result.patientId}?tab=results`} className="font-medium hover:underline"><bdi>{result.patientName}</bdi></Link>
                  <p className="text-sm"><bdi>{result.title}</bdi></p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t(`kinds.${result.kind}`)} · <span className="tabular-nums">{formatDateOnly(result.collectedOn ?? result.reportedOn)}</span>
                    {result.performerName ? <> · <bdi>{result.performerName}</bdi></> : null}
                    {result.orderedBy ? <> · {t("worklist.orderedBy", { name: result.orderedBy })}</> : <> · {t("worklist.noOrder")}</>}
                    {flagged ? <> · <span className="font-medium text-amber-700 dark:text-amber-400">{t("flags.count", { count: flagged })}</span></> : null}
                  </p>
                </div>
                {canReview ? (
                  <div className="-ms-2.5 flex shrink-0 gap-1 @2xl:ms-0">
                    <Button size="sm" variant="outline" onClick={() => setDialog({ mode: "event", result, kind: "reviewed" })}>{t("actions.review")}</Button>
                  </div>
                ) : null}
              </div>
              <ResultValues result={result} />
              {result.conclusion ? <p className="mt-2 line-clamp-4 whitespace-pre-line text-sm" dir="auto">{result.conclusion}</p> : null}
              {result.file ? (
                <a href={`/api/clinical-files/${result.file.id}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                  <PaperclipIcon className="size-3.5" aria-hidden /><bdi>{result.file.title}</bdi>
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
      <DiagnosticsDialogs
        patientId={dialog?.result.patientId ?? ""}
        dialog={dialog}
        orders={[]}
        support={{ performers: [], files: null }}
        today={today}
        onClose={close}
      />
    </>
  );
}

export function OverdueOrders({ orders }: { orders: WorklistOrder[] }) {
  const t = useTranslations("diagnostics");
  if (!orders.length) return <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">{t("worklist.noOverdue")}</p>;
  return (
    <ul className="divide-y">
      {orders.map((order) => (
        <li key={order.id} className="px-4 py-3 sm:px-5">
          <Link href={`/patients/${order.patientId}?tab=results`} className="font-medium hover:underline"><bdi>{order.patientName}</bdi></Link>
          <p className="text-sm"><bdi>{order.lines.join(" · ")}</bdi></p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            <OrderStatusText order={order} />
            {" · "}{t(`kinds.${order.kind}`)}
            {" · "}<bdi dir="ltr" className="font-mono tabular-nums">{order.number}</bdi>
            {" · "}<span className="tabular-nums">{formatDateOnly(order.issuedOn)}</span>
            {" · "}<bdi>{order.doctor}</bdi>
            {order.performerName ? <> · <bdi>{order.performerName}</bdi></> : null}
          </p>
        </li>
      ))}
    </ul>
  );
}
