import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, InboxIcon, ListRestartIcon, Settings2Icon } from "lucide-react";
import { PageHeader, ForbiddenState } from "@/components/app/page-header";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppointmentCard, NewAppointmentButton, type AppointmentViewItem } from "@/features/agenda/components/agenda-ui";
import { appointmentStatus, isLate, TONE_DOT } from "@/features/agenda/status";
import { providerAgendaColor } from "@/features/agenda/provider-colors";
import { getAgendaSetup, getBookingPatient, listAppointments } from "@/features/agenda/server";
import { countPendingRequests } from "@/features/booking/server";
import { addDays, currentTimeInZone, isoWeekday, parseDateOnly, timeInZone, todayInZone, zonedToUtc } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { can, requireClinicContext } from "@/server/auth/context";
import { withTitle } from "@/lib/person-name";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("agenda"))("title") };
}

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireClinicContext();
  const t = await getTranslations("agenda");
  if (!can(ctx, "appointment.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const sp = await searchParams;
  const rawDate = typeof sp.date === "string" ? sp.date : "";
  const date = parseDateOnly(rawDate) ?? todayInZone(ctx.organization.timezone);
  const view = sp.view === "week" ? "week" : "day";
  // Weeks start on Sunday (Algerian working week Sun–Thu).
  const weekStart = addDays(date, -(isoWeekday(date) % 7));
  const days = view === "week" ? Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)) : [date];
  const from = zonedToUtc(days[0]!, "00:00", ctx.organization.timezone);
  const to = zonedToUtc(addDays(days[days.length - 1]!, 1), "00:00", ctx.organization.timezone);
  const step = view === "week" ? 7 : 1;
  const href = (d: string) => `/agenda?date=${d}${view === "week" ? "&view=week" : ""}`;
  const bookFor = typeof sp.patient === "string" && can(ctx, "appointment.manage") ? sp.patient : null;
  const [setup, rows, locale, pendingRequests, bookingPatient] = await Promise.all([
    getAgendaSetup(ctx), listAppointments(ctx, from, to), getLocale(), countPendingRequests(ctx), bookFor ? getBookingPatient(ctx, bookFor) : null,
  ]);
  const tb = await getTranslations("booking");
  const ts = await getTranslations("agendaSettings");
  const language = locale === "ar" || locale === "en" ? locale : "fr";
  const today = todayInZone(ctx.organization.timezone);
  const nowTime = currentTimeInZone(ctx.organization.timezone);
  const items: AppointmentViewItem[] = rows.map((item) => ({
    ...item,
    patientName: `${item.firstName} ${item.lastName}`,
    providerTitle: item.providerTitle,
    providerAgendaColor: item.providerAgendaColor,
    chairName: item.chairName,
    typeName: item.typeName?.[language] ?? item.typeName?.fr ?? null,
    startTime: timeInZone(item.startsAt, ctx.organization.timezone),
    endTime: timeInZone(item.endsAt, ctx.organization.timezone),
    date: todayInZone(ctx.organization.timezone, item.startsAt),
    durationMin: Math.round((item.endsAt.getTime() - item.startsAt.getTime()) / 60_000),
    waitingSince: (item.waitingAt ?? item.arrivedAt)?.toISOString() ?? null,
    lastCalledAt: item.lastCalledAt?.toISOString() ?? null,
    callCount: Number(item.callCount),
  })).map((item) => ({ ...item, late: isLate(item, today, nowTime) }));
  const setupView = {
    providers: setup.providers.map((provider) => ({ value: provider.id, label: withTitle(provider.title, provider.displayName) })),
    chairs: setup.chairs.map((chair) => ({ value: chair.id, label: chair.name })),
    types: setup.types.map((type) => ({ value: type.id, label: type.name[language] ?? type.name.fr, durationMin: type.defaultDurationMin })),
  };
  const intl = language === "ar" ? "ar-DZ" : language === "en" ? "en-GB" : "fr-DZ";
  const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intl, { ...opts, timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const displayDate =
    view === "week"
      ? `${fmtDay(days[0]!, { day: "numeric", month: "short" })} – ${fmtDay(days[6]!, { day: "numeric", month: "short", year: "numeric" })}`
      : fmtDay(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const canManage = can(ctx, "appointment.manage");
  // One dentist uses the whole width; more share it in up to three columns.
  const columns = setup.providers.length >= 3 ? "lg:grid-cols-2 xl:grid-cols-3" : setup.providers.length === 2 ? "lg:grid-cols-2" : "";

  return (
    <>
      <PageHeader
        title={t("title")}
        description={displayDate}
        actions={
          <>
            <ButtonLink href="/settings/agenda" variant="ghost" size="icon" aria-label={ts("title")}>
              <Settings2Icon aria-hidden />
            </ButtonLink>
            <ButtonLink href="/agenda/requests" variant="outline">
              <InboxIcon aria-hidden />
              {tb("requests")}
              {pendingRequests ? <span className="rounded-full bg-primary/10 px-1.5 text-xs leading-5 text-primary tabular-nums">{pendingRequests}</span> : null}
            </ButtonLink>
            {canManage ? <ButtonLink href="/agenda/waitlist" variant="outline"><ListRestartIcon aria-hidden />{t("waitlist")}</ButtonLink> : null}
            {canManage ? <NewAppointmentButton key={bookingPatient?.id ?? "new"} setup={setupView} date={date} patient={bookingPatient} /> : null}
          </>
        }
      />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-2">
          <ButtonLink href={href(addDays(date, -step))} variant="outline" size="icon" aria-label={t(view === "week" ? "previousWeek" : "previousDay")}>
            <ChevronLeftIcon className="rtl:rotate-180" aria-hidden />
          </ButtonLink>
          <ButtonLink href={href(today)} variant="outline">{t("today")}</ButtonLink>
          <ButtonLink href={href(addDays(date, step))} variant="outline" size="icon" aria-label={t(view === "week" ? "nextWeek" : "nextDay")}>
            <ChevronRightIcon className="rtl:rotate-180" aria-hidden />
          </ButtonLink>
          <nav className="ms-1 inline-flex rounded-lg bg-muted p-0.5 text-sm" aria-label={t("viewLabel")}>
            {(["day", "week"] as const).map((v) => (
              <Link
                key={v}
                href={`/agenda?date=${date}${v === "week" ? "&view=week" : ""}`}
                aria-current={view === v ? "page" : undefined}
                className={cn("rounded-md px-3 py-1.5 font-medium transition-colors duration-150 pointer-coarse:py-2.5", view === v ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}
              >
                {t(v === "day" ? "dayView" : "weekView")}
              </Link>
            ))}
          </nav>
        </div>
        <form className="flex items-center gap-2" action="/agenda">
          {view === "week" ? <input type="hidden" name="view" value="week" /> : null}
          <Input type="date" name="date" defaultValue={date} aria-label={t("date")} className="w-auto" />
          <Button type="submit" variant="outline"><CalendarDaysIcon aria-hidden />{t("go")}</Button>
        </form>
      </div>

      {view === "week" ? (
        <div className="overflow-hidden rounded-2xl border bg-card md:grid md:grid-cols-7">
          {days.map((d) => {
            const dayItems = items.filter((item) => item.date === d);
            const isToday = d === today;
            return (
              <section key={d} className="min-w-0 border-b p-2 last:border-b-0 md:border-e md:border-b-0 md:last:border-e-0" aria-label={fmtDay(d, { weekday: "long", day: "numeric", month: "long" })}>
                <Link href={`/agenda?date=${d}`} className="flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 transition-colors duration-150 hover:bg-muted">
                  <span className={cn("flex items-center gap-1.5 text-sm font-medium capitalize", isToday && "text-primary")}>
                    {isToday ? <span className="size-1.5 rounded-full bg-primary" aria-hidden /> : null}
                    {fmtDay(d, { weekday: "short", day: "numeric" })}
                  </span>
                  {dayItems.length ? <span className="text-xs text-muted-foreground tabular-nums">{dayItems.length}</span> : null}
                </Link>
                {dayItems.length ? (
                  <ul className="mt-1 space-y-0.5">
                    {dayItems.map((item) => (
                      <li key={item.id}>
                        <Link href={`/agenda?date=${d}`} className={cn("flex items-start gap-2 rounded-lg border-s-[3px] px-2 py-1.5 text-xs transition-colors duration-150 hover:bg-muted", item.visitStatus === "completed" && "opacity-60")} style={{ borderInlineStartColor: providerAgendaColor(item.providerAgendaColor) }}>
                          <span className={cn("mt-1 size-2 shrink-0 rounded-full", TONE_DOT[appointmentStatus(item).tone])} aria-hidden />
                          <span className="min-w-0">
                            <bdi dir="ltr" className="block font-medium tabular-nums">{item.startTime}</bdi>
                            <span className="block truncate"><bdi>{item.patientName}</bdi></span>
                            {setup.providers.length > 1 ? <span className="block truncate text-muted-foreground"><bdi>{item.providerName}</bdi></span> : null}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : setup.providers.length ? (
        <div className={cn("grid gap-4", columns)}>
          {setup.providers.map((provider) => {
            const providerItems = items.filter((item) => item.providerId === provider.id);
            // On today, a "now" line sits before the first appointment that has not started yet.
            const nowIndex = date === today ? (() => { const i = providerItems.findIndex((item) => item.startTime > nowTime); return i === -1 ? providerItems.length : i; })() : -1;
            const nowLine = (
              <li key="now" className="flex items-center gap-2 px-3 py-1 text-xs font-medium text-primary">
                <span className="tabular-nums">{t("now", { time: nowTime })}</span>
                <span className="h-px flex-1 bg-primary/40" aria-hidden />
              </li>
            );
            return (
              <section key={provider.id} className="min-w-0 overflow-hidden rounded-2xl border border-s-4 bg-card" style={{ borderInlineStartColor: providerAgendaColor(provider.agendaColor) }} aria-labelledby={`provider-${provider.id}`}>
                <h2 id={`provider-${provider.id}`} className="flex items-center justify-between gap-2 border-b px-4 py-3 text-sm font-medium">
                  <span className="flex min-w-0 items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: providerAgendaColor(provider.agendaColor) }} aria-hidden /><bdi className="truncate">{withTitle(provider.title, provider.displayName)}</bdi></span>
                  <span className="text-xs font-normal text-muted-foreground">{t("count", { count: providerItems.length })}</span>
                </h2>
                {providerItems.length ? (
                  <ol className="divide-y p-1">
                    {providerItems.flatMap((item, index) => [
                      ...(index === nowIndex ? [nowLine] : []),
                      <li key={item.id}><AppointmentCard item={item} canManage={canManage} setup={setupView} /></li>,
                    ])}
                    {nowIndex === providerItems.length ? nowLine : null}
                  </ol>
                ) : <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("emptyDay")}</p>}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">{t("noProviders")}</div>
      )}
    </>
  );
}
