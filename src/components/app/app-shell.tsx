"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeftRightIcon,
  BarChart3Icon,
  BellRingIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  ClipboardCheckIcon,
  ContactIcon,
  CrownIcon,
  FileTextIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
  PackageSearchIcon,
  ReceiptIcon,
  SettingsIcon,
  ShieldCheckIcon,
  FlaskConicalIcon,
  UserPlusIcon,
  UsersIcon,
  WalletIcon,
  HandCoinsIcon,
  LandmarkIcon,
  ListChecksIcon,
  StethoscopeIcon,
  type LucideIcon,
} from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { logoutAction } from "@/features/auth/actions";
import { navigationNotificationSummary } from "@/features/notifications/navigation";
import type { OperationalNotification } from "@/features/notifications/types";
import { cn } from "@/lib/utils";
import { BrandLogo } from "./brand-logo";
import { LanguageSwitcher } from "./language-switcher";
import { NotificationCenter } from "./notification-center";
import { SiteSwitcher } from "@/features/sites/components/site-switcher";
import { SpecialtySwitcher } from "@/features/specialties/components/specialty-switcher";
import type { PracticeSpecialty } from "@/lib/practice-specialties";

export type NavKey = "dashboard" | "agenda" | "reception" | "patients" | "followUps" | "invoices" | "honoraria" | "finance" | "reports" | "cash" | "expenses" | "inventory" | "sterilization" | "results" | "catalog" | "directory" | "settings";

/** Shown in the phone bottom bar; everything else goes in the "More" sheet. */
const MOBILE_PRIMARY: NavKey[] = ["dashboard", "agenda", "patients", "invoices"];

const NAV: Record<NavKey, { href: string; icon: LucideIcon; label: string; short?: string }> = {
  dashboard: { href: "/dashboard", icon: LayoutDashboardIcon, label: "dashboard", short: "dashboardShort" },
  agenda: { href: "/agenda", icon: CalendarDaysIcon, label: "agenda" },
  reception: { href: "/reception", icon: ClipboardCheckIcon, label: "reception" },
  patients: { href: "/patients", icon: UsersIcon, label: "patients" },
  followUps: { href: "/follow-ups", icon: BellRingIcon, label: "followUps" },
  invoices: { href: "/invoices", icon: FileTextIcon, label: "invoices" },
  honoraria: { href: "/honoraires", icon: HandCoinsIcon, label: "honoraria" },
  finance: { href: "/finance", icon: LandmarkIcon, label: "finance" },
  reports: { href: "/reports", icon: BarChart3Icon, label: "reports" },
  cash: { href: "/cash", icon: WalletIcon, label: "cash" },
  expenses: { href: "/expenses", icon: ReceiptIcon, label: "expenses" },
  inventory: { href: "/inventory", icon: PackageSearchIcon, label: "inventory" },
  sterilization: { href: "/sterilization", icon: ShieldCheckIcon, label: "sterilization" },
  results: { href: "/results", icon: FlaskConicalIcon, label: "results" },
  catalog: { href: "/catalog", icon: BookOpenIcon, label: "catalog", short: "catalogShort" },
  directory: { href: "/directory", icon: ContactIcon, label: "directory" },
  settings: { href: "/settings", icon: SettingsIcon, label: "settings" },
};

type Props = {
  clinicName: string;
  userName: string;
  roleName: string;
  nav: NavKey[];
  canCreatePatient: boolean;
  hasMultipleClinics: boolean;
  isPlatformOperator: boolean;
  initialNotifications: OperationalNotification[];
  /** Sites of a multi-site clinic and the one the person works at (switcher hidden for a single site). */
  sites: Array<{ id: string; name: string }>;
  siteId: string | null;
  specialties: PracticeSpecialty[];
  activeSpecialty: PracticeSpecialty;
  /** Specialty-owned shell slots, selected server-side through the registry. */
  specialtyTools: { desktop: ReactNode[]; mobile: ReactNode[] };
  /** Pages of the active specialty module, already filtered and translated server-side through the registry. */
  specialtyPages: SpecialtyPageLink[];
  children: ReactNode;
};

export type SpecialtyPageLink = { key: string; href: string; label: string; icon: "list_checks" | "stethoscope" };
const PAGE_ICONS: Record<SpecialtyPageLink["icon"], LucideIcon> = { list_checks: ListChecksIcon, stethoscope: StethoscopeIcon };

