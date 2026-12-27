"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRightIcon } from "lucide-react";
import { toast } from "sonner";
import { useErrorText } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { savePerioToothAction } from "../actions/perio";
import {
  attachment, CHANGE_MM, DEEP_POCKET_MM, hasFurcation, isUpper, PERIO_LOWER, PERIO_ORDER, PERIO_UPPER, POCKET_MM,
  sitesLeftToRight, summarize, type PerioSummary, type PerioTooth,
} from "../perio";

const depthTone = (depth: number | null) =>
  depth === null ? "text-muted-foreground/50" : depth >= DEEP_POCKET_MM ? "font-semibold text-destructive" : depth >= POCKET_MM ? "font-medium text-warning-foreground" : "";

export function usePerioNumber() {
  const locale = useLocale();
  return useMemo(() => {
    const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, numberingSystem: "latn" });
    return (value: number | null) => (value === null ? "—" : format.format(value));
  }, [locale]);
}

/** The chart's figures. Counts and means only: the diagnosis stays the practitioner's. */
export function PerioFigures({ summary, compareTo }: { summary: PerioSummary; compareTo?: PerioSummary }) {
  const t = useTranslations("specialtyModules.dentistry.perio.figures");
  const n = usePerioNumber();
  const mm = (value: number | null) => t("mm", { value: n(value) });
  const items: { key: string; value: string; before?: string }[] = [
    { key: "bleeding", value: `${n(summary.bleedingPercent)} %`, before: compareTo ? `${n(compareTo.bleedingPercent)} %` : undefined },
    { key: "plaque", value: `${n(summary.plaquePercent)} %`, before: compareTo ? `${n(compareTo.plaquePercent)} %` : undefined },
    { key: "pockets", value: n(summary.pocketSites), before: compareTo ? n(compareTo.pocketSites) : undefined },
    { key: "deepPockets", value: n(summary.deepPocketSites), before: compareTo ? n(compareTo.deepPocketSites) : undefined },
    { key: "meanProbing", value: mm(summary.meanProbing), before: compareTo ? mm(compareTo.meanProbing) : undefined },
    { key: "meanAttachment", value: mm(summary.meanAttachment), before: compareTo ? mm(compareTo.meanAttachment) : undefined },
  ];
  return (
    <div>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <div key={item.key} className="bg-card px-3 py-2.5">
            <dt className="text-xs text-muted-foreground">{t(item.key)}</dt>
            <dd className="mt-0.5 text-lg font-medium tabular-nums"><bdi>{item.value}</bdi></dd>
            {item.before !== undefined ? <dd className="text-xs text-muted-foreground tabular-nums">{t("before", { value: item.before })}</dd> : null}
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        {t("basis", { sites: summary.measuredSites, teeth: summary.presentTeeth, pocket: POCKET_MM, deep: DEEP_POCKET_MM })}
      </p>
    </div>
  );
}

type GridProps = {
  teeth: PerioTooth[];
  selected?: string | null;
  onSelect?: (tooth: string) => void;
  /** Probing change per site from an earlier chart (later minus earlier). */
  changes?: Map<string, (number | null)[]>;
};

