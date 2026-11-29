"use client";

import { useActionState } from "react";
import { SendIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormError, SubmitButton, TextAreaField } from "@/components/form";
import { initialActionState } from "@/lib/action-state";
import { sendStaffWhatsAppReplyAction } from "../actions";

export function WhatsAppStaffReplyForm({ replyId }: { replyId: string }) {
  const t = useTranslations("whatsappReplies");
  const [state, action] = useActionState(sendStaffWhatsAppReplyAction, initialActionState);
  return (
    <form action={action} className="mt-3 grid gap-2 rounded-lg border bg-background p-3">
      <input type="hidden" name="replyId" value={replyId} />
      <FormError error={state.error} />
      <TextAreaField
        name="body"
        label={t("replyLabel")}
        placeholder={t("replyPlaceholder")}
        rows={2}
        maxLength={2000}
        required
        defaultValue={state.values?.body}
        error={state.fieldErrors?.body}
        dir="auto"
      />
      <div><SubmitButton size="sm"><SendIcon aria-hidden />{t("send")}</SubmitButton></div>
    </form>
  );
}
