import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CalendarCheck2Icon, CalendarX2Icon, Clock3Icon, MapPinIcon, UserRoundIcon } from "lucide-react";
import { BrandLogo } from "@/components/app/brand-logo";
import { AcceptWaitlistOffer } from "@/features/waitlist/components/accept-offer";
import { getPublicWaitlistOffer } from "@/features/waitlist/server";
import { formatDateTime } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";

export const metadata: Metadata = { title: "Cuspide", robots: { index: false, follow: false } };

export default async function PublicWaitlistOfferPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const info = await getPublicWaitlistOffer(token);
  const locale = info?.locale === "ar" || info?.locale === "en" ? info.locale : "fr";
  const t = await getTranslations({ locale, namespace: "waitlist.public" });
  const all = await getTranslations({ locale });
  const intl = locale === "ar" ? "ar-DZ" : locale === "en" ? "en-GB" : "fr-DZ";
  const label = (value: { fr: string; en?: string; ar?: string } | null) => value ? (value[locale] || value.fr) : null;
  const message = error && all.has(error as never) ? all(error as never) : null;
  return <main className="min-h-dvh bg-background px-4 py-8 sm:py-14" dir={locale === "ar" ? "rtl" : "ltr"}>
    <div className="mx-auto max-w-2xl">
      <BrandLogo className="mb-8 h-9" />
      {!info ? <State icon={CalendarX2Icon} title={t("invalidTitle")} text={t("invalidText")} />
        : info.effectiveStatus === "accepted" ? <State icon={CalendarCheck2Icon} title={t("acceptedTitle")} text={t("acceptedText", { clinic: info.clinicName })} success />
        : info.effectiveStatus !== "offered" ? <State icon={CalendarX2Icon} title={t(info.effectiveStatus === "expired" ? "expiredTitle" : "takenTitle")} text={t(info.effectiveStatus === "expired" ? "expiredText" : "takenText", { clinic: info.clinicName })} />
        : <article className="overflow-hidden rounded-2xl border bg-card">
          <header className="border-b px-5 py-5 sm:px-7">
            <p className="text-sm text-muted-foreground"><bdi>{info.clinicName}</bdi></p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t("title")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{t("subtitle")}</p>
          </header>
          <div className="grid gap-px bg-border sm:grid-cols-2">
            <Fact icon={Clock3Icon} label={t("date")} value={formatDateTime(info.slot.startsAt, info.timezone, intl)} />
            <Fact icon={UserRoundIcon} label={t("provider")} value={withTitle(info.providerTitle, info.providerName)} />
            <Fact icon={MapPinIcon} label={t("site")} value={info.branchName} />
            <Fact icon={CalendarCheck2Icon} label={t("visit")} value={label(info.typeName) || t("appointment")} />
          </div>
          <div className="px-5 py-5 sm:px-7">
            {message ? <p role="alert" className="mb-4 border-s-2 border-destructive ps-3 text-sm text-destructive">{message}</p> : null}
            <AcceptWaitlistOffer token={token} />
            <p className="mt-5 border-t pt-4 text-xs text-muted-foreground">{t("expires", { date: info.offer.expiresAt })}</p>
          </div>
        </article>}
    </div>
  </main>;
}

function Fact({ icon: Icon, label, value }: { icon: typeof Clock3Icon; label: string; value: string }) {
  return <div className="bg-card px-5 py-4 sm:px-7"><p className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="size-4" aria-hidden />{label}</p><p className="mt-1 font-medium"><bdi>{value}</bdi></p></div>;
}

function State({ icon: Icon, title, text, success = false }: { icon: typeof Clock3Icon; title: string; text: string; success?: boolean }) {
  return <section className="rounded-2xl border bg-card px-6 py-12 text-center"><span className={`mx-auto grid size-12 place-items-center rounded-full ${success ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}><Icon aria-hidden /></span><h1 className="mt-4 text-2xl font-semibold">{title}</h1><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{text}</p></section>;
}
