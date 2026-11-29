"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export function BrandLogo({ className, preload = false }: { className?: string; preload?: boolean }) {
  const t = useTranslations("common");
  return (
    <Image
      src="/cuspide-logo.png"
      alt={t("appName")}
      width={180}
      height={60}
      className={cn("h-8 w-auto", className)}
      preload={preload}
    />
  );
}
