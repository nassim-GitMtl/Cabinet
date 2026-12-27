import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { ReferralItem } from "@/features/correspondence/components/referrals-section";
import { listOpenReferrals } from "@/features/correspondence/server";
import { OverdueOrders, ResultsToReview } from "@/features/diagnostics/components/results-worklist";
import { getResultsWorklist } from "@/features/diagnostics/server";
import { listNotesToCosign } from "@/features/notes/server";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("diagnostics"))("worklist.title") };
}

/** What is waiting on the clinic's doctors: results to read, orders without a result, referrals without an answer. */
export default async function ResultsPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireClinicContext();
  const t = await getTranslations("diagnostics");
  const tr = await getTranslations("correspondence");
  if (!can(ctx, "clinical.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const sp = await props.searchParams;
  // A practitioner starts with their own orders; everyone else sees the clinic's.
  const signer = can(ctx, "clinical.sign");
  const scope = sp.scope === "all" || !signer ? "all" : "mine";
  const [worklist, referrals, toCosign] = await Promise.all([
    getResultsWorklist(ctx, scope), listOpenReferrals(ctx), signer ? listNotesToCosign(ctx, scope) : Promise.resolve([]),
  ]);
  const tn = await getTranslations("notes");
  const tab = (value: "mine" | "all", label: string) => (
    <Link
      href={value === "mine" ? "/results" : "/results?scope=all"}
      aria-current={scope === value ? "page" : undefined}
      className={cn("rounded-md px-3 py-1.5 text-sm transition-colors", scope === value ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
    >
      {label}
    </Link>
  );
  return (
    <>
      <PageHeader
        title={t("worklist.title")}
        description={t("worklist.description")}
        actions={signer ? <nav aria-label={t("worklist.scope")} className="inline-flex gap-1 rounded-lg border bg-muted/40 p-1">{tab("mine", t("worklist.mine"))}{tab("all", t("worklist.all"))}</nav> : null}
      />
      <div className="@container space-y-6">
        <section className="overflow-hidden rounded-xl border bg-card" aria-labelledby="to-review">
          <h2 id="to-review" className="border-b px-4 py-3 font-semibold sm:px-5">
            {t("worklist.toReview")} <span className="font-normal text-muted-foreground tabular-nums">{worklist.toReview.length}</span>
          </h2>
          <ResultsToReview results={worklist.toReview} canReview={signer && !ctx.readOnlyCopy} today={todayInZone(ctx.organization.timezone)} />
        </section>
        {signer ? (
          <section id="notes-to-cosign" className="overflow-hidden rounded-xl border bg-card" aria-labelledby="to-cosign">
            <h2 id="to-cosign" className="border-b px-4 py-3 font-semibold sm:px-5">
              {t("worklist.toCosign")} <span className="font-normal text-muted-foreground tabular-nums">{toCosign.length}</span>
            </h2>
            <p className="border-b px-4 py-2 text-xs text-muted-foreground sm:px-5">{t("worklist.toCosignHint")}</p>
            {toCosign.length ? (
              <ul className="divide-y">
                {toCosign.map((note) => (
                  <li key={note.id}>
                    <Link href={`/patients/${note.patientId}/notes/${note.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-accent/40 sm:px-5">
                      <span className="min-w-0">
                        <span className="font-medium"><bdi>{note.patientName}</bdi></span>
                        <span className="block text-xs text-muted-foreground">
                          {tn(`kinds.${note.kind}` as never)} · {formatDateOnly(note.serviceDate)} · {tn("author", { name: note.authorName })}
                        </span>
                      </span>
                      <span className="text-xs text-muted-foreground"><bdi>{note.providerName}</bdi></span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">{t("worklist.noneToCosign")}</p>
            )}
          </section>
        ) : null}
        <section className="overflow-hidden rounded-xl border bg-card" aria-labelledby="overdue">
          <h2 id="overdue" className="border-b px-4 py-3 font-semibold sm:px-5">
            {t("worklist.overdue")} <span className="font-normal text-muted-foreground tabular-nums">{worklist.overdue.length}</span>
          </h2>
          <p className="border-b px-4 py-2 text-xs text-muted-foreground sm:px-5">{t("worklist.overdueHint")}</p>
          <OverdueOrders orders={worklist.overdue} />
        </section>
        <section className="overflow-hidden rounded-xl border bg-card" aria-labelledby="open-referrals">
          <h2 id="open-referrals" className="border-b px-4 py-3 font-semibold sm:px-5">{t("worklist.referrals")}</h2>
          {referrals.toAnswer.length || referrals.awaitingReport.length ? (
            <ul className="divide-y">
              {[...referrals.toAnswer, ...referrals.awaitingReport].map((row) => (
                <ReferralItem key={row.id} row={row} showPatient patientHref={`/patients/${row.patientId}?tab=clinical`} />
              ))}
            </ul>
          ) : (
            <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">{tr("referrals.noneOpen")}</p>
          )}
        </section>
      </div>
    </>
  );
}
