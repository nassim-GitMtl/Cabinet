import { getTranslations } from "next-intl/server";

const TIMES = ["08:30", "10:00", "11:30"];
const TEETH = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];

export async function ProductPreview() {
  const t = await getTranslations("landing.preview");
  return (
    <figure className="relative min-w-0" aria-label={t("alt")}>
      <div className="mb-3 flex items-center justify-between gap-4 text-xs text-muted-foreground">
        <figcaption>{t("caption")}</figcaption>
        <span>{t("fictional")}</span>
      </div>
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-[0_24px_70px_-40px_rgba(41,38,31,0.38)]">
        <div className="flex h-11 items-center gap-2 border-b border-border bg-muted/45 px-4" aria-hidden>
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-border" />
          <span className="ms-3 h-5 w-40 rounded-md bg-background" />
        </div>
        <div className="grid min-h-[440px] grid-cols-[116px_minmax(0,1fr)] sm:grid-cols-[148px_minmax(0,1fr)]">
          <aside className="border-e border-border bg-[color-mix(in_oklch,var(--background),white_30%)] p-3 sm:p-4" aria-hidden>
            <div className="mb-7 flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-lg bg-primary text-xs font-medium text-primary-foreground">C</span>
              <span className="hidden text-sm font-medium sm:block">Cuspide</span>
            </div>
            <div className="space-y-1.5 text-[11px] text-muted-foreground sm:text-xs">
              {["dashboard", "agenda", "patients", "invoices"].map((key, index) => (
                <div key={key} className={`rounded-lg px-2.5 py-2 ${index === 1 ? "bg-secondary font-medium text-secondary-foreground" : ""}`}>
                  {t(`nav.${key}`)}
                </div>
              ))}
            </div>
          </aside>
          <div className="min-w-0 p-4 sm:p-6">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <p className="text-lg font-medium">{t("agenda")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t("today")}</p>
              </div>
              <span className="rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground">{t("newAppointment")}</span>
            </div>
            <div className="mt-5 grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
              <div className="min-w-0">
                <div className="mb-3 grid grid-cols-[52px_1fr] gap-3 text-xs text-muted-foreground">
                  <span>{t("time")}</span>
                  <span>{t("care")}</span>
                </div>
                <div className="divide-y divide-border border-y border-border">
                  {TIMES.map((time, index) => (
                    <div key={time} className="grid grid-cols-[52px_1fr] gap-3 py-4">
                      <span className="font-mono text-xs tabular-nums text-muted-foreground" dir="ltr">{time}</span>
                      <div>
                        <div className={`h-2.5 rounded-sm ${index === 1 ? "w-2/3 bg-primary/45" : "w-1/2 bg-foreground/20"}`} />
                        <div className="mt-2 h-2 w-1/3 rounded-sm bg-border" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="hidden border-s border-border ps-5 xl:block">
                <p className="text-sm font-medium">{t("patientRecord")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t("treatmentPlan")}</p>
                <div className="mt-5 grid grid-cols-8 gap-1" dir="ltr" aria-hidden>
                  {TEETH.map((tooth) => (
                    <span key={tooth} className="font-mono text-[9px] tabular-nums text-muted-foreground">{tooth}</span>
                  ))}
                </div>
                <div className="mt-3 h-px bg-border" />
                <div className="mt-5 space-y-3" aria-hidden>
                  <div className="h-2.5 w-3/4 rounded-sm bg-foreground/20" />
                  <div className="h-2.5 w-full rounded-sm bg-border" />
                  <div className="h-2.5 w-5/6 rounded-sm bg-border" />
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-border pt-4 text-xs">
                  <span className="text-muted-foreground">{t("balance")}</span>
                  <span className="font-mono tabular-nums">—</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute -bottom-5 end-8 hidden rounded-xl border border-border bg-background px-4 py-3 shadow-sm sm:block">
        <p className="text-xs text-muted-foreground">{t("statusLabel")}</p>
        <p className="mt-1 text-sm font-medium text-primary">{t("statusValue")}</p>
      </div>
    </figure>
  );
}
