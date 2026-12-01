import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import {
  ArrowRightIcon,
  BarChart3Icon,
  BellRingIcon,
  CalendarDaysIcon,
  CheckIcon,
  FileHeartIcon,
  HandCoinsIcon,
  LanguagesIcon,
  ReceiptTextIcon,
  WifiOffIcon,
} from "lucide-react";
import { BrandLogo } from "@/components/app/brand-logo";
import { LanguageSwitcher } from "@/components/app/language-switcher";
import { ButtonLink } from "@/components/button-link";
import { DEFAULT_TRIAL_DAYS } from "@/lib/trial";

/** Each area with its real screenshot (fictitious demo clinic, see scripts/seed.ts) and how many points it lists. */
const SHOWCASE = [
  { key: "agenda", shot: "reception", icon: CalendarDaysIcon, points: 5 },
  { key: "patient", shot: "patient", icon: FileHeartIcon, points: 5 },
  { key: "estimate", shot: "estimate", icon: HandCoinsIcon, points: 4 },
  { key: "billing", shot: "invoice", icon: ReceiptTextIcon, points: 5 },
  { key: "followups", shot: "followups", icon: BellRingIcon, points: 4 },
  { key: "reports", shot: "reports", icon: BarChart3Icon, points: 4 },
] as const;

/** A real screenshot in a quiet frame. */
function Screenshot({ src, alt, priority = false }: { src: string; alt: string; priority?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_8px_24px_rgb(0_0_0/0.06)]">
      <Image src={src} alt={alt} width={1440} height={900} sizes="(min-width: 1024px) 50vw, 100vw" priority={priority} className="h-auto w-full" />
    </div>
  );
}
const STEP_KEYS = ["request", "visit", "invoice"] as const;
const FAQ_KEYS = ["included", "offline", "languages", "data", "trial"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("landing");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    robots: { index: true, follow: true },
  };
}

