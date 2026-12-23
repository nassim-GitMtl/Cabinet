"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const TABS = ["overview", "details", "health", "clinical", "results", "documents", "treatments", "journey", "finance"] as const;
export type PatientTab = (typeof TABS)[number];

export function PatientTabs({ patientId, active, allowed }: { patientId: string; active: PatientTab; allowed: PatientTab[] }) {
  const t = useTranslations();
  const activeRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ behavior: "instant", block: "nearest", inline: "center" });
  }, [active]);

  return (
    <nav aria-label={t("patients.title")} className="sticky top-0 z-20 mb-8 flex gap-6 overflow-x-auto border-b bg-background/95 text-sm [scrollbar-width:none] lg:flex-wrap lg:overflow-visible [&::-webkit-scrollbar]:hidden">
      {TABS.map((tab) => {
        const enabled = allowed.includes(tab);
        return enabled ? (
          <Link
            key={tab}
            ref={tab === active ? activeRef : undefined}
            href={tab === "overview" ? `/patients/${patientId}` : `/patients/${patientId}?tab=${tab}`}
            aria-current={active === tab ? "page" : undefined}
            className={cn(
              "relative flex shrink-0 items-center border-b-2 px-0.5 py-3 font-medium transition-colors",
              active === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            {t(`patients.tabs.${tab}`)}
          </Link>
        ) : (
          <span key={tab} aria-disabled className="flex shrink-0 cursor-not-allowed items-center border-b-2 border-transparent px-0.5 py-3 text-muted-foreground/60">
            {t(`patients.tabs.${tab}`)}
          </span>
        );
      })}
    </nav>
  );
}
