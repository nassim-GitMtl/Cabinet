import { cn } from "@/lib/utils";

/**
 * The app's signature detail: an FDI tooth number (11–48) set as a small mono chip, identical wherever a tooth is
 * named, so a number reads as a tooth at a glance. Always left to right, also in Arabic screens.
 */
export function ToothChip({ number, label, className }: { number: number | string; label?: string; className?: string }) {
  return (
    <span
      aria-label={label}
      dir="ltr"
      className={cn(
        "inline-flex h-5 min-w-7 items-center justify-center rounded-sm border border-border bg-muted px-1.5 font-mono text-xs leading-none font-medium tabular-nums text-foreground",
        className,
      )}
    >
      {number}
    </span>
  );
}
