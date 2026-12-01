"use client";

import { useId } from "react";
import { AlertCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useErrorText } from "@/components/form";
import { Checkbox } from "@/components/ui/checkbox";
import { PRACTICE_SPECIALTIES } from "@/lib/practice-specialties";
import { cn } from "@/lib/utils";

/**
 * Specialties practised by a clinic (one or more, docs/SPECIALTIES.md). Sent as repeated `practiceSpecialties` fields;
 * `defaultValue` takes a list or the comma-separated echo of a form that came back with an error.
 */
export function SpecialtyPicker({ defaultValue, error, hint, className }: {
  defaultValue: readonly string[] | string | undefined;
  error?: string;
  hint?: string;
  className?: string;
}) {
  const t = useTranslations("specialties");
  const id = useId();
  const errorText = useErrorText()(error);
  const selected = typeof defaultValue === "string" ? defaultValue.split(",") : defaultValue ?? [];
  const describedBy = [hint ? `${id}-hint` : null, errorText ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset className={cn("min-w-0", className)} aria-describedby={describedBy}>
      <legend className="text-sm font-medium">
        {t("label")}
        <span aria-hidden className="text-destructive"> *</span>
      </legend>
      {hint ? <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {PRACTICE_SPECIALTIES.map((key) => (
          <label
            key={key}
            className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border bg-card px-3 text-sm transition-colors hover:bg-muted/50 has-[[data-checked]]:border-primary/50 has-[[data-checked]]:bg-primary/5 pointer-coarse:min-h-11"
          >
            <Checkbox name="practiceSpecialties" value={key} defaultChecked={selected.includes(key)} aria-invalid={errorText ? true : undefined} />
            <span>{t(`names.${key}`)}</span>
          </label>
        ))}
      </div>
      {errorText ? (
        <p id={`${id}-error`} className="mt-1.5 flex items-center gap-1 text-xs font-medium text-destructive">
          <AlertCircleIcon className="size-3.5" aria-hidden />
          {errorText}
        </p>
      ) : null}
    </fieldset>
  );
}

/** "Dentistry · General medicine": the clinic's specialties as one quiet line. */
export function SpecialtyList({ specialties, className }: { specialties: readonly string[]; className?: string }) {
  const t = useTranslations("specialties.names");
  return <span className={className}>{specialties.map((key) => t(key as never)).join(" · ")}</span>;
}
