import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import {
  BookOpenIcon,
  ClipboardCheckIcon,
  TriangleAlertIcon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { formatPhone } from "@/lib/phone";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDashboardStats } from "@/features/dashboard/server";
import { SetupChecklist } from "@/features/clinic-identity/components/setup-checklist";
import { getSetupChecklist } from "@/features/clinic-identity/server";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { INTL_LOCALE, isLocale } from "@/i18n/config";
import { can, requireClinicContext } from "@/server/auth/context";
import { withTitle } from "@/lib/person-name";
import { specialtyDashboardSections } from "@/specialties/server-registry";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("dashboard"))("title") };
}

type Metric = { label: string; value: number; href?: string };

function MetricRow({ items }: { items: Metric[] }) {
  return <div className={`grid ${items.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
    {items.map((item, index) => {
      const body = <div className={`min-w-0 px-4 py-1 sm:px-5 ${index > 0 ? "border-s border-border" : ""}`}>
        <p className="text-xs leading-4 text-muted-foreground sm:text-sm sm:leading-5">{item.label}</p>
        <p className="mt-2 text-2xl font-medium tabular-nums sm:text-3xl">{item.value}</p>
      </div>;
      return item.href
        ? <Link key={item.label} href={item.href} className="rounded-lg transition-colors hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">{body}</Link>
        : <div key={item.label}>{body}</div>;
    })}
  </div>;
}

export default async function DashboardPage() {
  const ctx = await requireClinicContext();
  const [t, proceduresT, locale, stats, specialtySections] = await Promise.all([
    getTranslations("dashboard"),
    getTranslations("procedures"),
    getLocale(),
    getDashboardStats(ctx),
    specialtyDashboardSections(ctx, todayInZone(ctx.organization.timezone)),
  ]);
  const setup = can(ctx, "org.settings.manage") ? await getSetupChecklist(ctx) : null;
  const activeLocale = isLocale(locale) ? locale : "fr";
  const date = new Intl.DateTimeFormat(INTL_LOCALE[activeLocale], {
    timeZone: ctx.organization.timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
  const patientName = (patient: {
    firstName: string;
    lastName: string;
    firstNameAr: string | null;
    lastNameAr: string | null;
  }) =>
    activeLocale === "ar" && (patient.firstNameAr || patient.lastNameAr)
      ? [patient.firstNameAr, patient.lastNameAr].filter(Boolean).join(" ")
      : `${patient.firstName} ${patient.lastName}`;
  const todayMetrics: Metric[] = stats.clinicalStats ? [
    { label: t("visitsToday"), value: stats.clinicalStats.visits },
    { label: t("proceduresToday"), value: stats.clinicalStats.procedures },
    { label: t("patientsSeenToday"), value: stats.clinicalStats.patients },
  ] : [];
  const overviewMetrics: Metric[] = [
    ...(stats.patientStats ? [
      { label: t("patientsTotal"), value: stats.patientStats.active, href: "/patients" },
      { label: t("patientsNew"), value: stats.patientStats.newLast30, href: "/patients" },
    ] : []),
    ...(stats.catalogStats ? [{ label: t("servicesActive"), value: stats.catalogStats.active, href: "/catalog" }] : []),
  ];
  const hasBothRecentLists = stats.recentProcedures !== null && stats.recentPatients !== null;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("today", { date })}
        actions={
          can(ctx, "patient.create") ? (
            <ButtonLink href="/patients/new" className="hidden sm:inline-flex">
              <UserPlusIcon aria-hidden />
              {t("newPatient")}
            </ButtonLink>
          ) : null
        }
      />

      {setup ? <SetupChecklist items={setup} /> : null}

      {specialtySections.map((section) => <div key={section.key}>{section.node}</div>)}

      {todayMetrics.length ? (
        <section className="mb-8 space-y-3" aria-labelledby="today-activity-heading">
          <h2 id="today-activity-heading" className="text-lg font-medium">{t("todayActivity")}</h2>
          <Card className="py-4">
            <MetricRow items={todayMetrics} />
          </Card>
        </section>
      ) : null}

      {stats.catalogStats && stats.catalogStats.demoPrices > 0 && can(ctx, "catalog.manage") ? (
        <Alert className="mb-6 border-warning/50 bg-warning/10">
          <TriangleAlertIcon className="text-warning-foreground" aria-hidden />
          <AlertTitle>{t("demoPricesTitle")}</AlertTitle>
          <AlertDescription>
            <p>{t("demoPricesBody", { count: stats.catalogStats.demoPrices })}</p>
            <ButtonLink href="/catalog" variant="outline" size="sm" className="mt-2">
              <BookOpenIcon aria-hidden />
              {t("demoPricesCta")}
            </ButtonLink>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-5">
        {stats.recentProcedures ? (
          <Card className={hasBothRecentLists ? "lg:col-span-3" : "lg:col-span-5"}>
            <CardHeader>
              <CardTitle>{t("recentClinicalActivity")}</CardTitle>
              <CardDescription>{t("recentClinicalDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.recentProcedures.length > 0 ? (
                <ul className="divide-y">
                  {stats.recentProcedures.map((procedure) => {
                    const serviceName = procedure.serviceSnapshot.name[activeLocale]
                      || procedure.serviceSnapshot.name.fr;
                    const name = patientName({
                      firstName: procedure.patientFirstName,
                      lastName: procedure.patientLastName,
                      firstNameAr: procedure.patientFirstNameAr,
                      lastNameAr: procedure.patientLastNameAr,
                    });
                    return (
                      <li key={procedure.id}>
                        <Link
                          href={`/patients/${procedure.patientId}?tab=clinical`}
                          className="flex items-start justify-between gap-3 rounded-lg px-1 py-3 transition-colors hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium"><bdi>{serviceName}</bdi></span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                              <bdi>{name}</bdi> · <bdi>{procedure.patientNumber}</bdi>
                            </span>
                            <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
                              {formatDateOnly(procedure.serviceDate)} · <bdi>{withTitle(procedure.providerTitle, procedure.providerName)}</bdi>
                            </span>
                          </span>
                          <Badge variant={procedure.status === "completed" ? "outline" : "secondary"}>
                            {proceduresT(`status.${procedure.status}`)}
                          </Badge>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="rounded-xl border border-dashed p-5 text-center">
                  <ClipboardCheckIcon className="mx-auto size-7 text-muted-foreground" aria-hidden />
                  <p className="mt-2 text-sm text-muted-foreground">{t("noClinicalActivity")}</p>
                  <ButtonLink href="/patients" variant="outline" size="sm" className="mt-3">
                    {t("choosePatient")}
                  </ButtonLink>
                </div>
              )}
            </CardContent>
          </Card>
        ) : null}

        {stats.recentPatients ? (
          <Card className={hasBothRecentLists ? "lg:col-span-2" : "lg:col-span-5"}>
            <CardHeader>
              <CardTitle>{t("recentPatients")}</CardTitle>
              <CardDescription>{t("recentPatientsDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.recentPatients.length > 0 ? (
                <ul className="divide-y">
                  {stats.recentPatients.map((patient) => (
                    <li key={patient.id}>
                      <Link
                        href={`/patients/${patient.id}`}
                        className="flex items-center justify-between gap-3 rounded-lg px-1 py-3 transition-colors hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium"><bdi>{patientName(patient)}</bdi></span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            <bdi>{patient.patientNumber}</bdi>{patient.phone ? <> · <bdi dir="ltr">{formatPhone(patient.phone, ctx.organization.countryCode)}</bdi></> : null}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {new Intl.DateTimeFormat(INTL_LOCALE[activeLocale], {
                            timeZone: ctx.organization.timezone,
                            day: "2-digit",
                            month: "short",
                          }).format(patient.createdAt)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-xl border border-dashed p-5 text-center">
                  <UsersIcon className="mx-auto size-7 text-muted-foreground" aria-hidden />
                  <p className="mt-2 text-sm text-muted-foreground">{t("noRecentPatients")}</p>
                  {can(ctx, "patient.create") ? (
                    <ButtonLink href="/patients/new" variant="outline" size="sm" className="mt-3">
                      {t("newPatient")}
                    </ButtonLink>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>

      {overviewMetrics.length ? <section className="mt-8 space-y-3" aria-labelledby="clinic-overview-heading">
        <h2 id="clinic-overview-heading" className="text-lg font-medium">{t("clinicOverview")}</h2>
        <Card className="py-4"><MetricRow items={overviewMetrics} /></Card>
      </section> : null}

      {stats.patientStats && stats.patientStats.active === 0 && can(ctx, "patient.create") ? (
        <div className="mt-6 flex justify-center">
          <ButtonLink href="/patients/new" size="lg">
            <UsersIcon aria-hidden />
            {t("newPatient")}
          </ButtonLink>
        </div>
      ) : null}
    </>
  );
}
