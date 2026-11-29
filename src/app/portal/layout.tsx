import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/app/brand-logo";
import { LanguageSwitcher } from "@/components/app/language-switcher";

export default async function PortalLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations();
  return <div className="min-h-dvh bg-gradient-to-b from-primary/8 via-background to-background">
    <header className="border-b bg-background/90 px-4 py-3 backdrop-blur sm:px-8">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
        <span className="flex min-w-0 items-center gap-3">
          <BrandLogo className="h-8 shrink-0" preload />
          <span aria-hidden className="h-5 border-s" />
          <span className="truncate text-sm font-medium">{t("portal.title")}</span>
        </span>
        <LanguageSwitcher compact />
      </div>
    </header>
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8">{children}</main>
  </div>;
}
