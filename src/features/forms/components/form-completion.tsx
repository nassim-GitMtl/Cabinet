"use client";

import { useActionState, useState } from "react";
import { CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormError, SubmitButton } from "@/components/form";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { initialActionState } from "@/lib/action-state";
import { cn } from "@/lib/utils";
import type { Question } from "@/server/db/schema";
import type { LocalizedText } from "@/server/db/schema/_shared";
import { completeFormAsStaffAction, completeFormFromTabletAction } from "../actions";

const VALUES = ["yes", "no", "unknown", "declined"] as const;
const local = (value: LocalizedText | null, locale: string) => value?.[locale as keyof LocalizedText] || value?.fr || value?.en || value?.ar || "";

export function AssignedFormCompletion({ mode, reference, patientId, category, title, description, consentText, questions, locale }: {
  mode: "staff" | "tablet";
  reference: string;
  patientId?: string;
  category: "intake" | "clinical" | "consent";
  title: LocalizedText;
  description: LocalizedText;
  consentText: LocalizedText | null;
  questions: Question[];
  locale: string;
}) {
  const t = useTranslations("forms");
  const actionFn = mode === "tablet"
    ? completeFormFromTabletAction.bind(null, reference)
    : completeFormAsStaffAction.bind(null, patientId!, reference);
  const [state, action] = useActionState(actionFn, initialActionState);
  const [values, setValues] = useState<Record<string, string>>({});
  if (state.ok) return <section role="status" className="border-y py-12 text-center"><CheckIcon className="mx-auto mb-4 size-8 text-success" aria-hidden /><h2 className="text-xl font-medium">{t("completion.saved")}</h2><p className="mt-2 text-sm text-muted-foreground">{t("completion.savedHint")}</p></section>;

  return <form action={action} className="space-y-8" noValidate>
    <input type="hidden" name="language" value={locale} />
    <FormError error={state.error} />
    <header className="border-b pb-6"><p className="text-sm text-muted-foreground">{t(`category.${category}`)}</p><h1 className="mt-1 text-2xl font-medium" dir="auto">{local(title, locale)}</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground" dir="auto">{local(description, locale)}</p></header>
    {category === "consent" && consentText ? <section className="border-s-2 border-primary ps-5"><h2 className="mb-3 text-lg font-medium">{t("completion.consentTitle")}</h2><p className="max-w-4xl whitespace-pre-wrap text-sm leading-7" dir="auto">{local(consentText, locale)}</p></section> : null}
    <ol className="divide-y border-y">{questions.map((question, index) => <li key={question.id} className="py-5"><fieldset><legend className="mb-3 font-medium"><span className="me-2 tabular-nums text-muted-foreground">{String(index + 1).padStart(2, "0")}</span><span dir="auto">{local(question.label, locale)}</span></legend>
      {question.kind === "yes_no" ? <><div className="flex flex-wrap gap-2">{VALUES.map((value) => <label key={value} className={cn("inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition-colors", values[question.id] === value ? "border-primary bg-accent font-medium" : "hover:bg-muted")}><input type="radio" name={`q_${question.id}`} value={value} checked={values[question.id] === value} onChange={() => setValues((current) => ({ ...current, [question.id]: value }))} />{t(`values.${value}`)}</label>)}</div>{values[question.id] === "yes" && question.detailPrompt ? <Textarea name={`d_${question.id}`} rows={2} className="mt-3" dir="auto" aria-label={local(question.detailPrompt, locale)} placeholder={local(question.detailPrompt, locale)} /> : null}</> : <Textarea name={`t_${question.id}`} rows={3} dir="auto" aria-label={local(question.label, locale)} />}
    </fieldset></li>)}</ol>
    <section className="grid gap-4 border-y py-5 md:grid-cols-2"><div className="grid gap-1.5"><Label htmlFor="patient-signer">{t("completion.patientSigner")}{category === "consent" ? <span className="text-destructive"> *</span> : null}</Label><Input id="patient-signer" name="patientSignerName" required={category === "consent"} autoComplete="name" dir="auto" /><p className="text-xs text-muted-foreground">{t("completion.typedSignature")}</p></div><div className="grid gap-1.5"><Label htmlFor="witness-signer">{t("completion.witnessSigner")}</Label><Input id="witness-signer" name="witnessSignerName" autoComplete="name" dir="auto" /><p className="text-xs text-muted-foreground">{t("completion.witnessOptional")}</p></div></section>
    <div className="flex items-start gap-3"><Checkbox id="form-ack" name="acknowledged" /><Label htmlFor="form-ack" className="max-w-3xl text-sm font-normal leading-6">{t("completion.acknowledgement")}</Label></div>
    <div className="flex justify-end border-t pt-4"><SubmitButton size="lg">{t("completion.submit")}</SubmitButton></div>
  </form>;
}
