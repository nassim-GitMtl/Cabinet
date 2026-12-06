import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader, ForbiddenState } from "@/components/app/page-header";
import { ButtonLink } from "@/components/button-link";
import { AppointmentCard, EmptyAgenda, type AppointmentViewItem, type QueueSetup } from "@/features/agenda/components/agenda-ui";
import { getQueueSetup, listAppointments } from "@/features/agenda/server";
import { addDays, currentTimeInZone, timeInZone, todayInZone, zonedToUtc } from "@/lib/dates";
import { isLate } from "@/features/agenda/status";
import { can, requireClinicContext } from "@/server/auth/context";
import { MonitorUpIcon } from "lucide-react";
import { withTitle } from "@/lib/person-name";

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
      label: withTitle(provider.title, provider.name),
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
      <dl className="mb-8 grid grid-cols-3 rounded-xl border bg-card py-4">
        <ReceptionMetric label={t("todayAppointments")} value={items.length} />
        <ReceptionMetric label={t("queue.waitingSection")} value={queue.length} divided />
        <ReceptionMetric label={t("queue.treatmentSection")} value={inTreatment.length} divided />
      </dl>
      {active.length ? (
        <div className="space-y-8">
          <QueueSection title={t("queue.waitingSection")} count={queue.length} tone="waiting">
            {queue.map((item) => <AppointmentCard key={item.id} item={item} canManage={can(ctx, "appointment.manage")} reception queueSetup={queueSetup} />)}
          </QueueSection>
          <QueueSection title={t("queue.treatmentSection")} count={inTreatment.length} tone="treatment">
            {inTreatment.map((item) => <AppointmentCard key={item.id} item={item} canManage={can(ctx, "appointment.manage")} reception queueSetup={queueSetup} />)}
          </QueueSection>
          <QueueSection title={t("queue.expectedSection")} count={expected.length} tone="expected">
            {expected.map((item) => <AppointmentCard key={item.id} item={item} canManage={can(ctx, "appointment.manage")} reception queueSetup={queueSetup} />)}
          </QueueSection>
        </div>
      ) : <EmptyAgenda reception />}
    </>
  );
}

function ReceptionMetric({ label, value, divided = false }: { label: string; value: number; divided?: boolean }) {
  return (
    <div className={`min-w-0 px-4 sm:px-5 ${divided ? "border-s border-border" : ""}`}>
      <dt className="text-xs leading-4 text-muted-foreground sm:text-sm sm:leading-5">{label}</dt>
      <dd className="mt-2 text-2xl font-medium tabular-nums sm:text-3xl">{value}</dd>
    </div>
  );
}

const QUEUE_TONE = {
  waiting: "bg-amber-500",
  treatment: "bg-primary",
  expected: "bg-muted-foreground/45",
} as const;

function QueueSection({ title, count, tone, children }: { title: string; count: number; tone: keyof typeof QUEUE_TONE; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <section aria-labelledby={`reception-${tone}`}>
      <div className="mb-3 flex items-center gap-2">
        <span className={`size-2 shrink-0 rounded-full ${QUEUE_TONE[tone]}`} aria-hidden />
        <h2 id={`reception-${tone}`} className="text-lg font-medium">{title}</h2>
        <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
      </div>
      <div className="divide-y overflow-hidden rounded-xl border bg-card">{children}</div>
    </section>
  );
}