const sidebarLink = (active: boolean) => cn(
  "group relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 pointer-coarse:h-11",
  active
    ? "bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:inset-y-2 before:start-0 before:w-0.5 before:rounded-full before:bg-primary"
    : "text-sidebar-foreground hover:bg-muted",
);
const sidebarIcon = (active: boolean) => cn("size-4.5", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground");
/** Where module pages join the menu: with the clinical worklists, after the first of these present (else at the end). */
const PAGE_ANCHORS: NavKey[] = ["results", "followUps", "patients"];

function Brand() {
  return <BrandLogo preload />;
}

function NavigationCountBadge({
  count,
  urgent,
  label,
  className,
}: {
  count: number;
  urgent: boolean;
  label: string;
  className?: string;
}) {
  if (!count) return null;
  return (
    <span
      aria-label={label}
      className={cn(
        "ms-auto inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-5 font-medium tabular-nums",
        urgent ? "bg-destructive text-white" : "bg-primary/10 text-primary",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function AppShell({ clinicName, userName, roleName, nav, canCreatePatient, hasMultipleClinics, isPlatformOperator, initialNotifications, sites, siteId, specialties, activeSpecialty, specialtyTools, specialtyPages, children }: Props) {
  const t = useTranslations("nav");
  const nt = useTranslations("notifications");
  const pathname = usePathname();
  const [notifications, setNotifications] = useState(initialNotifications);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const navSummary = (key: NavKey) => navigationNotificationSummary(notifications, key);
  const withPages = (keys: NavKey[]): Array<NavKey | SpecialtyPageLink> => {
    if (!specialtyPages.length) return keys;
    const anchor = PAGE_ANCHORS.map((key) => keys.indexOf(key)).find((index) => index >= 0) ?? keys.length - 1;
    return [...keys.slice(0, anchor + 1), ...specialtyPages, ...keys.slice(anchor + 1)];
  };
  const moreSummary = nav
    .filter((key) => !MOBILE_PRIMARY.includes(key))
    .reduce(
      (summary, key) => {
        const next = navSummary(key);
        return { count: summary.count + next.count, urgent: summary.urgent || next.urgent };
      },
      { count: 0, urgent: false },
    );

  useEffect(() => {
    let stopped = false;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/notifications", { cache: "no-store" });
        if (!response.ok) return;
        const next = await response.json() as OperationalNotification[];
        if (!stopped) setNotifications(next);
      } catch {
        // The global connection banner owns offline feedback; retain the last
        // known task counts rather than replacing them with a false empty state.
      }
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return (
    <div className="flex min-h-dvh bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow"
      >
        {t("skipToContent")}
      </a>

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-66 shrink-0 flex-col border-e border-sidebar-border bg-sidebar lg:flex no-print">
        <div className="px-5 pt-5 pb-4">
          <Brand />
        </div>
        <div className="mx-3 mb-6 flex items-start gap-2 rounded-xl border border-sidebar-border bg-card p-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium" title={clinicName} dir="auto">
              {clinicName}
            </p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{roleName}</p>
            <SpecialtySwitcher specialties={specialties} activeSpecialty={activeSpecialty} />
            <SiteSwitcher sites={sites} siteId={siteId} />
            {hasMultipleClinics ? (
              <Link href="/select-clinic" className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                <ArrowLeftRightIcon className="size-3.5" aria-hidden />
                {t("switchClinic")}
              </Link>
            ) : null}
          </div>
          <NotificationCenter notifications={notifications} className="-me-1 -mt-1" />
        </div>
        <p className="px-6 pb-2 text-xs font-medium text-muted-foreground">{t("workspace")}</p>
        <nav aria-label={t("mainNavigation")} className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {withPages(nav).map((entry) => {
            if (typeof entry !== "string") {
              const active = isActive(entry.href);
              const Icon = PAGE_ICONS[entry.icon];
              return (
                <Link key={entry.key} href={entry.href} aria-current={active ? "page" : undefined} className={sidebarLink(active)}>
                  <Icon className={sidebarIcon(active)} aria-hidden />
                  {entry.label}
                </Link>
              );
            }
            const item = NAV[entry];
            const active = isActive(item.href);
            const summary = navSummary(entry);
            return (
              <Link key={entry} href={item.href} aria-current={active ? "page" : undefined} className={sidebarLink(active)}>
                <item.icon className={sidebarIcon(active)} aria-hidden />
                {t(item.label as never)}
                <NavigationCountBadge
                  {...summary}
                  label={nt("navigationCount", { count: summary.count })}
                />
              </Link>
            );
          })}
        </nav>
        {specialtyTools.desktop.map((tool, index) => <div key={index} className="mx-3 mb-2">{tool}</div>)}
        <div className="space-y-3 border-t border-sidebar-border p-4">
          <div className="flex items-center gap-3 px-1 py-1.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-medium text-accent-foreground" aria-hidden>
              {userName.trim().charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium" dir="auto">{userName}</p>
              <p className="truncate text-xs text-muted-foreground">{roleName}</p>
            </div>
          </div>
          <LanguageSwitcher className="block" />
          {isPlatformOperator ? <ButtonLink href="/platform" variant="outline" className="w-full justify-start gap-2"><CrownIcon aria-hidden />{t("platform")}</ButtonLink> : null}
          <form action={logoutAction}>
            <Button type="submit" variant="ghost" className="w-full justify-start gap-2">
              <LogOutIcon aria-hidden />
              {t("logout")}
            </Button>
          </form>
        </div>
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-background px-4 py-2 lg:hidden no-print">
          <div className="flex min-w-0 items-center gap-2.5">
            <Image src="/icon.svg" alt="" width={32} height={32} className="size-8 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium" dir="auto">{clinicName}</p>
              {sites.length > 1 || specialties.length > 1 ? <div className="flex min-w-0 items-center gap-2"><SpecialtySwitcher specialties={specialties} activeSpecialty={activeSpecialty} compact /><SiteSwitcher sites={sites} siteId={siteId} compact /></div> : <p className="truncate text-xs text-muted-foreground">{userName}</p>}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {isPlatformOperator ? <ButtonLink href="/platform" variant="ghost" size="icon" aria-label={t("platform")}><CrownIcon aria-hidden /></ButtonLink> : null}
            <NotificationCenter notifications={notifications} />
            {specialtyTools.mobile.map((tool, index) => <span key={index}>{tool}</span>)}
            <LanguageSwitcher compact />
            <form action={logoutAction}>
              <Button type="submit" variant="ghost" size="icon" aria-label={t("logout")}>
                <LogOutIcon aria-hidden />
              </Button>
            </form>
          </div>
        </header>

        {/* Phone bottom space clears the bottom bar and the floating "+" button (top edge ≈ 9.25rem + safe area). */}
        <main id="main" className="mx-auto w-full max-w-360 flex-1 px-4 pt-5 pb-[calc(10.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-9 lg:pt-8 lg:pb-12 xl:px-12">
          {children}
        </main>

        {/* Mobile bottom navigation */}
        <nav
          aria-label={t("mainNavigation")}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden no-print"
        >
          <ul className="mx-auto flex max-w-lg items-stretch justify-around">
            {nav.filter((key) => MOBILE_PRIMARY.includes(key)).map((key) => {
              const item = NAV[key];
              const active = isActive(item.href);
              const summary = navSummary(key);
              return (
                <li key={key} className="flex-1">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors duration-150",
                      active ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    <span className="relative">
                      <item.icon className="size-5" aria-hidden />
                      <NavigationCountBadge
                        {...summary}
                        label={nt("navigationCount", { count: summary.count })}
                        className="absolute -end-3.5 -top-2.5 ms-0 min-w-4.5 px-1 leading-[18px]"
                      />
                    </span>
                    {t((item.short ?? item.label) as never)}
                  </Link>
                </li>
              );
            })}
            {nav.some((key) => !MOBILE_PRIMARY.includes(key)) || specialtyPages.length ? (
              <li className="flex-1">
                <Sheet>
                  <SheetTrigger
                    className={cn(
                      "flex min-h-14 w-full flex-col items-center justify-center gap-1 text-xs font-medium transition-colors duration-150",
                      nav.some((key) => !MOBILE_PRIMARY.includes(key) && isActive(NAV[key].href)) || specialtyPages.some((page) => isActive(page.href))
                        ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    <span className="relative">
                      <MenuIcon className="size-5" aria-hidden />
                      <NavigationCountBadge
                        {...moreSummary}
                        label={nt("navigationCount", { count: moreSummary.count })}
                        className="absolute -end-3.5 -top-2.5 ms-0 min-w-4.5 px-1 leading-[18px]"
                      />
                    </span>
                    {t("more")}
                  </SheetTrigger>
                  <SheetContent side="bottom" className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
                    <SheetHeader>
                      <SheetTitle>{t("menu")}</SheetTitle>
                    </SheetHeader>
                    <ul className="grid gap-1 px-4">
                      {withPages(nav.filter((key) => !MOBILE_PRIMARY.includes(key))).map((key) => {
                        if (typeof key !== "string") {
                          const Icon = PAGE_ICONS[key.icon];
                          return (
                            <li key={key.key}>
                              <Link href={key.href} className="flex min-h-12 items-center gap-3 rounded-lg px-3 font-medium hover:bg-accent">
                                <Icon className="size-5 text-primary" aria-hidden />
                                {key.label}
                              </Link>
                            </li>
                          );
                        }
                        const item = NAV[key];
                        const summary = navSummary(key);
                        return (
                          <li key={key}>
                            <Link href={item.href} className="flex min-h-12 items-center gap-3 rounded-lg px-3 font-medium hover:bg-accent">
                              <item.icon className="size-5 text-primary" aria-hidden />
                              {t(item.label as never)}
                              <NavigationCountBadge
                                {...summary}
                                label={nt("navigationCount", { count: summary.count })}
                              />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </SheetContent>
                </Sheet>
              </li>
            ) : null}
          </ul>
        </nav>
        {canCreatePatient && !pathname.startsWith("/patients/new") && !pathname.endsWith("/procedures/new") && !pathname.includes("/billing/") ? (
          <Link
            href="/patients/new"
            aria-label={t("quickActions")}
            className="fixed end-5 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-xl shadow-primary/25 transition-transform active:scale-95 lg:hidden no-print"
          >
            <UserPlusIcon className="size-6" aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
