"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { FileTextIcon, PlusIcon, PrinterIcon } from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { initialActionState } from "@/lib/action-state";
import { formatDateOnly } from "@/lib/dates";
import { cancelDocumentAction, issueDocumentAction } from "../actions";
import {
  builtinTemplateId,
  isolatedNumber,
  KIND_FIELDS,
  leaveEndDate,
  MEDICAL_DOCUMENT_KINDS,
  MEDICAL_DOCUMENT_LANGUAGES,
  renderTemplate,
  type DocumentFieldKey,
  type MedicalDocumentKind,
  type MedicalDocumentLanguage,
} from "../model";

export type DocumentTemplate = {
  id: string;
  kind: MedicalDocumentKind;
  language: MedicalDocumentLanguage;
  name: string | null;
  title: string;
  body: string;
};

export type DocumentRow = {
  id: string;
  kind: MedicalDocumentKind;
  language: MedicalDocumentLanguage;
  number: string;
  title: string;
  issuedOn: string;
  doctor: string;
  authoredByMe: boolean;
  status: "valid" | "cancelled" | "replaced";
  replacedByNumber: string | null;
  replacesNumber: string | null;
  cancelReason: string | null;
  fields: Record<string, string | number | boolean>;
  body: string;
  templateId: string | null;
  templateName: string;
};

/** What the dialog fills the placeholders with before the text is issued (the server fills them the same way). */
export type PreviewValues = {
  patient: string;
  patientAr: string | null;
  birthDate: string | null;
  age: string | null;
  date: string;
  doctor: string;
  clinic: string;
};

const DATE_FIELDS: readonly DocumentFieldKey[] = ["startDate", "factsDate", "dueDate"];
const NUMBER_FIELDS: readonly DocumentFieldKey[] = ["days", "ittDays", "gestationWeeks"];

function shownFields(kind: MedicalDocumentKind, fields: Partial<Record<DocumentFieldKey, string>>) {
  const shown: Record<string, string> = {};
  for (const key of KIND_FIELDS[kind]) {
    const value = fields[key]?.trim();
    if (!value || key === "extension") continue;
    shown[key] = DATE_FIELDS.includes(key) && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDateOnly(value) : value;
  }
  const days = Number(fields.days);
  if (kind === "sick_leave" && fields.startDate && /^\d{4}-\d{2}-\d{2}$/.test(fields.startDate) && Number.isInteger(days) && days >= 1 && days <= 365) {
    shown.endDate = formatDateOnly(leaveEndDate(fields.startDate, days));
  }
  return shown;
}

