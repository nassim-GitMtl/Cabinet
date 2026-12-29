"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { VisitClosingForm } from "@/features/visit-cockpit/components/visit-closing";

/**
 * Closes a visit left open, from the dashboard: same attestation as the visit screen, which only covers today. Shown
 * only when every note of the visit is signed (the service refuses otherwise).
 */
export function CloseVisitDialog({ patientId, appointmentId, patientName, dateLabel, fileHref }: {
  patientId: string;
  appointmentId: string;
  patientName: string;
  dateLabel: string;
  fileHref: string;
}) {
  const t = useTranslations("specialtyModules.general_medicine.dashboard.sign");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>{t("close")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("closeTitle")}</DialogTitle>
            <DialogDescription><bdi>{patientName}</bdi> · {dateLabel}</DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("closeHint")}</p>
          <ButtonLink href={fileHref} variant="outline" size="sm" className="justify-self-start">{t("openFile")}</ButtonLink>
          {open ? <VisitClosingForm patientId={patientId} appointmentId={appointmentId} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
