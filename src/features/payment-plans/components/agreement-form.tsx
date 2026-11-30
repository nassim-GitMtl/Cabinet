"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FormError, SelectField, SubmitButton, TextField, useErrorText } from "@/components/form";
import { DialogButton } from "@/features/billing/components/billing-dialogs";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { signPaymentScheduleAgreementAction } from "../actions";

type Props = {
  scheduleId: string;
  patientId: string;
  planId: string;
  defaultSignerName: string;
  label: string;
  title: string;
  description: string;
};

export function PaymentAgreementDialog({ label, title, description, ...props }: Props) {
  return (
    <DialogButton label={label} title={title} description={description} variant="default">
      {(close) => <PaymentAgreementForm {...props} onDone={close} />}
    </DialogButton>
  );
}

function PaymentAgreementForm({ scheduleId, patientId, planId, defaultSignerName, onDone }: Omit<Props, "label" | "title" | "description"> & { onDone: () => void }) {
  const t = useTranslations("paymentPlans.agreement");
  const router = useRouter();
  const errorText = useErrorText();
  const [language, setLanguage] = useState("fr");
  const [state, action] = useActionState(async (previous: ActionState, data: FormData) => {
    const result = await signPaymentScheduleAgreementAction(scheduleId, patientId, planId, previous, data);
    if (result.ok) { router.refresh(); onDone(); }
    return result;
  }, initialActionState);
  const acceptedError = errorText(state.fieldErrors?.accepted);
  return <form action={action} className="space-y-4" noValidate>
    <FormError error={state.error} />
    <SelectField label={t("language")} name="language" value={language} onChange={(event) => setLanguage(event.target.value)} required options={[
      { value: "fr", label: t("languages.fr") },
      { value: "ar", label: t("languages.ar") },
      { value: "bilingual", label: t("languages.bilingual") },
    ]} />
    <section className="rounded-lg border bg-muted/25 p-3 text-sm leading-relaxed">
      {language !== "ar" ? <p lang="fr" dir="ltr">{t("termsFr")}</p> : null}
      {language === "bilingual" ? <div className="my-3 border-t" /> : null}
      {language !== "fr" ? <p lang="ar" dir="rtl">{t("termsAr")}</p> : null}
    </section>
    <TextField label={t("signerName")} name="signerName" required defaultValue={state.values?.signerName ?? defaultSignerName} maxLength={200} autoComplete="name" />
    <TextField label={t("relationship")} name="signerRelationship" optionalLabel defaultValue={state.values?.signerRelationship} maxLength={200} hint={t("relationshipHint")} />
    <TextField label={t("witness")} name="witnessName" optionalLabel defaultValue={state.values?.witnessName} maxLength={200} />
    <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
      <input type="checkbox" name="accepted" value="yes" required className="mt-0.5 size-4 shrink-0 accent-primary" defaultChecked={state.values?.accepted === "yes"} />
      <span>{t("confirm")}</span>
    </label>
    {acceptedError ? <p className="text-xs font-medium text-destructive">{acceptedError}</p> : null}
    <p className="text-xs text-muted-foreground">{t("immutableHint")}</p>
    <SubmitButton className="w-full">{t("sign")}</SubmitButton>
  </form>;
}
