"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LockIcon } from "lucide-react";
import { toast } from "sonner";
import { useErrorText } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { closeVisitAction } from "../actions";

/** The attestation and button that close a visit. Rendered only when every note of the visit is signed. */
export function VisitClosingForm({ patientId, appointmentId }: { patientId: string; appointmentId: string }) {
  const t = useTranslations("visitCockpit.closing");
  const errorText = useErrorText();
  const router = useRouter();
  const [attested, setAttested] = useState(false);
  const [pending, start] = useTransition();
  const close = () =>
    start(async () => {
      const r = await closeVisitAction(patientId, appointmentId, attested);
      if (r.error) toast.error(errorText(r.error));
      else {
        toast.success(t("closed"));
        router.refresh();
      }
    });
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <Checkbox id="visit-closing-attest" checked={attested} onCheckedChange={(v) => setAttested(Boolean(v))} />
        <Label htmlFor="visit-closing-attest" className="text-sm leading-snug font-normal">{t("attestation")}</Label>
      </div>
      <Button className="w-full" disabled={!attested || pending} onClick={close}>
        <LockIcon aria-hidden />
        {t("close")}
      </Button>
    </div>
  );
}