/** One arch as a table: buccal rows, the tooth row, lingual rows. Always left to right, as the practitioner sees it. */
function ArchTable({ arch, teeth, selected, onSelect, changes }: GridProps & { arch: readonly string[] }) {
  const t = useTranslations("specialtyModules.dentistry.perio.chart");
  const byTooth = new Map(teeth.map((tooth) => [tooth.toothNumber, tooth]));
  const upper = isUpper(arch[0]!);
  const cells = (face: "buccal" | "lingual", render: (tooth: PerioTooth, site: number) => React.ReactNode) =>
    arch.map((number) => {
      const tooth = byTooth.get(number)!;
      return sitesLeftToRight(number, face).map((site, index) => (
        <td key={`${number}-${site}`} className={cn("h-6 w-6 min-w-6 text-center text-xs tabular-nums", index === 0 && "border-s", tooth.missing && "bg-muted/60", selected === number && "bg-primary/5")}>
          {tooth.missing ? null : render(tooth, site)}
        </td>
      ));
    });
  const dot = (on: boolean, tone: string) => (on ? <span className={cn("mx-auto block size-2 rounded-full", tone)} aria-hidden /> : null);
  const faceRows = (face: "buccal" | "lingual") => (
    <>
      <tr>
        <th scope="row" className="sticky start-0 z-10 bg-card pe-2 text-start text-xs font-normal text-muted-foreground">{t("probing")}</th>
        {cells(face, (tooth, site) => <span className={depthTone(tooth.probing[site] ?? null)}>{tooth.probing[site] ?? "·"}</span>)}
      </tr>
      <tr>
        <th scope="row" className="sticky start-0 z-10 bg-card pe-2 text-start text-xs font-normal text-muted-foreground">{t("recession")}</th>
        {cells(face, (tooth, site) => <span className="text-muted-foreground">{tooth.recession[site] ?? "·"}</span>)}
      </tr>
      <tr>
        <th scope="row" className="sticky start-0 z-10 bg-card pe-2 text-start text-xs font-normal text-muted-foreground">{t("attachment")}</th>
        {cells(face, (tooth, site) => <span className="text-muted-foreground">{attachment(tooth.probing[site] ?? null, tooth.recession[site] ?? null) ?? "·"}</span>)}
      </tr>
      <tr>
        <th scope="row" className="sticky start-0 z-10 bg-card pe-2 text-start text-xs font-normal text-muted-foreground">{t("bleedingPlaque")}</th>
        {cells(face, (tooth, site) => (
          <span className="flex items-center justify-center gap-0.5">
            {dot(tooth.bleeding[site]!, "bg-destructive")}{dot(tooth.plaque[site]!, "bg-foreground/60")}{dot(tooth.suppuration[site]!, "bg-amber-500")}
          </span>
        ))}
      </tr>
      {changes ? (
        <tr>
          <th scope="row" className="sticky start-0 z-10 bg-card pe-2 text-start text-xs font-normal text-muted-foreground">{t("change")}</th>
          {cells(face, (tooth, site) => {
            const delta = changes.get(tooth.toothNumber)?.[site] ?? null;
            if (delta === null || delta === 0) return <span className="text-muted-foreground/50">·</span>;
            return <span className={cn(delta <= -CHANGE_MM && "font-medium text-success", delta >= CHANGE_MM && "font-semibold text-destructive", Math.abs(delta) < CHANGE_MM && "text-muted-foreground")}>{delta > 0 ? `+${delta}` : delta}</span>;
          })}
        </tr>
      ) : null}
    </>
  );
  return (
    <table className="border-separate border-spacing-0">
      <caption className="sr-only">{t(upper ? "upperArch" : "lowerArch")}</caption>
      <tbody>
        <tr><th scope="rowgroup" className="sticky start-0 z-10 bg-card pe-2 pt-1 text-start text-xs font-medium">{t("buccal")}</th><td colSpan={arch.length * 3} /></tr>
        {faceRows("buccal")}
        <tr>
          <th scope="row" className="sticky start-0 z-10 bg-card pe-2 text-start text-xs font-normal text-muted-foreground">{t("tooth")}</th>
          {arch.map((number) => {
            const tooth = byTooth.get(number)!;
            const grades = [tooth.mobility !== null ? `M${tooth.mobility}` : null, hasFurcation(number) && (tooth.furcationBuccal || tooth.furcationLingual) ? `F${Math.max(tooth.furcationBuccal ?? 0, tooth.furcationLingual ?? 0)}` : null].filter(Boolean).join(" ");
            const label = t("toothLabel", { tooth: number });
            const content = (
              <span className="flex flex-col items-center leading-tight">
                <span className={cn("font-mono text-xs font-medium", tooth.missing && "text-muted-foreground line-through")}>{number}</span>
                <span className="h-3 text-[10px] text-muted-foreground">{tooth.implant ? t("implantShort") : grades}</span>
              </span>
            );
            return (
              <td key={number} colSpan={3} className={cn("border-y border-s py-0.5 text-center", selected === number && "bg-primary/10")}>
                {onSelect ? (
                  <button type="button" onClick={() => onSelect(number)} aria-pressed={selected === number} aria-label={label} className="w-full rounded-sm px-0.5 hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary">{content}</button>
                ) : content}
              </td>
            );
          })}
        </tr>
        <tr><th scope="rowgroup" className="sticky start-0 z-10 bg-card pe-2 pt-1 text-start text-xs font-medium">{t(upper ? "palatal" : "lingual")}</th><td colSpan={arch.length * 3} /></tr>
        {faceRows("lingual")}
      </tbody>
    </table>
  );
}

