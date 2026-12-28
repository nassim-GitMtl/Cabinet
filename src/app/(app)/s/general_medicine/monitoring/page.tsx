import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { patientDisplayName } from "@/features/patients/display";
import { listProviders } from "@/features/patients/server";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { can, requireClinicContext } from "@/server/auth/context";
import { hasSpecialty } from "@/specialties/access";
import { DueLabel } from "@/specialties/general_medicine/components/monitoring-controls";
import { DUE_SOON_DAYS } from "@/specialties/general_medicine/monitoring";
import { listDueChecks } from "@/specialties/general_medicine/server/monitoring";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("specialtyModules.general_medicine.monitoring.worklist"))("title") };
}

/** Checks of active chronic follow-up plans that are late or due within the month, across the clinic's patients. */
export default async function MonitoringWorklistPage(props: PageProps<"/s/general_medicine/monitoring">) {
  const ctx = await requireClinicContext();
  if (!hasSpecialty(ctx, "general_medicine") || !can(ctx, "general_medicine.read") || !can(ctx, "clinical.read") || !can(ctx, "patient.read")) {
    return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  }
  const sp = await props.searchParams;
  const lateOnly = sp.view === "late";
  // "My patients" is offered to practitioners only: the checks they are responsible for.
  const isProvider = (await listProviders(ctx)).some((provider) => provider.id === ctx.membershipId);
  const mine = sp.who === "mine" && isProvider;
  const today = todayInZone(ctx.organization.timezone);
  const [t, m, core, { rows, truncated }] = await Promise.all([
    getTranslations("specialtyModules.general_medicine.monitoring.worklist"),
    getTranslations("specialtyModules.general_medicine.monitoring"),
    getTranslations("clinicalCore.chronic"),
    listDueChecks(ctx, { today, lateOnly, providerId: mine ? ctx.membershipId : null }),
  ]);
  const href = (view: "due" | "late", who: "all" | "mine") => {
    const query = new URLSearchParams();
    if (view === "late") query.set("view", "late");
    if (who === "mine") query.set("who", "mine");
    return `/s/general_medicine/monitoring${query.size ? `?${query}` : ""}`;
  };
  const view = lateOnly ? "late" : "due";
  const who = mine ? "mine" : "all";
  const segment = (active: boolean) => cn(
    "flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium transition-colors",
    active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
  );

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle", { days: DUE_SOON_DAYS })} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <nav aria-label={t("viewLabel")} className="flex gap-1 rounded-lg border bg-card p-1">
          <Link href={href("due", who)} aria-current={view === "due" ? "page" : undefined} className={segment(view === "due")}>{t("viewDue", { days: DUE_SOON_DAYS })}</Link>
          <Link href={href("late", who)} aria-current={view === "late" ? "page" : undefined} className={segment(view === "late")}>{t("viewLate")}</Link>
        </nav>
        {isProvider ? (
          <nav aria-label={t("whoLabel")} className="flex gap-1 rounded-lg border bg-card p-1">
            <Link href={href(view, "all")} aria-current={who === "all" ? "page" : undefined} className={segment(who === "all")}>{t("everyone")}</Link>
            <Link href={href(view, "mine")} aria-current={who === "mine" ? "page" : undefined} className={segment(who === "mine")}>{t("mine")}</Link>
          </nav>
        ) : null}
        {rows.length ? <p className="text-sm text-muted-foreground tabular-nums sm:ms-auto">{t("count", { count: rows.length })}</p> : null}
      </div>

      {rows.length ? (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div aria-hidden className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_8rem_minmax(0,0.9fr)_11rem] gap-4 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground lg:grid">
            <span>{t("patient")}</span>
            <span>{t("check")}</span>
            <span>{t("lastDone")}</span>
            <span>{t("provider")}</span>
            <span>{t("due")}</span>
          </div>
          <ul className="divide-y">
            {rows.map((row) => (
              <li key={row.checkId} className="grid gap-x-4 gap-y-1 px-4 py-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_8rem_minmax(0,0.9fr)_11rem] lg:items-center">
                <span className="min-w-0">
                  <Link href={`/patients/${row.patientId}?tab=clinical#monitoring`} className="font-medium hover:underline">
                    <bdi>{patientDisplayName(row)}</bdi>
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    <span dir="ltr" className="tabular-nums">{row.patientNumber}</span>
                    {row.phone ? <>{" · "}<a href={`tel:${row.phone}`} dir="ltr" className="tabular-nums hover:text-foreground">{formatPhone(row.phone)}</a></> : null}
                  </span>
                </span>
                <span className="min-w-0">
                  <bdi className="text-sm">{row.code === "other" && row.customLabel ? row.customLabel : m(`codes.${row.code}`)}</bdi>
                  <span className="block text-xs text-muted-foreground">
                    <bdi>{row.program === "other" && row.planLabel ? row.planLabel : core(`programs.${row.program}`)}</bdi>
                    {" · "}{m("every", { count: row.intervalMonths })}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground tabular-nums lg:text-sm">
                  {row.lastDoneOn ? <><span className="lg:hidden">{t("lastDone")} </span>{formatDateOnly(row.lastDoneOn)}</> : m("neverDone")}
                </span>
                <span className="text-xs text-muted-foreground lg:text-sm"><bdi>{withTitle(row.providerTitle, row.providerName)}</bdi></span>
                <DueLabel state={row.state} dueOn={row.dueOn} bare />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
          {lateOnly ? t("emptyLate") : t("empty", { days: DUE_SOON_DAYS })}
        </p>
      )}
      {truncated ? <p className="mt-3 text-xs text-muted-foreground">{t("truncated", { count: rows.length })}</p> : null}
    </>
  );
}
