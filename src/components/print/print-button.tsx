"use client";

import { PrinterIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function PrintButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  const t = useTranslations("billing");
  return (
    <Button variant={variant} onClick={() => window.print()} className="no-print">
      <PrinterIcon aria-hidden />
      {t("print")}
    </Button>
  );
}
