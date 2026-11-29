import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BookingContactForm } from "@/features/booking/components/booking-contact-form";
import { getPublicAvailability, getPublicBookingInfo } from "@/features/booking/server";
import { INTL_LOCALE, isLocale } from "@/i18n/config";
import { parseDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("booking"))("title"), robots: { index: false } };
}

const choice = "inline-flex min-h-11 items-center justify-center rounded-sm border bg-background px-3 text-sm font-medium hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export default async function PublicBookingPage({ params, searchParams }: PageProps<"/book/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const info = await getPublicBookingInfo(token);
  if (!info) notFound();
  const t = await getTranslations("booking");
  const raw = await getLocale();
  const locale = isLocale(raw) ? raw : "fr";
  const intl = INTL_LOCALE[locale];
  const label = (n: { fr: string; en?: string; ar?: string }) => n[locale] || n.fr;

  const type = info.types.find((x) => x.id === str(sp.type));
  const avail = type ? await getPublicAvailability(token, type.id, parseDateOnly(str(sp.date))) : null;
  const time = str(sp.time);
  const provider = info.providers.find((p) => p.id === str(sp.provider));
  const chosen = type && avail?.selected && provider && avail.slots.find((s) => s.providerId === provider.id)?.times.includes(time);
  const base = `/book/${token}`;
  const dayLabel = (d: string) =>
    new Intl.DateTimeFormat(intl, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const longDay = (d: string) =>
    new Intl.DateTimeFormat(intl, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

  return (
    <div className="pb-12">
      <header className="py-8 sm:py-10">
        <p className="mb-2 text-sm text-muted-foreground">{t("title")}</p>
        <h1 className="text-3xl font-medium tracking-tight sm:text-4xl"><bdi>{info.clinicName}</bdi></h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">{t("intro")}</p>
      </header>

      <div className="overflow-hidden rounded border bg-card">
        <section aria-labelledby="step-type" className="grid md:grid-cols-[4.5rem_minmax(0,1fr)]">
          <div className="border-b px-5 py-5 font-mono text-xs tabular-nums text-muted-foreground md:border-e md:border-b-0 md:px-6 md:py-6">01</div>
          <div className="p-5 sm:p-6">
            <h2 id="step-type" className="mb-4 text-lg font-medium">{t("stepType")}</h2>
            {info.types.length === 0 ? <p className="text-sm text-muted-foreground">{t("noTypes")}</p> : null}
            <div className="grid gap-2 sm:grid-cols-2">
              {info.types.map((x) => (
                <Link
                  key={x.id}
                  href={`${base}?type=${x.id}`}
                  aria-current={type?.id === x.id ? "true" : undefined}
                  className={cn(
                    "flex min-h-14 items-center justify-between gap-4 rounded-sm border bg-background px-4 py-3 text-sm hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    type?.id === x.id && "border-primary bg-primary text-primary-foreground hover:bg-primary",
                  )}
                >
                  <span className="font-medium"><bdi>{label(x.name)}</bdi></span>
                  <span className={cn("shrink-0 text-xs text-muted-foreground", type?.id === x.id && "text-primary-foreground/80")}>{t("minutes", { n: x.durationMin })}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {type && avail ? (
          <section aria-labelledby="step-day" className="grid border-t md:grid-cols-[4.5rem_minmax(0,1fr)]">
            <div className="border-b px-5 py-5 font-mono text-xs tabular-nums text-muted-foreground md:border-e md:border-b-0 md:px-6 md:py-6">02</div>
            <div className="p-5 sm:p-6">
              <h2 id="step-day" className="mb-4 text-lg font-medium">{t("stepDay")}</h2>
              {avail.days.length === 0 ? <p className="text-sm text-muted-foreground">{t("noAvailability")}</p> : null}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {avail.days.map((d) => (
                  <Link key={d} href={`${base}?type=${type.id}&date=${d}`} className={cn(choice, "shrink-0", avail.selected === d && "border-primary bg-primary text-primary-foreground hover:bg-primary")}>
                    {dayLabel(d)}
                  </Link>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {type && avail?.selected ? (
          <section aria-labelledby="step-time" className="grid border-t md:grid-cols-[4.5rem_minmax(0,1fr)]">
            <div className="border-b px-5 py-5 font-mono text-xs tabular-nums text-muted-foreground md:border-e md:border-b-0 md:px-6 md:py-6">03</div>
            <div className="p-5 sm:p-6">
              <h2 id="step-time" className="mb-5 text-lg font-medium">{t("stepTime", { date: longDay(avail.selected) })}</h2>
              <div className="space-y-5">
                {avail.slots.map((s) => {
                  const p = info.providers.find((x) => x.id === s.providerId);
                  return (
                    <div key={s.providerId}>
                      {info.providers.length > 1 ? <p className="mb-2 text-sm font-medium"><bdi>{p?.name}</bdi></p> : null}
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
                        {s.times.map((tm) => (
                          <Link
                            key={tm}
                            href={`${base}?type=${type.id}&date=${avail.selected}&time=${tm}&provider=${s.providerId}`}
                            className={cn(choice, "font-mono tabular-nums", time === tm && provider?.id === s.providerId && "border-primary bg-primary text-primary-foreground hover:bg-primary")}
                            dir="ltr"
                          >
                            {tm}
                          </Link>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        ) : null}

        {chosen ? (
          <section aria-labelledby="step-contact" className="grid border-t md:grid-cols-[4.5rem_minmax(0,1fr)]">
            <div className="border-b px-5 py-5 font-mono text-xs tabular-nums text-muted-foreground md:border-e md:border-b-0 md:px-6 md:py-6">04</div>
            <div className="p-5 sm:p-6">
              <h2 id="step-contact" className="text-lg font-medium">{t("stepContact")}</h2>
              <div className="my-4 border-s-2 border-primary bg-accent px-4 py-3 text-sm leading-6">
                <span className="font-medium"><bdi>{label(type!.name)}</bdi></span>
                <span className="text-muted-foreground"> · {longDay(avail!.selected!)} · </span>
                <span className="font-mono tabular-nums" dir="ltr">{time}</span>
                <span className="text-muted-foreground"> · </span>
                <bdi>{provider!.name}</bdi>
              </div>
              <BookingContactForm token={token} slot={{ typeId: type!.id, providerId: provider!.id, date: avail!.selected!, time }} />
            </div>
          </section>
        ) : null}
      </div>

      <p className="mt-5 text-xs leading-5 text-muted-foreground">{t("privacyNote")}</p>
    </div>
  );
}
