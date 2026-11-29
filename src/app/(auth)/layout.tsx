import { BrandLogo } from "@/components/app/brand-logo";
import { LanguageSwitcher } from "@/components/app/language-switcher";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex min-h-16 items-center justify-between border-b border-border px-4 sm:px-8">
        <BrandLogo className="h-9" preload />
        <LanguageSwitcher />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-8 sm:px-8 sm:py-12">{children}</main>
    </div>
  );
}
