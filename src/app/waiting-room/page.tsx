import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BoardRefresh } from "./board-refresh";
import { getWaitingRoomBoard } from "@/features/agenda/server";
import { can, requireClinicContext } from "@/server/auth/context";
import { ForbiddenState } from "@/components/app/page-header";
import { Clock3Icon, DoorOpenIcon } from "lucide-react";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("waitingRoom"))("title") };
}

export default async function WaitingRoomPage() {
  const ctx = await requireClinicContext();
  if (!can(ctx, "appointment.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const [board, t] = await Promise.all([getWaitingRoomBoard(ctx), getTranslations("waitingRoom")]);
  return (
    <main className="min-h-dvh bg-background p-5 text-foreground sm:p-8 lg:p-12">
      <BoardRefresh />
      <header className="mx-auto mb-8 flex max-w-7xl flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <p className="text-sm font-medium text-primary"><bdi>{board.clinicName}</bdi></p>
          <h1 className="mt-2 font-display text-3xl font-medium sm:text-5xl">{t("title")}</h1>
          <p className="mt-2 text-lg text-muted-foreground"><bdi>{board.siteName}</bdi></p>
        </div>
        <p className="border-s-2 border-primary ps-3 text-sm text-muted-foreground">{t("privacy")}</p>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <section className="rounded-xl border bg-card p-5 sm:p-8">
          <div className="mb-5 flex items-center gap-3">
            <DoorOpenIcon className="size-6 text-primary" aria-hidden />
            <h2 className="font-display text-2xl font-medium">{t("calledNow")}</h2>
          </div>
          {board.calls.length ? (
            <div className="divide-y border-y">
              {board.calls.map((call, index) => (
                <article key={`${call.appointmentId}-${call.calledAt.toISOString()}`} className={`grid gap-2 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6 ${index === 0 ? "border-s-4 border-primary ps-4" : ""}`}>
                  <p className="text-3xl font-medium"><bdi>{call.patientName}</bdi></p>
                  <div className="sm:text-end">
                    <p className="text-sm text-muted-foreground">{t("proceedTo")}</p>
                    <p className="mt-1 text-xl font-medium"><bdi>{call.destination}</bdi></p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
              <Clock3Icon className="mx-auto mb-3 size-9" aria-hidden />
              {t("noCall")}
            </div>
          )}
        </section>

        <section className="rounded-xl border bg-card p-5 sm:p-8">
          <h2 className="font-display text-2xl font-medium">{t("waiting")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("waitingHint")}</p>
          {board.waitingPatients.length ? (
            <div className="mt-5 divide-y border-y">
              {board.waitingPatients.map((patient) => (
                <p key={patient.appointmentId} className="py-4 text-xl font-medium">
                  <bdi>{patient.patientName}</bdi>
                </p>
              ))}
            </div>
          ) : <p className="mt-6 border-s-2 border-border ps-4 text-muted-foreground">{t("empty")}</p>}
        </section>
      </div>
    </main>
  );
}