export function PerioGrid(props: GridProps) {
  const t = useTranslations("specialtyModules.dentistry.perio.chart");
  return (
    <div className="space-y-2">
      {/* Each arch in two halves (patient's right, then left): side by side when they fit, stacked otherwise. */}
      <div className="space-y-3 rounded-xl border bg-card p-2" dir="ltr">
        {[PERIO_UPPER, PERIO_LOWER].map((arch, index) => (
          <div key={index} className={cn("flex flex-wrap gap-x-6 gap-y-3", index === 1 && "border-t pt-3")}>
            {[arch.slice(0, 8), arch.slice(8)].map((half) => (
              <div key={half[0]} className="max-w-full overflow-x-auto"><ArchTable arch={half} {...props} /></div>
            ))}
          </div>
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-destructive" aria-hidden />{t("legendBleeding")}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-foreground/60" aria-hidden />{t("legendPlaque")}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-amber-500" aria-hidden />{t("legendSuppuration")}</span>
        <span>{t("legendDepth", { pocket: POCKET_MM, deep: DEEP_POCKET_MM })}</span>
      </p>
    </div>
  );
}

type Draft = {
  missing: boolean; implant: boolean; mobility: string; furcationBuccal: string; furcationLingual: string;
  probing: string[]; recession: string[]; bleeding: boolean[]; plaque: boolean[]; suppuration: boolean[];
};
const toDraft = (tooth: PerioTooth): Draft => ({
  missing: tooth.missing, implant: tooth.implant,
  mobility: tooth.mobility?.toString() ?? "", furcationBuccal: tooth.furcationBuccal?.toString() ?? "", furcationLingual: tooth.furcationLingual?.toString() ?? "",
  probing: tooth.probing.map((v) => v?.toString() ?? ""), recession: tooth.recession.map((v) => v?.toString() ?? ""),
  bleeding: [...tooth.bleeding], plaque: [...tooth.plaque], suppuration: [...tooth.suppuration],
});
const numberOrNull = (value: string) => (value.trim() === "" ? null : Number(value));

/** Draft chart: the grid plus an editor for the selected tooth, saved tooth by tooth. */
export function PerioEditor({ chartId, initialTeeth, onSummary }: { chartId: string; initialTeeth: PerioTooth[]; onSummary?: (summary: PerioSummary) => void }) {
  const t = useTranslations("specialtyModules.dentistry.perio.editor");
  const tc = useTranslations("specialtyModules.dentistry.perio.chart");
  const errorText = useErrorText();
  const [teeth, setTeeth] = useState(initialTeeth);
  const [selected, setSelected] = useState(PERIO_ORDER[0]!);
  const current = teeth.find((tooth) => tooth.toothNumber === selected)!;
  const [draft, setDraft] = useState<Draft>(() => toDraft(current));
  const [pending, start] = useTransition();
  const select = (tooth: string) => {
    setSelected(tooth);
    setDraft(toDraft(teeth.find((row) => row.toothNumber === tooth)!));
  };
  const save = (thenNext: boolean) => start(async () => {
    const payload = { toothNumber: selected, ...draft };
    const result = await savePerioToothAction(chartId, payload);
    if (result.error) { toast.error(errorText(result.error)); return; }
    const saved: PerioTooth = draft.missing
      ? { toothNumber: selected, missing: true, implant: false, mobility: null, furcationBuccal: null, furcationLingual: null, probing: Array(6).fill(null), recession: Array(6).fill(null), bleeding: Array(6).fill(false), plaque: Array(6).fill(false), suppuration: Array(6).fill(false) }
      : {
          toothNumber: selected, missing: false, implant: draft.implant, mobility: numberOrNull(draft.mobility),
          furcationBuccal: hasFurcation(selected) ? numberOrNull(draft.furcationBuccal) : null, furcationLingual: hasFurcation(selected) ? numberOrNull(draft.furcationLingual) : null,
          probing: draft.probing.map(numberOrNull), recession: draft.recession.map(numberOrNull),
          bleeding: draft.bleeding, plaque: draft.plaque, suppuration: draft.suppuration,
        };
    const next = teeth.map((tooth) => (tooth.toothNumber === selected ? saved : tooth));
    setTeeth(next);
    onSummary?.(summarize(next));
    if (thenNext) {
      const nextTooth = PERIO_ORDER[(PERIO_ORDER.indexOf(selected) + 1) % PERIO_ORDER.length]!;
      setSelected(nextTooth);
      setDraft(toDraft(next.find((row) => row.toothNumber === nextTooth)!));
    } else toast.success(t("saved", { tooth: selected }));
  });
  const setSite = (key: "probing" | "recession", site: number, value: string) =>
    setDraft((d) => ({ ...d, [key]: d[key].map((v, i) => (i === site ? value.replace(/[^\d-]/g, "").slice(0, 3) : v)) }));
  const toggle = (key: "bleeding" | "plaque" | "suppuration", site: number) =>
    setDraft((d) => ({ ...d, [key]: d[key].map((v, i) => (i === site ? !v : v)) }));
  const gradeSelect = (key: "mobility" | "furcationBuccal" | "furcationLingual", label: string) => (
    <div className="space-y-1">
      <Label htmlFor={`perio-${key}`} className="text-xs">{label}</Label>
      <select id={`perio-${key}`} value={draft[key]} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} className="h-8 w-full rounded-md border bg-background px-2 text-sm">
        <option value="">—</option>
        {[0, 1, 2, 3].map((g) => <option key={g} value={g}>{g}</option>)}
      </select>
    </div>
  );
  const face = (side: "buccal" | "lingual") => (
    <fieldset className="rounded-lg border p-3">
      <legend className="px-1 text-xs font-medium">{tc(side === "buccal" ? "buccal" : isUpper(selected) ? "palatal" : "lingual")}</legend>
      <div className="grid grid-cols-[auto_repeat(3,minmax(0,1fr))] items-center gap-x-2 gap-y-1.5" dir="ltr">
        <span />
        {sitesLeftToRight(selected, side).map((site) => <span key={site} className="text-center text-[11px] text-muted-foreground" dir="auto">{t(`sites.${site % 3}`)}</span>)}
        {(["probing", "recession"] as const).map((key) => (
          <Fragment key={key}>
            <span className="text-xs text-muted-foreground" dir="auto">{tc(key)}</span>
            {sitesLeftToRight(selected, side).map((site) => (
              <input key={site} aria-label={`${tc(key)} · ${t(`sites.${site % 3}`)}`} inputMode="numeric" value={draft[key][site]} onChange={(e) => setSite(key, site, e.target.value)}
                className={cn("h-9 w-full min-w-0 rounded-md border bg-background text-center text-sm tabular-nums", key === "probing" && depthTone(numberOrNull(draft.probing[site]!)))} />
            ))}
          </Fragment>
        ))}
        {(["bleeding", "plaque", "suppuration"] as const).map((key) => (
          <Fragment key={key}>
            <span className="text-xs text-muted-foreground" dir="auto">{t(key)}</span>
            {sitesLeftToRight(selected, side).map((site) => (
              <button key={site} type="button" aria-pressed={draft[key][site]} aria-label={`${t(key)} · ${t(`sites.${site % 3}`)}`} onClick={() => toggle(key, site)}
                className={cn("h-7 rounded-md border text-xs transition-colors", draft[key][site] ? key === "bleeding" ? "border-destructive/50 bg-destructive/10 text-destructive" : key === "plaque" ? "border-foreground/30 bg-foreground/10" : "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300" : "text-muted-foreground hover:bg-accent")}>
                {draft[key][site] ? "●" : "○"}
              </button>
            ))}
          </Fragment>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div className="space-y-4">
      <PerioGrid teeth={teeth} selected={selected} onSelect={select} />
      <section aria-labelledby="perio-editor-title" className="rounded-xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 id="perio-editor-title" className="font-medium">{t("title", { tooth: selected })}</h3>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.missing} onChange={(e) => setDraft((d) => ({ ...d, missing: e.target.checked }))} className="size-4 accent-primary" />{t("missing")}</label>
            <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.implant} disabled={draft.missing} onChange={(e) => setDraft((d) => ({ ...d, implant: e.target.checked }))} className="size-4 accent-primary" />{t("implant")}</label>
          </div>
        </div>
        {draft.missing ? <p className="text-sm text-muted-foreground">{t("missingHint")}</p> : (
          <div className="space-y-3">
            <div className="grid gap-3 lg:grid-cols-2">{face("buccal")}{face("lingual")}</div>
            <div className="grid grid-cols-3 gap-3 sm:max-w-md">
              {gradeSelect("mobility", t("mobility"))}
              {hasFurcation(selected) ? gradeSelect("furcationBuccal", t("furcationBuccal")) : null}
              {hasFurcation(selected) ? gradeSelect("furcationLingual", t("furcationLingual")) : null}
            </div>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" disabled={pending} onClick={() => save(true)}>{t("saveNext")}<ChevronRightIcon className="rtl:rotate-180" aria-hidden /></Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => save(false)}>{t("save")}</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{t("orderHint")}</p>
      </section>
    </div>
  );
}
