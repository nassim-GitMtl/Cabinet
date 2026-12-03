"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { StethoscopeIcon } from "lucide-react";
import type { PracticeSpecialty } from "@/lib/practice-specialties";
import { chooseSpecialtyAction } from "../actions";

/** Active specialty workspace. Hidden when the member has only one clinical scope. */
export function SpecialtySwitcher({
  specialties,
  activeSpecialty,
  compact = false,
}: {
  specialties: PracticeSpecialty[];
  activeSpecialty: PracticeSpecialty;
  compact?: boolean;
}) {
  const t = useTranslations("specialties");
  const names = useTranslations("specialties.names");
  const router = useRouter();
  const [pending, start] = useTransition();
  if (specialties.length < 2) return null;
  return (
    <label className={compact ? "flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground" : "mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"}>
      <StethoscopeIcon className="size-3 shrink-0" aria-hidden />
      <span className="sr-only">{t("current")}</span>
      <select
        value={activeSpecialty}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value;
          start(async () => {
            const result = await chooseSpecialtyAction(next);
            if (result.ok) router.refresh();
          });
        }}
        className="min-w-0 max-w-full truncate rounded-md border-0 bg-transparent py-0 pe-1 font-medium text-primary focus-visible:outline-2"
      >
        {specialties.map((specialty) => <option key={specialty} value={specialty}>{names(specialty)}</option>)}
      </select>
    </label>
  );
}
