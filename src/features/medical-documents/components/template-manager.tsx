"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { PlusIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { initialActionState } from "@/lib/action-state";
import { saveTemplateAction } from "../actions";
import { MEDICAL_DOCUMENT_KINDS, MEDICAL_DOCUMENT_LANGUAGES, PLACEHOLDERS, type MedicalDocumentKind, type MedicalDocumentLanguage } from "../model";

export type ClinicTemplate = { id: string; kind: MedicalDocumentKind; language: MedicalDocumentLanguage; name: string; title: string; body: string; isActive: boolean };
type BuiltinText = { kind: MedicalDocumentKind; language: MedicalDocumentLanguage; title: string; body: string };

function TemplateForm({ template, builtins, onClose }: { template: ClinicTemplate | null; builtins: BuiltinText[]; onClose: () => void }) {
  const t = useTranslations("medicalDocuments");
  const [state, action] = useActionState(saveTemplateAction.bind(null, template?.id ?? null), initialActionState);
  const [kind, setKind] = useState<MedicalDocumentKind>(template?.kind ?? "sick_leave");
  const [language, setLanguage] = useState<MedicalDocumentLanguage>(template?.language ?? "fr");
  const [active, setActive] = useState(template?.isActive ?? true);
  // A new template starts from Cuspide's text for the chosen kind and language, until the doctor types their own.
  const [title, setTitle] = useState<string | null>(template?.title ?? null);
  const [body, setBody] = useState<string | null>(template?.body ?? null);
  const builtin = builtins.find((item) => item.kind === kind && item.language === language);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t("kind")} name="kind" value={kind} onChange={(event) => setKind(event.target.value as MedicalDocumentKind)} options={MEDICAL_DOCUMENT_KINDS.map((item) => ({ value: item, label: t(`kinds.${item}`) }))} />
        <SelectField label={t("language")} name="language" value={language} onChange={(event) => setLanguage(event.target.value as MedicalDocumentLanguage)} options={MEDICAL_DOCUMENT_LANGUAGES.map((item) => ({ value: item, label: t(`languages.${item}`) }))} />
      </div>
      <TextField label={t("templates.name")} name="name" required defaultValue={state.values?.name ?? template?.name} hint={t("templates.nameHint")} dir="auto" />
      <TextField label={t("title")} name="title" required value={title ?? builtin?.title ?? ""} onChange={(event) => setTitle(event.target.value)} dir="auto" />
      <TextAreaField label={t("body")} name="body" required rows={10} value={body ?? builtin?.body ?? ""} onChange={(event) => setBody(event.target.value)} dir={language === "ar" ? "rtl" : "ltr"} lang={language} />
      <div className="rounded-lg border bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
        <p className="mb-1.5">{t("templates.placeholdersHint")}</p>
        <p className="flex flex-wrap gap-x-3 gap-y-1" dir="ltr">{PLACEHOLDERS.map((key) => <code key={key} className="font-mono">[{key}]</code>)}</p>
      </div>
      {template ? (
        <div className="flex items-center gap-2">
          <Checkbox id="template-active" checked={active} onCheckedChange={(checked) => setActive(checked === true)} />
          <input type="hidden" name="isActive" value={active ? "true" : "false"} />
          <Label htmlFor="template-active">{t("templates.active")}</Label>
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
        <SubmitButton>{t("templates.save")}</SubmitButton>
      </div>
    </form>
  );
}

export function TemplateManager({ templates, builtins, canEdit }: { templates: ClinicTemplate[]; builtins: BuiltinText[]; canEdit: boolean }) {
  const t = useTranslations("medicalDocuments");
  const [editing, setEditing] = useState<{ template: ClinicTemplate | null } | null>(null);
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4 sm:px-5">
        <div>
          <h2 className="font-semibold">{t("templates.listTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("templates.listDescription")}</p>
        </div>
        {canEdit ? <Button size="sm" onClick={() => setEditing({ template: null })}><PlusIcon aria-hidden />{t("templates.new")}</Button> : null}
      </header>
      {templates.length ? (
        <ul className="divide-y">
          {templates.map((template) => (
            <li key={template.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="font-medium" dir="auto">{template.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{t(`kinds.${template.kind}`)} · {t(`languages.${template.language}`)}</p>
              </div>
              <div className="flex items-center gap-2">
                {!template.isActive ? <Badge variant="outline">{t("templates.inactive")}</Badge> : null}
                {canEdit ? <Button size="sm" variant="ghost" onClick={() => setEditing({ template })}>{t("templates.edit")}</Button> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">{t("templates.empty")}</p>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.template ? t("templates.editTitle") : t("templates.newTitle")}</DialogTitle>
            <DialogDescription>{t("templates.dialogDescription")}</DialogDescription>
          </DialogHeader>
          {editing ? <TemplateForm template={editing.template} builtins={builtins} onClose={() => setEditing(null)} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
