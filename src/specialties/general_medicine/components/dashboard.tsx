import Link from "next/link";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AppointmentStatus } from "@/features/agenda/components/agenda-ui";
import { formatDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { DIAGNOSIS_DAYS, type PracticeDashboard } from "../server/dashboard";
import { CloseVisitDialog } from "./close-visit-dialog";

const ROW_LINK = "rounded-lg transition-colors hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed p-5 text-center">
      <p className="text-sm text-muted-foreground">{children}</p>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

/** A ranked list with thin bars: the share of each line against the largest. */
function Ranked({ rows }: { rows: { key: string; label: ReactNode; count: number; countLabel: string }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{row.label}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{row.countLabel}</span>
          </div>
          <div className="mt-1.5 h-1 rounded-full bg-muted" aria-hidden>
            <div className="h-1 rounded-full bg-primary/60" style={{ width: `${Math.round((row.count / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The general practitioner's day on the clinic dashboard (docs/MEDICAL-CATALOG.md §2). */
export async function PracticeDashboardSection({ data, today, language, canClose }: {
  data: PracticeDashboard;
  today: string;
  language: "fr" | "en" | "ar";
  canClose: boolean;
}) {
  const [t, documentsT, notesT] = await Promise.all([
    getTranslations("specialtyModules.general_medicine.dashboard"),
    getTranslations("medicalDocuments"),
    getTranslations("notes"),
  ]);
  const count = (value: number, truncated = false) => (truncated ? t("todo.truncated", { count: value }) : String(value));
  const dateLabel = (date: string) => (date === today ? t("sign.todayLabel") : formatDateOnly(date));
  // The visit screen covers today's visit; an earlier visit is read in the patient file.
  const visitHref = (patientId: string, date: string) => (date === today ? `/patients/${patientId}/visit` : `/patients/${patientId}?tab=clinical`);

  const followUpsTotal = data.followUps.late + data.followUps.soon;
  const todo = [
    ...(data.resultsToReview !== null ? [{
      key: "results", label: t("todo.results"), detail: <>{t("todo.resultsDetail")}</>, value: count(data.resultsToReview),
      empty: data.resultsToReview === 0, href: "/results",
    }] : []),
    ...(data.notesToCosign !== null ? [{
      key: "cosign", label: t("todo.cosign"), detail: <>{t("todo.cosignDetail")}</>, value: count(data.notesToCosign),
      empty: data.notesToCosign === 0, href: "/results#notes-to-cosign",
    }] : []),
    {
      key: "follow-ups", label: t("todo.followUps"),
      detail: <>
        <span className={cn(data.followUps.late > 0 && "font-medium text-destructive")}>{t("todo.late", { count: data.followUps.late })}</span>
        {" · "}{t("todo.soon", { count: data.followUps.soon })}
      </>,
      value: count(followUpsTotal, data.followUps.truncated), empty: followUpsTotal === 0,
      href: data.mine ? "/s/general_medicine/monitoring?who=mine" : "/s/general_medicine/monitoring",
    },
    ...(data.vaccinationReminders !== null ? [{
      key: "vaccinations", label: t("todo.vaccinations"), detail: <>{t("todo.vaccinationsDetail")}</>, value: count(data.vaccinationReminders),
      empty: data.vaccinationReminders === 0, href: "/follow-ups?tab=vaccinations",
    }] : []),
  ];

  const signColumns = [
    ...(data.openVisits ? [{
      key: "visits", title: t("sign.openVisits"), total: data.openVisits.total, shown: data.openVisits.rows.length,
      empty: t("sign.openVisitsEmpty"),
      rows: data.openVisits.rows.map((visit) => (
        <li key={visit.encounterId} className="flex min-h-14 items-center gap-3 py-1.5">
          <Link href={visitHref(visit.patientId, visit.serviceDate)} className={cn(ROW_LINK, "min-w-0 flex-1 px-1 py-1")}>
            <span className="block truncate font-medium"><bdi>{visit.patientName}</bdi></span>
            <span className="block text-xs text-muted-foreground tabular-nums">{dateLabel(visit.serviceDate)}</span>
          </Link>
          {visit.unsignedNotes > 0 ? (
            <Link href={visitHref(visit.patientId, visit.serviceDate)}
              className={cn(ROW_LINK, "shrink-0 px-2 py-1 text-xs font-medium text-warning-foreground underline-offset-4 hover:underline")}>
              {t("sign.unsignedNotes", { count: visit.unsignedNotes })}
            </Link>
          ) : canClose ? (
            <CloseVisitDialog patientId={visit.patientId} appointmentId={visit.appointmentId} patientName={visit.patientName}
              dateLabel={dateLabel(visit.serviceDate)} fileHref={visitHref(visit.patientId, visit.serviceDate)} />
          ) : null}
        </li>
      )),
    }] : []),
    ...(data.drafts ? [{
      key: "drafts", title: t("sign.drafts"), total: data.drafts.total, shown: data.drafts.rows.length, empty: t("sign.draftsEmpty"),
      rows: data.drafts.rows.map((note) => (
        <li key={note.id} className="flex min-h-14 items-center py-1.5">
          <Link href={`/patients/${note.patientId}/notes/${note.id}`} className={cn(ROW_LINK, "block min-w-0 flex-1 px-1 py-1")}>
            <span className="block truncate font-medium"><bdi>{note.patientName}</bdi></span>
            <span className="block text-xs text-muted-foreground tabular-nums">
              {notesT(`kinds.${note.kind}` as never)} · {dateLabel(note.serviceDate)}
            </span>
          </Link>
        </li>
      )),
    }] : []),
  ];
  const showSign = signColumns.some((column) => column.total > 0);
  const documentsTotal = data.documents.reduce((sum, row) => sum + row.count, 0);

  return (
    <section className="mb-8 space-y-4" aria-labelledby="practice-dashboard-heading">
      <div>
        <h2 id="practice-dashboard-heading" className="text-lg font-medium">{data.mine ? t("titleMine") : t("titleClinic")}</h2>
        {data.mine ? null : <p className="text-sm text-muted-foreground">{t("clinicScope")}</p>}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        {data.today ? (
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle>{t("today.title")}</CardTitle>
              {data.today.appointments.length ? (
                <CardDescription className="tabular-nums">
                  {t("today.progress", { completed: data.today.completed, total: data.today.appointments.length })}
                </CardDescription>
              ) : null}
            </CardHeader>
            <CardContent>
              {data.today.appointments.length ? (
                <ul className="divide-y">
                  {data.today.appointments.map((row) => {
                    const meta = [row.typeName?.[language] || row.typeName?.fr, row.providerName].filter(Boolean).join(" · ");
                    return (
                      <li key={row.id}>
                        <Link href={`/patients/${row.patientId}/visit`} className={cn(ROW_LINK, "flex items-center gap-3 px-1 py-2.5")}>
                          <span className="w-11 shrink-0 text-sm text-muted-foreground tabular-nums" dir="ltr">{row.time}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium"><bdi>{row.patientName}</bdi></span>
                            {meta ? <span className="block truncate text-xs text-muted-foreground"><bdi>{meta}</bdi></span> : null}
                          </span>
                          <AppointmentStatus item={row} />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <Empty action={<ButtonLink href="/agenda" variant="outline" size="sm">{t("today.openAgenda")}</ButtonLink>}>
                  {t("today.empty")}
                </Empty>
              )}
            </CardContent>
          </Card>
        ) : null}

        <Card className={data.today ? "lg:col-span-2" : "lg:col-span-5"}>
          <CardHeader>
            <CardTitle>{t("todo.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {todo.map((row) => (
                <li key={row.key}>
                  <Link href={row.href} className={cn(ROW_LINK, "flex items-center gap-3 px-1 py-3")}>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{row.label}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{row.detail}</span>
                    </span>
                    <span className={cn("shrink-0 text-xl font-medium tabular-nums", row.empty && "text-muted-foreground")}>{row.value}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {showSign ? (
        <Card>
          <CardContent className={cn("grid gap-6", signColumns.length > 1 && "lg:grid-cols-2")}>
            {signColumns.map((column) => (
              <div key={column.key} className="min-w-0">
                <h3 className="flex items-baseline justify-between gap-3 font-medium">
                  {column.title}
                  <span className="text-sm text-muted-foreground tabular-nums">{column.total}</span>
                </h3>
                {column.rows.length ? (
                  <>
                    <ul className="mt-1 divide-y">{column.rows}</ul>
                    {column.total > column.shown ? (
                      <p className="pt-2 text-xs text-muted-foreground">{t("sign.more", { count: column.total - column.shown })}</p>
                    ) : null}
                  </>
                ) : <p className="mt-2 text-sm text-muted-foreground">{column.empty}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("documents.title")}</CardTitle>
            <CardDescription>{t("documents.period")} · {t("documents.total", { count: documentsTotal })}</CardDescription>
          </CardHeader>
          <CardContent>
            {data.documents.length ? (
              <Ranked rows={data.documents.map((row) => ({
                key: row.kind, label: documentsT(`kinds.${row.kind}`), count: row.count, countLabel: String(row.count),
              }))} />
            ) : <Empty>{t("documents.empty")}</Empty>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("diagnoses.title")}</CardTitle>
            <CardDescription>{t("diagnoses.period", { days: DIAGNOSIS_DAYS })}</CardDescription>
          </CardHeader>
          <CardContent>
            {data.diagnoses.length ? (
              <Ranked rows={data.diagnoses.map((row) => ({
                key: `${row.code ?? ""}:${row.label}`,
                label: <>
                  <bdi>{row.label}</bdi>
                  {row.code ? <span className="ms-2 font-mono text-xs text-muted-foreground" dir="ltr">{row.code}</span> : null}
                </>,
                count: row.count, countLabel: t("diagnoses.count", { count: row.count }),
              }))} />
            ) : <Empty>{t("diagnoses.empty")}</Empty>}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
