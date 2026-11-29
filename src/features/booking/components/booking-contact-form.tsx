"use client";

import { ACQUISITION_CHANNELS } from "@/lib/acquisition";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField, useErrorText } from "@/components/form";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { initialActionState } from "@/lib/action-state";
import { submitBookingAction } from "../actions";

export function BookingContactForm({ token, slot }: { token: string; slot: { typeId: string; providerId: string; date: string; time: string } }) {
  const t = useTranslations("booking");
  const ta = useTranslations("acquisition");
  const errorText = useErrorText();
  const [state, action] = useActionState(submitBookingAction.bind(null, token, slot), initialActionState);
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      {state.error ? (
        <div className="sm:col-span-2">
          <FormError error={state.error} />
        </div>
      ) : null}
      {/* Honeypot: hidden from people, tempting for bots. */}
      <div aria-hidden className="absolute -start-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <TextField fieldClassName="sm:col-span-2" label={t("contactName")} name="contactName" required autoComplete="name" defaultValue={v.contactName} error={fe.contactName} />
      <TextField label={t("contactPhone")} name="contactPhone" type="tel" inputMode="tel" required autoComplete="tel" defaultValue={v.contactPhone} error={fe.contactPhone} hint={t("phoneHint")} dir="ltr" className="text-start rtl:text-end" />
      <TextField label={t("contactEmail")} name="contactEmail" type="email" inputMode="email" optionalLabel autoComplete="email" defaultValue={v.contactEmail} dir="ltr" className="text-start rtl:text-end" />
      <SelectField
        label={t("existing")}
        name="existing"
        defaultValue={v.existing ?? "no"}
        options={[
          { value: "no", label: t("existingNo") },
          { value: "yes", label: t("existingYes") },
        ]}
      />
      <SelectField
        label={ta("questionPublic")}
        name="acquisitionChannel"
        optionalLabel
        placeholder={ta("preferNotToSay")}
        defaultValue={v.acquisitionChannel}
        options={ACQUISITION_CHANNELS.map((c) => ({ value: c, label: ta(`channelsPublic.${c}`) }))}
      />
      <TextAreaField fieldClassName="sm:col-span-2" label={t("message")} name="message" optionalLabel rows={3} defaultValue={v.message} hint={t("messageHint")} />
      <div className="flex items-start gap-3 rounded-sm border p-3 sm:col-span-2">
        <Checkbox id="booking-consent" name="consent" defaultChecked={v.consent === "on"} aria-invalid={fe.consent ? true : undefined} />
        <Label htmlFor="booking-consent" className="text-sm leading-snug font-normal">
          {t("consent")}
        </Label>
      </div>
      {fe.consent ? <p className="text-xs font-medium text-destructive sm:col-span-2">{errorText("required")}</p> : null}
      <SubmitButton size="lg" className="w-full sm:w-fit">
        {t("submit")}
      </SubmitButton>
      <p className="self-center text-xs leading-5 text-muted-foreground">{t("pendingNote")}</p>
    </form>
  );
}
