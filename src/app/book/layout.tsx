import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/app/language-switcher";

/** Public patient booking (no account, no access to any record). */
export default async function BookLayout({ children }: LayoutProps<"/">) {
  const t = await getTranslations("booking");
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between px-4 py-3 sm:px-6">
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Image src="/icon.svg" alt="" width={24} height={24} />
            {t("poweredBy")}
          </span>
          <LanguageSwitcher compact />
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 sm:px-6">{children}</main>
    </div>
  );
}