export default async function Home() {
  const t = await getTranslations("landing");
  // Arabic visitors see the Arabic screens; French and English visitors the French ones.
  const screens = (await getLocale()) === "ar" ? "ar" : "fr";
  const shots: Record<string, string> = Object.fromEntries(["agenda", ...SHOWCASE.map((item) => item.shot)].map((name) => [name, `/marketing/${name}-${screens}.jpg`]));

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background">
        <div className="mx-auto flex min-h-16 max-w-[1440px] items-center gap-4 px-4 sm:px-8 lg:px-12">
          <Link href="/" aria-label={t("nav.home")} className="shrink-0">
            <BrandLogo className="h-9" preload />
          </Link>
          <nav aria-label={t("nav.label")} className="ms-auto hidden items-center gap-6 text-sm text-muted-foreground lg:flex">
            <a href="#features" className="transition-colors hover:text-foreground">{t("nav.features")}</a>
            <a href="#workflow" className="transition-colors hover:text-foreground">{t("nav.workflow")}</a>
            <a href="#deployment" className="transition-colors hover:text-foreground">{t("nav.deployment")}</a>
            <a href="#faq" className="transition-colors hover:text-foreground">{t("nav.faq")}</a>
          </nav>
          <LanguageSwitcher compact className="ms-auto lg:ms-2" />
          <Link href="/login" className="hidden text-sm font-medium text-foreground hover:text-primary sm:block">
            {t("nav.signIn")}
          </Link>
          <ButtonLink href="/essai" size="sm">{t("nav.trial")}</ButtonLink>
        </div>
      </header>

      <main>
        <section className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-[1440px] items-center gap-12 px-4 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,0.78fr)_minmax(520px,1.22fr)] lg:px-12 lg:py-20">
          <div className="max-w-xl">
            <p className="mb-4 text-sm font-medium text-primary">{t("hero.kicker")}</p>
            <h1 className="max-w-[12ch] text-[clamp(2.5rem,5vw,4.75rem)] font-medium leading-[1.04] text-balance">
              {t("hero.title")}
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
              {t("hero.description")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <ButtonLink href="/essai" size="lg">
                {t("hero.primary")}
                <ArrowRightIcon className="rtl:rotate-180" aria-hidden />
              </ButtonLink>
              <ButtonLink href="/login" size="lg" variant="outline">{t("hero.secondary")}</ButtonLink>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">{t("hero.note", { days: DEFAULT_TRIAL_DAYS })}</p>
          </div>
          <Screenshot src={shots.agenda!} alt={t("features.heroAlt")} priority />
        </section>

        <section id="features" className="scroll-mt-20 border-y border-border bg-card">
          <div className="mx-auto max-w-[1240px] px-4 py-20 sm:px-8 lg:px-12 lg:py-28">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-primary">{t("features.kicker")}</p>
              <h2 className="mt-3 text-3xl font-medium leading-tight text-balance sm:text-4xl">{t("features.title")}</h2>
              <p className="mt-5 leading-7 text-muted-foreground">{t("features.description")}</p>
            </div>
            <div className="mt-16 space-y-20 lg:space-y-28">
              {SHOWCASE.map(({ key, shot: name, icon: Icon, points }, index) => (
                <article key={key} className="grid items-center gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14">
                  <div className={index % 2 ? "lg:order-last" : undefined}>
                    <Icon className="size-5 text-primary" aria-hidden />
                    <h3 className="mt-4 text-2xl font-medium">{t(`features.items.${key}.title`)}</h3>
                    <p className="mt-3 leading-7 text-muted-foreground">{t(`features.items.${key}.body`)}</p>
                    <ul className="mt-6 space-y-3">
                      {Array.from({ length: points }, (_, i) => (
                        <li key={i} className="flex gap-3 leading-6">
                          <CheckIcon className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                          <span>{t(`features.items.${key}.points.p${i + 1}` as never)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Screenshot src={shots[name]!} alt={t(`features.items.${key}.alt`)} />
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="workflow" className="scroll-mt-20">
          <div className="mx-auto max-w-[1240px] px-4 py-20 sm:px-8 lg:px-12 lg:py-28">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-primary">{t("workflow.kicker")}</p>
              <h2 className="mt-3 text-3xl font-medium leading-tight text-balance sm:text-4xl">{t("workflow.title")}</h2>
              <p className="mt-5 leading-7 text-muted-foreground">{t("workflow.description")}</p>
            </div>
            <ol className="mt-12 grid border-y border-border lg:grid-cols-3 lg:divide-x lg:divide-border rtl:lg:divide-x-reverse">
              {STEP_KEYS.map((key, index) => (
                <li key={key} className="border-b border-border py-8 last:border-b-0 lg:border-b-0 lg:px-8 lg:first:ps-0 lg:last:pe-0">
                  <span className="font-mono text-sm tabular-nums text-primary">0{index + 1}</span>
                  <h3 className="mt-4 text-xl font-medium">{t(`workflow.${key}.title`)}</h3>
                  <p className="mt-3 leading-7 text-muted-foreground">{t(`workflow.${key}.body`)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="deployment" className="scroll-mt-20 bg-primary text-primary-foreground">
          <div className="mx-auto grid max-w-[1240px] gap-12 px-4 py-20 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:px-12 lg:py-24">
            <div>
              <p className="text-sm font-medium text-primary-foreground/75">{t("deployment.kicker")}</p>
              <h2 className="mt-3 max-w-[14ch] text-3xl font-medium leading-tight text-balance sm:text-4xl">{t("deployment.title")}</h2>
              <p className="mt-5 max-w-lg leading-7 text-primary-foreground/75">{t("deployment.description")}</p>
            </div>
            <div className="divide-y divide-primary-foreground/20 border-y border-primary-foreground/20">
              <article className="grid gap-4 py-7 sm:grid-cols-[36px_1fr] sm:gap-5">
                <WifiOffIcon className="mt-1 size-5" aria-hidden />
                <div>
                  <h3 className="text-lg font-medium">{t("deployment.offline.title")}</h3>
                  <p className="mt-2 leading-7 text-primary-foreground/75">{t("deployment.offline.body")}</p>
                </div>
              </article>
              <article className="grid gap-4 py-7 sm:grid-cols-[36px_1fr] sm:gap-5">
                <LanguagesIcon className="mt-1 size-5" aria-hidden />
                <div>
                  <h3 className="text-lg font-medium">{t("deployment.languages.title")}</h3>
                  <p className="mt-2 leading-7 text-primary-foreground/75">{t("deployment.languages.body")}</p>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section id="faq" className="scroll-mt-20">
          <div className="mx-auto grid max-w-[1120px] gap-10 px-4 py-20 sm:px-8 lg:grid-cols-[0.55fr_1.45fr] lg:px-12 lg:py-28">
            <div>
              <p className="text-sm font-medium text-primary">{t("faq.kicker")}</p>
              <h2 className="mt-3 text-3xl font-medium sm:text-4xl">{t("faq.title")}</h2>
            </div>
            <div className="divide-y divide-border border-y border-border">
              {FAQ_KEYS.map((key) => (
                <details key={key} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-6 font-medium marker:content-none">
                    <span>{t(`faq.${key}.question`)}</span>
                    <span className="mt-1 font-mono text-lg leading-none text-muted-foreground group-open:rotate-45" aria-hidden>+</span>
                  </summary>
                  <p className="max-w-2xl pt-4 leading-7 text-muted-foreground">
                    {key === "trial" ? t(`faq.${key}.answer`, { days: DEFAULT_TRIAL_DAYS }) : t(`faq.${key}.answer`)}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-border bg-card">
          <div className="mx-auto flex max-w-[1120px] flex-col items-start gap-7 px-4 py-16 sm:px-8 lg:flex-row lg:items-center lg:justify-between lg:px-12 lg:py-20">
            <div>
              <h2 className="max-w-[18ch] text-3xl font-medium leading-tight text-balance">{t("closing.title")}</h2>
              <p className="mt-3 max-w-xl leading-7 text-muted-foreground">{t("closing.body")}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <ButtonLink href="/essai" size="lg">{t("closing.primary")}</ButtonLink>
              <ButtonLink href="/login" size="lg" variant="outline">{t("closing.secondary")}</ButtonLink>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-5 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:px-8 lg:px-12">
          <BrandLogo className="h-8 opacity-80" />
          <p className="sm:ms-3">{t("footer.tagline")}</p>
          <div className="flex gap-5 sm:ms-auto">
            <Link href="/login" className="hover:text-foreground">{t("nav.signIn")}</Link>
            <Link href="/essai" className="hover:text-foreground">{t("nav.trial")}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
