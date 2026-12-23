"use client";

import { useActionState, useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { initialActionState } from "@/lib/action-state";
import { wilayaOptions } from "@/lib/wilayas";
import { saveCorrespondentAction } from "../actions";
import { CORRESPONDENT_KINDS, type CorrespondentKind } from "../model";

export type CorrespondentView = {
  id: string;
  kind: CorrespondentKind;
  name: string;
  specialty: string | null;
  wilayaCode: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  isActive: boolean;
  referrals: number;
};

/** Add or edit one correspondent. `onSaved` receives the id and name (used to pick a new entry at once). */
export function CorrespondentForm({
  correspondent,
  defaultKind = "doctor",
  onSaved,
  onCancel,
}: {
  correspondent: CorrespondentView | null;
  defaultKind?: CorrespondentKind;
  onSaved: (saved: { id: string; name: string }) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("correspondence");
  const locale = useLocale();
  const [state, action] = useActionState(saveCorrespondentAction.bind(null, correspondent?.id ?? null), initialActionState);
  useEffect(() => {
    if (state.ok && state.data) onSaved(state.data as { id: string; name: string });
  }, [state.ok, state.data, onSaved]);
  const value = (key: keyof CorrespondentView) => state.values?.[key] ?? (correspondent?.[key] as string | null | undefined) ?? undefined;
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={t("fields.kind")}
          name="kind"
          defaultValue={value("kind") ?? defaultKind}
          options={CORRESPONDENT_KINDS.map((kind) => ({ value: kind, label: t(`kinds.${kind}`) }))}
        />
        <TextField label={t("fields.name")} name="name" required defaultValue={value("name")} hint={t("fields.nameHint")} dir="auto" />
        <TextField label={t("fields.specialty")} name="specialty" defaultValue={value("specialty")} dir="auto" />
        <SelectField
          label={t("fields.wilaya")}
          name="wilayaCode"
          defaultValue={value("wilayaCode") ?? ""}
          placeholder={t("fields.noWilaya")}
          options={wilayaOptions(locale)}
        />
        <TextField label={t("fields.phone")} name="phone" type="tel" defaultValue={value("phone")} dir="ltr" />
        <TextField label={t("fields.email")} name="email" type="email" defaultValue={value("email")} dir="ltr" />
      </div>
      <TextField label={t("fields.address")} name="address" defaultValue={value("address")} dir="auto" />
      <TextAreaField label={t("fields.notes")} name="notes" rows={2} defaultValue={value("notes")} hint={t("fields.notesHint")} dir="auto" />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>{t("cancel")}</Button>
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}
