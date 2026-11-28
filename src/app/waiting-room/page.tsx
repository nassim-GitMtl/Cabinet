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
    <main className="min-h-dvh bg-[radial-gradient(circle_at_top_left,oklch(0.96_0.035_175),transparent_45%),linear-gradient(to_bottom,oklch(0.99_0.005_80),oklch(0.96_0.01_80))] p-5 text-foreground sm:p-8 lg:p-12">
      <BoardRefresh />
      <header className="mx-auto mb-8 flex max-w-7xl flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">{board.clinicName}</p>
          <h1 className="mt-2 font-display text-3xl font-semibold sm:text-5xl">{t("title")}</h1>
          <p className="mt-2 text-lg text-muted-foreground"><bdi>{board.siteName}</bdi></p>
        </div>
        <p className="rounded-full border bg-background/80 px-4 py-2 text-sm text-muted-foreground">{t("privacy")}</p>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <section className="rounded-3xl border bg-card/90 p-5 shadow-sm sm:p-8">
          <div className="mb-5 flex items-center gap-3">
            <DoorOpenIcon className="size-7 text-primary" aria-hidden />
            <h2 className="font-display text-2xl font-semibold">{t("calledNow")}</h2>
          </div>
          {board.calls.length ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {board.calls.map((call, index) => (
                <article key={`${call.ticketNumber}-${call.calledAt.toISOString()}`} className={index === 0 ? "rounded-2xl bg-primary p-6 text-primary-foreground shadow-lg" : "rounded-2xl border bg-background p-6"}>
                  <p className="text-sm font-medium opacity-75">{t("ticket")}</p>
                  <p className="mt-1 text-5xl font-bold tabular-nums"><bdi dir="ltr">{call.ticketNumber}</bdi></p>
                  <p className="mt-5 text-lg font-semibold">{t("proceedTo")}</p>
                  <p className="mt-1 text-2xl"><bdi>{call.destination}</bdi></p>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
              <Clock3Icon className="mx-auto mb-3 size-9" aria-hidden />
              {t("noCall")}
            </div>
          )}
        </section>

        <section className="rounded-3xl border bg-card/90 p-5 shadow-sm sm:p-8">
          <h2 className="font-display text-2xl font-semibold">{t("waiting")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("waitingHint")}</p>
          {board.waitingTickets.length ? (
            <div className="mt-5 flex flex-wrap gap-3">
              {board.waitingTickets.map((ticket) => (
                <span key={ticket} className="inline-flex min-w-20 justify-center rounded-xl border bg-background px-4 py-3 text-2xl font-semibold tabular-nums">
                  <bdi dir="ltr">{ticket}</bdi>
                </span>
              ))}
            </div>
          ) : <p className="mt-6 rounded-xl bg-muted p-5 text-muted-foreground">{t("empty")}</p>}
        </section>
      </div>
    </main>
  );
}
