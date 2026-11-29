import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader, ForbiddenState } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/button-link";
import { AppointmentCard, EmptyAgenda, type AppointmentViewItem, type QueueSetup } from "@/features/agenda/components/agenda-ui";
import { getQueueSetup, listAppointments } from "@/features/agenda/server";
import { addDays, currentTimeInZone, timeInZone, todayInZone, zonedToUtc } from "@/lib/dates";
import { isLate } from "@/features/agenda/status";
import { can, requireClinicContext } from "@/server/auth/context";
import { MonitorUpIcon } from "lucide-react";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("agenda"))("receptionTitle") };
}

export default async function ReceptionPage() {
  const ctx = await requireClinicContext();
  const t = await getTranslations("agenda");
  if (!can(ctx, "appointment.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const date = todayInZone(ctx.organization.timezone);
  const nowTime = currentTimeInZone(ctx.organization.timezone);
  const from = zonedToUtc(date, "00:00", ctx.organization.timezone);
  const to = zonedToUtc(addDays(date, 1), "00:00", ctx.organization.timezone);
  const [rows, rawQueueSetup, locale] = await Promise.all([listAppointments(ctx, from, to), getQueueSetup(ctx), getLocale()]);
  const language = locale === "ar" || locale === "en" ? locale : "fr";
  const queueSetup: QueueSetup = {
    sites: rawQueueSetup.sites.map((site) => ({ value: site.id, label: site.name })),
    chairs: rawQueueSetup.chairs.map((chair) => ({ value: chair.id, label: chair.name, branchId: chair.branchId })),
    providers: rawQueueSetup.providers.map((provider) => ({
      value: provider.id,
      label: [provider.title, provider.name].filter(Boolean).join(" "),
      branchIds: provider.branchIds,
    })),
  };
  const items: AppointmentViewItem[] = rows.map((item) => ({
    ...item,
    patientName: `${item.firstName} ${item.lastName}`,
    providerTitle: item.providerTitle,
    chairName: item.chairName,
    typeName: item.typeName?.[language] ?? item.typeName?.fr ?? null,
    startTime: timeInZone(item.startsAt, ctx.organization.timezone),
    endTime: timeInZone(item.endsAt, ctx.organization.timezone),
    date: todayInZone(ctx.organization.timezone, item.startsAt),
    durationMin: Math.round((item.endsAt.getTime() - item.startsAt.getTime()) / 60_000),
    waitingSince: (item.waitingAt ?? item.arrivedAt)?.toISOString() ?? null,
    lastCalledAt: item.lastCalledAt?.toISOString() ?? null,
    callCount: Number(item.callCount),
  })).map((item) => ({ ...item, late: isLate(item, date, nowTime) }));
  const active = items.filter((item) => item.visitStatus !== "completed");
  const queue = active
    .filter((item) => item.visitStatus === "arrived" || item.visitStatus === "waiting")
    .sort((a, b) => Number(b.queuePriority === "urgent") - Number(a.queuePriority === "urgent") || (a.waitingSince ?? "").localeCompare(b.waitingSince ?? ""));
  const inTreatment = active.filter((item) => item.visitStatus === "in_treatment");
  const expected = active.filter((item) => item.visitStatus === "not_arrived");

  return (
    <>
      <PageHeader
        title={t("receptionTitle")}
        description={t("receptionHint")}
        actions={<ButtonLink href="/waiting-room" target="_blank" variant="outline"><MonitorUpIcon aria-hidden />{t("queue.openDisplay")}</ButtonLink>}
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <Badge variant="outline">{t("scheduledCount", { count: items.length })}</Badge>
        <Badge variant="secondary">{t("waitingCount", { count: queue.length })}</Badge>
        <Badge>{t("treatmentCount", { count: inTreatment.length })}</Badge>
      </div>
      {active.length ? (
        <div className="space-y-7">
          <QueueSection title={t("queue.waitingSection")} count={queue.length}>
            {queue.map((item) => <AppointmentCard key={item.id} item={item} canManage={can(ctx, "appointment.manage")} reception queueSetup={queueSetup} />)}
          </QueueSection>
          <QueueSection title={t("queue.treatmentSection")} count={inTreatment.length}>
            {inTreatment.map((item) => <AppointmentCard key={item.id} item={item} canManage={can(ctx, "appointment.manage")} reception queueSetup={queueSetup} />)}
          </QueueSection>
          <QueueSection title={t("queue.expectedSection")} count={expected.length}>
            {expected.map((item) => <AppointmentCard key={item.id} item={item} canManage={can(ctx, "appointment.manage")} reception queueSetup={queueSetup} />)}
          </QueueSection>
        </div>
      ) : <EmptyAgenda reception />}
    </>
  );
}

function QueueSection({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        <Badge variant="outline">{count}</Badge>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  );
}
