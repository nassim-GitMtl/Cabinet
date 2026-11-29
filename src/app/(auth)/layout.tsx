import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/app/language-switcher";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  const t = await getTranslations("common");
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex min-h-16 items-center justify-between border-b border-border px-4 sm:px-8">
        <span className="flex items-center gap-2 font-semibold tracking-tight">
          <Image src="/icon.svg" alt="" width={32} height={32} priority />
          {t("appName")}
        </span>
        <LanguageSwitcher />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-8 sm:px-8 sm:py-12">{children}</main>
    </div>
  );
}