function IssueForm({ patientId, appointmentId, templates, preview, defaultLanguage, today, replacing, onClose }: {
  patientId: string;
  appointmentId: string | null;
  templates: DocumentTemplate[];
  preview: PreviewValues;
  defaultLanguage: MedicalDocumentLanguage;
  today: string;
  replacing: DocumentRow | null;
  onClose: () => void;
}) {
  const t = useTranslations("medicalDocuments");
  const [state, action] = useActionState(issueDocumentAction.bind(null, patientId), initialActionState);
  const [kind, setKind] = useState<MedicalDocumentKind>(replacing?.kind ?? "sick_leave");
  const [language, setLanguage] = useState<MedicalDocumentLanguage>(replacing?.language ?? defaultLanguage);
  const [templateId, setTemplateId] = useState(replacing?.templateId ?? builtinTemplateId(replacing?.kind ?? "sick_leave"));
  const [fields, setFields] = useState<Partial<Record<DocumentFieldKey, string>>>(() => {
    if (!replacing) return { startDate: today };
    return Object.fromEntries(Object.entries(replacing.fields).map(([key, value]) => [key, String(value)]));
  });
  // A replacement starts from the issued text; a new document from the template, re-rendered until the doctor edits it.
  const [editedBody, setEditedBody] = useState<string | null>(replacing?.body ?? null);
  const [editedTitle, setEditedTitle] = useState<string | null>(replacing?.title ?? null);

  const options = templates.filter((template) => template.kind === kind && template.language === language);
  const template = options.find((option) => option.id === templateId) ?? options[0];
  const values = useMemo(() => ({
    patient: language === "ar" ? preview.patientAr ?? preview.patient : preview.patient,
    birthDate: preview.birthDate,
    age: preview.age,
    date: preview.date,
    doctor: preview.doctor,
    clinic: preview.clinic,
    ...shownFields(kind, fields),
  }), [language, preview, kind, fields]);
  const body = editedBody ?? (template ? renderTemplate(template.body, values) : "");
  const title = editedTitle ?? template?.title ?? "";
  const issued = state.ok ? (state.data as { id: string; number: string }) : null;

  if (issued) {
    return (
      <div className="space-y-4">
        <p className="text-sm">{t("issue.done", { number: isolatedNumber(issued.number) })}</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>{t("close")}</Button>
          <ButtonLink href={`/print/medical-documents/${issued.id}`} target="_blank" rel="noopener"><PrinterIcon aria-hidden />{t("print")}</ButtonLink>
        </div>
      </div>
    );
  }

  const resetText = () => { setEditedBody(null); setEditedTitle(null); };
  const chooseKind = (next: MedicalDocumentKind) => { setKind(next); setTemplateId(builtinTemplateId(next)); resetText(); };
  const chooseLanguage = (next: MedicalDocumentLanguage) => { setLanguage(next); setTemplateId(builtinTemplateId(kind)); resetText(); };
  const setField = (key: DocumentFieldKey, value: string) => setFields((current) => ({ ...current, [key]: value }));

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="appointmentId" value={appointmentId ?? ""} />
      <input type="hidden" name="replacesId" value={replacing?.id ?? ""} />
      <input type="hidden" name="templateId" value={template?.id ?? ""} />
      <FormError error={state.error} />
      {replacing ? <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">{t("replace.notice", { number: isolatedNumber(replacing.number) })}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t("kind")} name="kind" value={kind} onChange={(event) => chooseKind(event.target.value as MedicalDocumentKind)} options={MEDICAL_DOCUMENT_KINDS.map((item) => ({ value: item, label: t(`kinds.${item}`) }))} />
        <SelectField label={t("language")} name="language" value={language} onChange={(event) => chooseLanguage(event.target.value as MedicalDocumentLanguage)} options={MEDICAL_DOCUMENT_LANGUAGES.map((item) => ({ value: item, label: t(`languages.${item}`) }))} />
      </div>
      {options.length > 1 ? (
        <SelectField label={t("template")} name="templateChoice" value={template?.id ?? ""} onChange={(event) => { setTemplateId(event.target.value); resetText(); }} options={options.map((option) => ({ value: option.id, label: option.name ?? t("builtinName") }))} />
      ) : null}

      {KIND_FIELDS[kind].length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {KIND_FIELDS[kind].map((key) => key === "extension" ? (
            <div key={key} className="flex items-center gap-2 self-end pb-2">
              <Checkbox id="document-extension" checked={fields.extension === "true"} onCheckedChange={(checked) => setField("extension", checked ? "true" : "")} />
              <input type="hidden" name="extension" value={fields.extension === "true" ? "true" : ""} />
              <Label htmlFor="document-extension">{t("fields.extension")}</Label>
            </div>
          ) : (
            <TextField
              key={key}
              label={key === "purpose" ? t(`fields.purposeFor.${kind}`) : t(`fields.${key}`)}
              name={key}
              type={DATE_FIELDS.includes(key) ? "date" : key === "time" ? "time" : "text"}
              inputMode={NUMBER_FIELDS.includes(key) ? "numeric" : undefined}
              required={(kind === "sick_leave" && (key === "startDate" || key === "days")) || (kind === "injury" && key === "ittDays")}
              optionalLabel={!((kind === "sick_leave" && (key === "startDate" || key === "days")) || (kind === "injury" && key === "ittDays"))}
              value={fields[key] ?? ""}
              onChange={(event) => setField(key, event.target.value)}
              fieldClassName={key === "purpose" || key === "recipient" ? "sm:col-span-2" : undefined}
            />
          ))}
        </div>
      ) : null}

      <TextField label={t("title")} name="title" required value={title} onChange={(event) => setEditedTitle(event.target.value)} dir="auto" />
      <TextAreaField
        label={t("body")}
        name="body"
        required
        rows={9}
        value={body}
        onChange={(event) => setEditedBody(event.target.value)}
        dir={language === "ar" ? "rtl" : "ltr"}
        lang={language}
        hint={editedBody !== null ? <button type="button" className="underline underline-offset-2" onClick={resetText}>{t("resetText")}</button> : t("bodyHint")}
      />
      {replacing ? <TextAreaField label={t("replace.reason")} name="replaceReason" required rows={2} defaultValue={state.values?.replaceReason} /> : null}
      <p className="text-xs text-muted-foreground">{t("issue.immutable")}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
        <SubmitButton>{replacing ? t("replace.submit") : t("issue.submit")}</SubmitButton>
      </div>
    </form>
  );
}

