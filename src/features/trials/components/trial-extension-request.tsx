"use client";

import { useActionState, useState } from "react";
import { CheckCircle2Icon, Clock3Icon, SendIcon, XCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormError, SubmitButton, TextAreaField } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { initialActionState, type ActionState } from "@/lib/action-state";
import type { ClinicTrialExtensionRequest } from "../extension-server";
import { requestTrialExtensionAction } from "../extension-actions";

/** Owner-only commercial request, embedded in the global trial notice on every application page. */
export function TrialExtensionRequestControl({ request }: { request: ClinicTrialExtensionRequest | null }) {
  const t = useTranslations("trial.extension");
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await requestTrialExtensionAction(previous, formData);
    if (result.ok) setOpen(false);
    return result;
  }, initialActionState);

  const status = request?.status;
  return <>
    <div className="flex flex-wrap items-center gap-2">
      {status === "pending" ? <Badge variant="secondary"><Clock3Icon aria-hidden />{t("pending")}</Badge> : null}
      {status === "approved" ? <Badge variant="secondary"><CheckCircle2Icon aria-hidden />{t("approved", { days: request?.extensionDays ?? 0 })}</Badge> : null}
      {status === "declined" ? <Badge variant="outline"><XCircleIcon aria-hidden />{t("declined")}</Badge> : null}
      {status !== "pending" ? <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}><SendIcon aria-hidden />{status ? t("requestAgain") : t("request")}</Button> : null}
    </div>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("title")}</DialogTitle><DialogDescription>{t("description")}</DialogDescription></DialogHeader>
        <form action={action} className="space-y-4">
          <FormError error={state.error} />
          <TextAreaField name="note" label={t("noteLabel")} optionalLabel maxLength={1000} rows={4} dir="auto" hint={t("noteHint")} />
          <SubmitButton className="w-full"><SendIcon aria-hidden />{t("submit")}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
