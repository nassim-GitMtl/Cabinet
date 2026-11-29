import { BrandLogo } from "@/components/app/brand-logo";
import { LanguageSwitcher } from "@/components/app/language-switcher";

/** Public clinic page: no account, no patient data. */
export default function ClinicPublicLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-gradient-to-b from-accent/50 to-background">
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <BrandLogo className="h-7" preload />
        <LanguageSwitcher compact />
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-16">{children}</main>
    </div>
  );
}
