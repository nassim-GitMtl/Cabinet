"use client";

import { useActionState } from "react";
import { ClipboardCopyIcon, ExternalLinkIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormError, SubmitButton } from "@/components/form";
import { ButtonLink } from "@/components/button-link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { initialActionState } from "@/lib/action-state";
import type { LocalizedText } from "@/server/db/schema/_shared";
import {
  assignFormAction,
  cancelFormAssignmentAction,
  createFormTabletSessionAction,
  signFormAction,
  startFormCorrectionAction,
  withdrawFormResponseAction,
} from "../actions";

const local = (value: LocalizedText, locale: string) => value[locale as keyof LocalizedText] || value.fr || value.en || value.ar || "";

export function AssignForm({ patientId, templates, locale }: { patientId: string; templates: Array<{ id: string; title: LocalizedText; versionNo: number; category: string }>; locale: string }) {
  const t = useTranslations("forms");
  const [state, action] = useActionState(assignFormAction.bind(null, patientId), initialActionState);
  return <form action={action} className="grid gap-4 border-y py-5 lg:grid-cols-[1fr_12rem_1fr_auto] lg:items-end"><FormError error={state.error} />{state.ok ? <p role="status" className="text-sm text-success lg:col-span-4">{t("assignment.saved")}</p> : null}<div className="grid gap-1.5"><Label htmlFor="form-template">{t("assignment.template")}</Label><NativeSelect id="form-template" name="questionnaireVersionId" required><NativeSelectOption value="">{t("assignment.chooseTemplate")}</NativeSelectOption>{templates.map((template) => <NativeSelectOption key={template.id} value={template.id}>{local(template.title, locale)} · v{template.versionNo}</NativeSelectOption>)}</NativeSelect></div><div className="grid gap-1.5"><Label htmlFor="form-due">{t("assignment.dueDate")}</Label><Input id="form-due" name="dueDate" type="date" /></div><div className="grid gap-1.5"><Label htmlFor="form-note">{t("assignment.note")}</Label><Input id="form-note" name="note" dir="auto" /></div><SubmitButton>{t("assignment.assign")}</SubmitButton></form>;
}

export function TabletHandoff({ assignmentId }: { assignmentId: string }) {
  const t = useTranslations("forms");
  const [state, action] = useActionState(createFormTabletSessionAction.bind(null, assignmentId), initialActionState);
  const url = (state.data as { url?: string } | undefined)?.url;
  return <div className="grid gap-2"><form action={action}><SubmitButton variant="outline" size="sm"><ClipboardCopyIcon aria-hidden />{t("assignment.tablet")}</SubmitButton></form><FormError error={state.error} />{url ? <ButtonLink href={url} target="_blank" size="sm"><ExternalLinkIcon aria-hidden />{t("assignment.openTablet")}</ButtonLink> : null}</div>;
}

export function CancelAssignment({ patientId, assignmentId }: { patientId: string; assignmentId: string }) {
  const t = useTranslations("forms");
  const [state, action] = useActionState(cancelFormAssignmentAction.bind(null, patientId), initialActionState);
  return <details><summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">{t("assignment.cancel")}</summary><form action={action} className="mt-3 grid gap-2"><input type="hidden" name="assignmentId" value={assignmentId} /><Label htmlFor={`cancel-${assignmentId}`}>{t("assignment.cancelReason")}</Label><Textarea id={`cancel-${assignmentId}`} name="reason" required rows={2} dir="auto" /><FormError error={state.error} /><SubmitButton variant="destructive" size="sm">{t("assignment.confirmCancel")}</SubmitButton></form></details>;
}

export function StaffSignature({ patientId, responseId, signerName, language }: { patientId: string; responseId: string; signerName: string; language: "fr" | "en" | "ar" }) {
  const t = useTranslations("forms");
  const [state, action] = useActionState(signFormAction.bind(null, patientId), initialActionState);
  return <form action={action} className="grid gap-2"><input type="hidden" name="responseId" value={responseId} /><input type="hidden" name="signerName" value={signerName} /><input type="hidden" name="language" value={language} /><FormError error={state.error} />{state.ok ? <p role="status" className="text-xs text-success">{t("evidence.signed")}</p> : <SubmitButton size="sm">{t("evidence.staffSign", { name: signerName })}</SubmitButton>}</form>;
}

export function ResponseWorkflow({ patientId, responseId, withdrawn, corrected }: { patientId: string; responseId: string; withdrawn: boolean; corrected: boolean }) {
  const t = useTranslations("forms");
  const [withdrawState, withdrawAction] = useActionState(withdrawFormResponseAction.bind(null, patientId), initialActionState);
  const [correctState, correctAction] = useActionState(startFormCorrectionAction.bind(null, patientId), initialActionState);
  if (withdrawn || corrected) return null;
  return <div className="grid gap-4 md:grid-cols-2">
    <details><summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">{t("workflow.correct")}</summary><form action={correctAction} className="mt-3 grid gap-2"><input type="hidden" name="responseId" value={responseId} /><Label htmlFor={`correct-${responseId}`}>{t("workflow.correctionNote")}</Label><Textarea id={`correct-${responseId}`} name="note" rows={2} dir="auto" /><FormError error={correctState.error} /><SubmitButton variant="outline" size="sm">{t("workflow.startCorrection")}</SubmitButton></form></details>
    <details><summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">{t("workflow.withdraw")}</summary><form action={withdrawAction} className="mt-3 grid gap-2"><input type="hidden" name="responseId" value={responseId} /><Label htmlFor={`withdraw-${responseId}`}>{t("workflow.withdrawReason")}</Label><Textarea id={`withdraw-${responseId}`} name="reason" required rows={2} dir="auto" /><FormError error={withdrawState.error} /><SubmitButton variant="destructive" size="sm">{t("workflow.confirmWithdraw")}</SubmitButton></form></details>
  </div>;
}
