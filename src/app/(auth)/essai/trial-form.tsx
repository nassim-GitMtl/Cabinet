"use client";

import { useActionState, useState } from "react";
import { CheckCircle2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { ButtonLink } from "@/components/button-link";
import { SpecialtyPicker } from "@/components/app/specialty-picker";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { submitTrialRequestAction } from "@/features/trials/actions";
import { initialActionState } from "@/lib/action-state";
import { CLINIC_SOURCES } from "@/lib/clinic-acquisition";

/** `referralCode`: from a referral link (/essai?ref=CODE), sent along unseen; an unknown code is simply ignored. */
export function TrialForm({ referralCode }: { referralCode: string | null }) {
  const t = useTranslations("trial");
  const tSpecialties = useTranslations("specialties");
  const locale = useLocale();
  const [state, action] = useActionState(submitTrialRequestAction, initialActionState);
  const [source, setSource] = useState(state.values?.source ?? (referralCode ? "colleague" : ""));
  if (state.ok) {
    const activationPath = (state.data as { activationPath?: string } | undefined)?.activationPath;
    return <div role="status" className="rounded-lg border border-success/35 bg-success/5 p-5">
      <p className="flex items-center gap-2 font-medium"><CheckCircle2Icon className="size-5 text-success" strokeWidth={1.75} aria-hidden />{t(activationPath ? "readyTitle" : "sentTitle")}</p>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{t(activationPath ? "readyBody" : "sentBody")}</p>
      {activationPath ? <ButtonLink href={activationPath} className="mt-4">{t("activate")}</ButtonLink> : null}
    </div>;
  }
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  return <form action={action} className="grid gap-x-4 gap-y-5 sm:grid-cols-2" noValidate>
    <div className="sm:col-span-2"><FormError error={state.error} /></div>
    <input type="hidden" name="locale" value={locale} />
    {referralCode ? <input type="hidden" name="ref" value={referralCode} /> : null}
    {/* Left empty by people; robots fill it in. */}
    <div hidden aria-hidden><label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label></div>
    <TextField fieldClassName="sm:col-span-2" label={t("clinicName")} name="clinicName" required autoComplete="organization" maxLength={160} defaultValue={v.clinicName} error={e.clinicName} />
    <SpecialtyPicker className="sm:col-span-2" defaultValue={v.practiceSpecialties ?? ["dentistry"]} hint={tSpecialties("hint")} error={e.practiceSpecialties} />
    <TextField label={t("contactName")} name="contactName" required autoComplete="name" maxLength={120} defaultValue={v.contactName} error={e.contactName} />
    <TextField label={t("phone")} name="phone" type="tel" inputMode="tel" required autoComplete="tel" dir="ltr" className="text-start rtl:text-end" placeholder="0550 12 34 56" defaultValue={v.phone} error={e.phone} />
    <TextField label={t("email")} name="email" type="email" inputMode="email" required autoComplete="email" dir="ltr" className="text-start rtl:text-end" maxLength={200} defaultValue={v.email} error={e.email} />
    <TextField label={t("city")} name="city" optionalLabel autoComplete="address-level2" maxLength={120} defaultValue={v.city} error={e.city} />
    <TextField label={t("practitioners")} name="practitioners" type="number" inputMode="numeric" min={1} max={100} optionalLabel defaultValue={v.practitioners} error={e.practitioners} />
    <SelectField label={t("source")} name="source" required value={source} onChange={(e) => setSource(e.target.value)} placeholder={t("sourcePlaceholder")}
      options={CLINIC_SOURCES.map((value) => ({ value, label: t(`sources.${value}`) }))} error={e.source} />
    {source === "other"
      ? <TextField label={t("sourceDetail")} name="sourceDetail" optionalLabel maxLength={120} defaultValue={v.sourceDetail} error={e.sourceDetail} />
      : <div className="hidden sm:block" />}
    <TextAreaField fieldClassName="sm:col-span-2" label={t("message")} name="message" optionalLabel rows={3} maxLength={1000} hint={t("messageHint")} defaultValue={v.message} error={e.message} />
    <p className="text-xs leading-5 text-muted-foreground sm:col-span-2">{t("privacy")}</p>
    <SubmitButton className="min-h-11 sm:col-span-2">{t("submit")}</SubmitButton>
  </form>;
}
