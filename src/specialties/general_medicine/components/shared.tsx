"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, MinusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { cn } from "@/lib/utils";
import type { TargetState } from "../follow-up";
import type { CheckState } from "../monitoring";

export type Provider = { id: string; displayName: string; title: string | null };
export const providerOptions = (providers: Provider[]) => providers.map((p) => ({ value: p.id, label: withTitle(p.title, p.displayName) }));
/** Remounts a form with the values sent back after an error: React resets uncontrolled selects to their first default. */
export const echoKey = (state: ActionState) => JSON.stringify(state.values ?? {});
/** Typed values such as "7,2 %" have no letters: "auto" would set them right to left in Arabic and move the unit. */
export const textDir = (text: string) => (/[\u0590-\u08ff]/.test(text) ? "rtl" : "ltr");

/** Late in red, due soon as a quiet badge, otherwise only the date. Under a "due" column header the date stands alone. */
export function DueLabel({ state, dueOn, bare = false }: { state: CheckState; dueOn: string; bare?: boolean }) {
  const t = useTranslations("specialtyModules.general_medicine.monitoring");
  const date = formatDateOnly(dueOn);
  return (
    <span className="flex items-center gap-2 text-sm whitespace-nowrap">
      {state === "ok" ? null : <Badge variant={state === "late" ? "destructive" : "secondary"}>{t(`state.${state}`)}</Badge>}
      <span className={cn("tabular-nums", state === "ok" && "text-muted-foreground")}>{bare ? date : t("dueOn", { date })}</span>
    </span>
  );
}

/**
 * Where a value stands against its target, worded like the laboratory flags: an arrow and amber when above or below,
 * a quiet check when reached. Informative only: the reading stays the clinician's.
 */
export function TargetMark({ state, className, labelClassName }: { state: TargetState | null; className?: string; labelClassName?: string }) {
  const t = useTranslations("specialtyModules.general_medicine.followUp.targets.state");
  if (!state) return null;
  const Icon = state === "above" ? ArrowUpIcon : state === "below" ? ArrowDownIcon : state === "in_target" ? CheckIcon : MinusIcon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap",
        state === "in_target" ? "text-emerald-700 dark:text-emerald-400"
          : state === "not_comparable" ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400",
        className,
      )}
      title={t(state)}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className={labelClassName}>{t(state)}</span>
    </span>
  );
}

/** A part of a follow-up plan card (targets, INR, checks): a quiet heading, its action, its content. */
export function PlanSection({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-2">
        <h4 id={id} className="text-sm font-medium text-muted-foreground">{title}</h4>
        {action}
      </div>
      {children}
    </section>
  );
}
