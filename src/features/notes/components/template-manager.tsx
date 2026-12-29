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
import { saveNoteTemplateAction } from "../actions";

const KINDS = ["consultation", "progress", "procedure", "post_op", "referral", "other"] as const;
const SECTIONS = ["chiefComplaint", "observations", "assessment", "plan", "performedWork"] as const;
type Section = (typeof SECTIONS)[number];

export type NoteTemplateRow = {
  id: string;
  name: string;
  kind: (typeof KINDS)[number];
  specialty: string | null;
  body: Partial<Record<Section, string>>;
  isActive: boolean;
};

function TemplateForm({ template, specialties, onClose }: {
  template: NoteTemplateRow | null;
  specialties: { value: string; label: string }[];
  onClose: () => void;
}) {
  const t = useTranslations("notes");
  const [state, action] = useActionState(saveNoteTemplateAction.bind(null, template?.id ?? null), initialActionState);
  const [active, setActive] = useState(template?.isActive ?? true);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  const value = (key: string) => state.values?.[key];
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <TextField label={t("templates.name")} name="name" required maxLength={120} dir="auto"
        defaultValue={value("name") ?? template?.name} error={state.fieldErrors?.name} />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <SelectField label={t("kind")} name="kind" defaultValue={value("kind") ?? template?.kind ?? "consultation"} error={state.fieldErrors?.kind}
          options={KINDS.map((kind) => ({ value: kind, label: t(`kinds.${kind}`) }))} />
        <SelectField label={t("templates.specialty")} name="specialty" defaultValue={value("specialty") ?? template?.specialty ?? ""}
          error={state.fieldErrors?.specialty} hint={t("templates.specialtyHint")}
          options={[{ value: "", label: t("templates.allSpecialties") }, ...specialties]} />
      </div>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium">{t("templates.sectionsTitle")}</legend>
        {SECTIONS.map((section) => (
          <TextAreaField key={section} label={t(`sections.${section}`)} name={section} rows={section === "observations" ? 5 : 3} maxLength={4000}
            dir="auto" defaultValue={value(section) ?? template?.body[section] ?? ""} />
        ))}
      </fieldset>
      {template ? (
        <div className="flex items-center gap-2">
          <Checkbox id="note-template-active" checked={active} onCheckedChange={(checked) => setActive(checked === true)} />
          <input type="hidden" name="isActive" value={active ? "true" : "false"} />
          <Label htmlFor="note-template-active">{t("templates.active")}</Label>
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("templates.cancel")}</Button>
        <SubmitButton>{t("templates.save")}</SubmitButton>
      </div>
    </form>
  );
}

/** Settings → Note templates: the clinic's templates, grouped by the specialty they serve when it practises several. */
export function NoteTemplateManager({ templates, specialties, canEdit }: {
  templates: NoteTemplateRow[];
  specialties: { value: string; label: string }[];
  canEdit: boolean;
}) {
  const t = useTranslations("notes");
  const [editing, setEditing] = useState<{ template: NoteTemplateRow | null; stamp: number } | null>(null);
  const specialtyLabel = (key: string | null) => specialties.find((item) => item.value === key)?.label ?? t("templates.allSpecialties");
  // Templates for every specialty first, then one group per practised specialty (a removed one keeps its own group).
  const keys = [null, ...specialties.map((item) => item.value), ...templates.map((row) => row.specialty)];
  const groups = [...new Set(keys)]
    .map((key) => ({ key, rows: templates.filter((row) => row.specialty === key) }))
    .filter((group) => group.rows.length > 0);
  const grouped = groups.length > 1;
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="font-semibold">{t("templates.listTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("templates.listDescription")}</p>
        </div>
        {canEdit ? (
          <Button size="sm" onClick={() => setEditing({ template: null, stamp: Date.now() })}><PlusIcon aria-hidden />{t("templates.new")}</Button>
        ) : null}
      </header>
      {groups.length ? groups.map((group) => (
        <div key={group.key ?? "all"}>
          {grouped ? (
            <h3 className="flex items-baseline justify-between gap-3 border-b bg-muted/30 px-4 py-2 text-sm font-medium sm:px-5">
              {specialtyLabel(group.key)}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">{t("templates.count", { count: group.rows.length })}</span>
            </h3>
          ) : null}
          <ul className="divide-y border-b last:border-b-0">
            {group.rows.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="truncate font-medium" dir="auto">{row.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t(`kinds.${row.kind}`)}{grouped ? null : <> · {specialtyLabel(row.specialty)}</>}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {!row.isActive ? <Badge variant="outline">{t("templates.inactive")}</Badge> : null}
                  {canEdit ? <Button size="sm" variant="ghost" onClick={() => setEditing({ template: row, stamp: Date.now() })}>{t("templates.edit")}</Button> : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )) : <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">{t("templates.empty")}</p>}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.template ? t("templates.editTitle") : t("templates.newTitle")}</DialogTitle>
            <DialogDescription>{t("templates.dialogDescription")}</DialogDescription>
          </DialogHeader>
          {editing ? <TemplateForm key={editing.stamp} template={editing.template} specialties={specialties} onClose={() => setEditing(null)} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
