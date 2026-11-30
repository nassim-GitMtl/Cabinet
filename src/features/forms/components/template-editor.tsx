"use client";

import { useActionState, useState } from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormError, SubmitButton, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { initialActionState } from "@/lib/action-state";
import type { LocalizedText } from "@/server/db/schema/_shared";
import type { Question } from "@/server/db/schema";
import { createFormTemplateDraftAction, publishFormTemplateAction } from "../actions";

type Row = { key: number; id: string; kind: "yes_no" | "text"; labelFr: string; labelEn: string; labelAr: string; detailFr: string; detailEn: string; detailAr: string };
const emptyRow = (key: number): Row => ({ key, id: `champ_${key}`, kind: "yes_no", labelFr: "", labelEn: "", labelAr: "", detailFr: "", detailEn: "", detailAr: "" });

const local = (value: LocalizedText | null | undefined, locale: "fr" | "en" | "ar") => value?.[locale] ?? "";

export function FormTemplateEditor({ initial }: { initial?: { key: string; category: "intake" | "clinical" | "consent"; title: LocalizedText; description: LocalizedText; consentText: LocalizedText | null; questions: Question[] } }) {
  const t = useTranslations("forms");
  const [state, action] = useActionState(createFormTemplateDraftAction, initialActionState);
  const [category, setCategory] = useState<"intake" | "clinical" | "consent">(initial?.category ?? "intake");
  const [rows, setRows] = useState<Row[]>(() => initial?.questions.map((question, index) => ({ key: index + 1, id: question.id, kind: question.kind, labelFr: local(question.label, "fr"), labelEn: local(question.label, "en"), labelAr: local(question.label, "ar"), detailFr: local(question.detailPrompt, "fr"), detailEn: local(question.detailPrompt, "en"), detailAr: local(question.detailPrompt, "ar") })) ?? [emptyRow(1)]);
  const update = (key: number, patch: Partial<Row>) => setRows((current) => current.map((row) => row.key === key ? { ...row, ...patch } : row));
  const payload = rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    labelFr: row.labelFr,
    labelEn: row.labelEn,
    labelAr: row.labelAr,
    detailFr: row.detailFr,
    detailEn: row.detailEn,
    detailAr: row.detailAr,
  }));

  return <form action={action} className="space-y-6">
    <FormError error={state.error} />
    {state.ok ? <p role="status" className="border-s-2 border-success ps-3 text-sm text-success">{t("template.saved")}</p> : null}
    {initial ? <input type="hidden" name="templateKey" value={initial.key} /> : null}
    <section className="border-y py-5">
      <div className="mb-4 flex items-baseline justify-between gap-4"><div><h2 className="text-lg font-medium">{t("template.identity")}</h2><p className="text-sm text-muted-foreground">{t("template.identityHint")}</p></div></div>
      <div className="grid gap-4 lg:grid-cols-[14rem_1fr_1fr_1fr]">
        <div className="grid gap-1.5"><Label htmlFor="form-category">{t("category.label")}</Label>{initial ? <><input type="hidden" name="category" value={category} /><Input value={t(`category.${category}`)} disabled /></> : <NativeSelect id="form-category" name="category" value={category} onChange={(event) => setCategory(event.target.value as typeof category)}><NativeSelectOption value="intake">{t("category.intake")}</NativeSelectOption><NativeSelectOption value="clinical">{t("category.clinical")}</NativeSelectOption><NativeSelectOption value="consent">{t("category.consent")}</NativeSelectOption></NativeSelect>}</div>
        <TextField name="titleFr" label={t("template.titleFr")} required defaultValue={initial ? local(initial.title, "fr") : ""} />
        <TextField name="titleEn" label={t("template.titleEn")} optionalLabel defaultValue={initial ? local(initial.title, "en") : ""} />
        <TextField name="titleAr" label={t("template.titleAr")} optionalLabel dir="rtl" defaultValue={initial ? local(initial.title, "ar") : ""} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Area name="descriptionFr" label={t("template.descriptionFr")} required defaultValue={initial ? local(initial.description, "fr") : ""} />
        <Area name="descriptionEn" label={t("template.descriptionEn")} defaultValue={initial ? local(initial.description, "en") : ""} />
        <Area name="descriptionAr" label={t("template.descriptionAr")} dir="rtl" defaultValue={initial ? local(initial.description, "ar") : ""} />
      </div>
      {category === "consent" ? <div className="mt-5 border-s-2 border-primary ps-4"><p className="mb-3 text-sm font-medium">{t("template.consentHeading")}</p><div className="grid gap-4 lg:grid-cols-3"><Area name="consentFr" label={t("template.consentFr")} required rows={6} defaultValue={initial ? local(initial.consentText, "fr") : ""} /><Area name="consentEn" label={t("template.consentEn")} rows={6} defaultValue={initial ? local(initial.consentText, "en") : ""} /><Area name="consentAr" label={t("template.consentAr")} dir="rtl" rows={6} defaultValue={initial ? local(initial.consentText, "ar") : ""} /></div></div> : null}
    </section>
    <input type="hidden" name="questions" value={JSON.stringify(payload)} />
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-medium">{t("template.fields")}</h2><p className="text-sm text-muted-foreground">{t("template.fieldsHint")}</p></div><Button type="button" variant="outline" onClick={() => setRows((current) => [...current, emptyRow(Math.max(...current.map((row) => row.key)) + 1)])}><PlusIcon aria-hidden />{t("template.addField")}</Button></div>
      <ol className="divide-y border-y">{rows.map((row, index) => <li key={row.key} className="py-5">
        <div className="mb-4 flex items-center justify-between gap-3"><p className="font-medium tabular-nums">{t("template.fieldNumber", { number: index + 1 })}</p><Button type="button" variant="ghost" size="icon" disabled={rows.length === 1} onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))} aria-label={t("template.removeField")}><Trash2Icon aria-hidden /></Button></div>
        <div className="grid gap-4 lg:grid-cols-[12rem_12rem_1fr_1fr_1fr]">
          <Control label={t("template.fieldId")}><Input value={row.id} onChange={(event) => update(row.key, { id: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} dir="ltr" required /></Control>
          <Control label={t("template.fieldType")}><NativeSelect value={row.kind} onChange={(event) => update(row.key, { kind: event.target.value as Row["kind"] })}><NativeSelectOption value="yes_no">{t("template.yesNo")}</NativeSelectOption><NativeSelectOption value="text">{t("template.freeText")}</NativeSelectOption></NativeSelect></Control>
          <EditorInput label={t("template.labelFr")} value={row.labelFr} onChange={(value) => update(row.key, { labelFr: value })} required />
          <EditorInput label={t("template.labelEn")} value={row.labelEn} onChange={(value) => update(row.key, { labelEn: value })} />
          <EditorInput label={t("template.labelAr")} value={row.labelAr} onChange={(value) => update(row.key, { labelAr: value })} dir="rtl" />
        </div>
        {row.kind === "yes_no" ? <div className="mt-4 grid gap-4 lg:grid-cols-[12rem_12rem_1fr_1fr_1fr]"><span className="hidden lg:block" aria-hidden /><span className="hidden lg:block" aria-hidden /><EditorInput label={t("template.detailFr")} value={row.detailFr} onChange={(value) => update(row.key, { detailFr: value })} /><EditorInput label={t("template.detailEn")} value={row.detailEn} onChange={(value) => update(row.key, { detailEn: value })} /><EditorInput label={t("template.detailAr")} value={row.detailAr} onChange={(value) => update(row.key, { detailAr: value })} dir="rtl" /></div> : null}
      </li>)}</ol>
    </section>
    <div className="flex items-center justify-between gap-4 border-t pt-4"><p className="max-w-2xl text-sm text-muted-foreground">{t("template.saveHint")}</p><SubmitButton>{t("template.save")}</SubmitButton></div>
  </form>;
}

function Control({ label, children }: { label: string; children: React.ReactNode }) { return <div className="grid gap-1.5"><Label>{label}</Label>{children}</div>; }
function EditorInput({ label, value, onChange, required, dir }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; dir?: "rtl" }) { return <Control label={label}><Input value={value} onChange={(event) => onChange(event.target.value)} required={required} dir={dir ?? "auto"} /></Control>; }
function Area({ name, label, required, dir, rows = 3, defaultValue }: { name: string; label: string; required?: boolean; dir?: "rtl"; rows?: number; defaultValue?: string }) { return <div className="grid gap-1.5"><Label htmlFor={name}>{label}</Label><Textarea id={name} name={name} required={required} dir={dir ?? "auto"} rows={rows} defaultValue={defaultValue} /></div>; }

export function PublishFormTemplateButton({ versionId }: { versionId: string }) {
  const t = useTranslations("forms");
  const [state, action] = useActionState(publishFormTemplateAction, initialActionState);
  return <form action={action} className="grid gap-2"><input type="hidden" name="versionId" value={versionId} /><FormError error={state.error} /><SubmitButton size="sm">{t("template.publish")}</SubmitButton></form>;
}