function CancelForm({ row, patientId, onClose }: { row: DocumentRow; patientId: string; onClose: () => void }) {
  const t = useTranslations("medicalDocuments");
  const [state, action] = useActionState(cancelDocumentAction.bind(null, row.id, patientId), initialActionState);
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextAreaField label={t("cancelDocument.reason")} name="reason" required rows={3} defaultValue={state.values?.reason} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>{t("close")}</Button>
        <SubmitButton variant="destructive">{t("cancelDocument.submit")}</SubmitButton>
      </div>
    </form>
  );
}

export function MedicalDocumentsSection({ patientId, appointmentId = null, canIssue, canManageOthers, defaultLanguage, templates, preview, today, documents }: {
  patientId: string;
  /** Set in the visit cockpit: documents join that appointment's encounter. */
  appointmentId?: string | null;
  /** The signed-in member is an active practitioner allowed to sign, and the file is open. */
  canIssue: boolean;
  /** The clinic owner may withdraw or replace a colleague's document. */
  canManageOthers: boolean;
  defaultLanguage: MedicalDocumentLanguage;
  templates: DocumentTemplate[];
  preview: PreviewValues;
  today: string;
  documents: DocumentRow[];
}) {
  const t = useTranslations("medicalDocuments");
  const [issuing, setIssuing] = useState<{ replacing: DocumentRow | null } | null>(null);
  const [cancelling, setCancelling] = useState<DocumentRow | null>(null);
  const mayChange = (row: DocumentRow) => row.status === "valid" && ((row.authoredByMe && canIssue) || canManageOthers);

  return (
    <section className="overflow-hidden rounded-xl border bg-card" aria-labelledby="medical-documents-title">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4 sm:px-5">
        <div>
          <h2 id="medical-documents-title" className="flex items-center gap-2 font-semibold"><FileTextIcon className="size-4 text-muted-foreground" aria-hidden />{t("sectionTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("sectionDescription")}</p>
        </div>
        {canIssue ? <Button size="sm" onClick={() => setIssuing({ replacing: null })}><PlusIcon aria-hidden />{t("new")}</Button> : null}
      </header>
      {documents.length ? (
        <ul className="divide-y">
          {documents.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="font-medium" dir="auto">{row.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  <bdi dir="ltr" className="font-mono tabular-nums">{row.number}</bdi> · {t(`kinds.${row.kind}`)} · <span className="tabular-nums">{formatDateOnly(row.issuedOn)}</span> · <bdi className="whitespace-nowrap">{row.doctor}</bdi>
                </p>
                {row.status !== "valid" || row.replacesNumber ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {row.status === "cancelled" ? <Badge variant="outline" className="border-destructive/40 text-destructive">{t("status.cancelled")}</Badge> : null}
                    {row.status === "replaced" ? <Badge variant="outline">{t("status.replacedBy", { number: isolatedNumber(row.replacedByNumber ?? "") })}</Badge> : null}
                    {row.replacesNumber ? <span>{t("status.replaces", { number: isolatedNumber(row.replacesNumber) })}</span> : null}
                    {row.status === "cancelled" && row.cancelReason ? <span dir="auto">{row.cancelReason}</span> : null}
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <ButtonLink href={`/print/medical-documents/${row.id}`} target="_blank" rel="noopener" variant="ghost" size="sm"><PrinterIcon aria-hidden />{t("print")}</ButtonLink>
                {mayChange(row) && canIssue ? <Button size="sm" variant="ghost" onClick={() => setIssuing({ replacing: row })}>{t("replace.action")}</Button> : null}
                {mayChange(row) ? <Button size="sm" variant="ghost" onClick={() => setCancelling(row)}>{t("cancelDocument.action")}</Button> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">{t("empty")}</p>
      )}

      <Dialog open={issuing !== null} onOpenChange={(open) => !open && setIssuing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{issuing?.replacing ? t("replace.title") : t("issue.title")}</DialogTitle>
            <DialogDescription>{t("issue.description")}</DialogDescription>
          </DialogHeader>
          {issuing ? <IssueForm patientId={patientId} appointmentId={appointmentId} templates={templates} preview={preview} defaultLanguage={defaultLanguage} today={today} replacing={issuing.replacing} onClose={() => setIssuing(null)} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={cancelling !== null} onOpenChange={(open) => !open && setCancelling(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("cancelDocument.title", { number: isolatedNumber(cancelling?.number ?? "") })}</DialogTitle>
            <DialogDescription>{t("cancelDocument.description")}</DialogDescription>
          </DialogHeader>
          {cancelling ? <CancelForm row={cancelling} patientId={patientId} onClose={() => setCancelling(null)} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
