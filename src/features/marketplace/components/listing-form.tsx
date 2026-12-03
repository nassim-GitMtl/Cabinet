"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { DialogButton } from "@/features/billing/components/billing-dialogs";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { MARKETPLACE_CATEGORIES } from "@/lib/marketplace";
import { wilayaOptions } from "@/lib/wilayas";
import { submitListingAction } from "../actions";

export type ListingFormValues = {
  category: string; name: string; wilaya: string; locality: string | null; address: string | null;
  phone: string; whatsapp: string | null; email: string | null; description: string | null;
};

/** Fields shared by the clinic's proposal and the operator's listing form. */
export function ListingFields({ state, listing, defaultWilaya }: { state: ActionState; listing?: ListingFormValues; defaultWilaya?: string | null }) {
  const t = useTranslations("marketplace");
  const locale = useLocale();
  const v = state.values;
  const e = state.fieldErrors;
  return (
    <>
      <SelectField
        label={t("form.category")}
        name="category"
        required
        placeholder={t("form.choose")}
        options={MARKETPLACE_CATEGORIES.map((c) => ({ value: c, label: t(`categories.${c}`) }))}
        defaultValue={v?.category ?? listing?.category ?? ""}
        error={e?.category}
      />
      <TextField label={t("form.name")} name="name" required maxLength={160} hint={t("form.nameHint")} defaultValue={v?.name ?? listing?.name ?? ""} error={e?.name} dir="auto" />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={t("form.wilaya")}
          name="wilaya"
          required
          placeholder={t("form.choose")}
          options={wilayaOptions(locale)}
          defaultValue={v?.wilaya ?? listing?.wilaya ?? defaultWilaya ?? ""}
          error={e?.wilaya}
        />
        <TextField label={t("form.locality")} name="locality" optionalLabel maxLength={120} defaultValue={v?.locality ?? listing?.locality ?? ""} dir="auto" />
      </div>
      <TextField label={t("form.address")} name="address" optionalLabel maxLength={300} defaultValue={v?.address ?? listing?.address ?? ""} dir="auto" />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("form.phone")} name="phone" type="tel" dir="ltr" required defaultValue={v?.phone ?? listing?.phone ?? ""} error={e?.phone} />
        <TextField label={t("form.whatsapp")} name="whatsapp" type="tel" dir="ltr" optionalLabel defaultValue={v?.whatsapp ?? listing?.whatsapp ?? ""} error={e?.whatsapp} />
      </div>
      <TextField label={t("form.email")} name="email" type="email" dir="ltr" optionalLabel maxLength={200} defaultValue={v?.email ?? listing?.email ?? ""} error={e?.email} />
      <TextAreaField label={t("form.description")} name="description" optionalLabel maxLength={1000} rows={3} hint={t("form.descriptionHint")} defaultValue={v?.description ?? listing?.description ?? ""} dir="auto" />
    </>
  );
}

export function useRefreshingAction(fn: (p: ActionState, fd: FormData) => Promise<ActionState>, onOk?: () => void) {
  const router = useRouter();
  return useActionState(async (p: ActionState, fd: FormData) => {
    const r = await fn(p, fd);
    if (r.ok) {
      onOk?.();
      router.refresh();
    }
    return r;
  }, initialActionState);
}

/** A clinic proposes a professional; the platform team verifies it before it appears. */
export function ProposeListingButton({ defaultWilaya }: { defaultWilaya: string | null }) {
  const t = useTranslations("marketplace");
  return (
    <DialogButton label={t("propose.button")} title={t("propose.title")} description={t("propose.description")} variant="outline" icon={<PlusIcon aria-hidden />}>
      {(close) => <ProposeForm close={close} defaultWilaya={defaultWilaya} />}
    </DialogButton>
  );
}

function ProposeForm({ close, defaultWilaya }: { close: () => void; defaultWilaya: string | null }) {
  const t = useTranslations("marketplace");
  const [state, action] = useRefreshingAction(submitListingAction, () => { toast.success(t("propose.sent")); close(); });
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <ListingFields state={state} defaultWilaya={defaultWilaya} />
      <p className="text-sm text-muted-foreground">{t("propose.consent")}</p>
      <SubmitButton className="w-full">{t("propose.submit")}</SubmitButton>
    </form>
  );
}
