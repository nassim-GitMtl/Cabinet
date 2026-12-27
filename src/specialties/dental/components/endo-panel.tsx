import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { formatDateOnly } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { NewEndoTreatmentButton } from "./endo-controls";

type TreatmentRow = {
  id: string; toothNumber: string; kind: "initial" | "retreatment"; status: "open" | "completed" | "abandoned" | "entered_in_error";
  startedOn: string; completedOn: string | null; providerName: string; providerTitle: string | null;
  canalCount: number; sessionCount: number;
};

export const endoStatusVariant = (status: TreatmentRow["status"]) =>
  status === "completed" ? "default" as const : status === "entered_in_error" ? "destructive" as const : status === "open" ? "secondary" as const : "outline" as const;

/** Root canal treatments in the patient file, newest first: tooth, where the treatment stands, canals and sessions. */
export async function EndoPanel({ patientId, treatments, teeth, providers, canWrite, today, currentProviderId }: {
  patientId: string; treatments: TreatmentRow[]; teeth: string[]; providers: { id: string; displayName: string; title: string | null }[];
  canWrite: boolean; today: string; currentProviderId: string;
}) {
  const t = await getTranslations("specialtyModules.dentistry.endo");
  const base = `/s/dentistry/patients/${patientId}/endodontic`;
  return (
    <section className="space-y-3" aria-labelledby="endo-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="endo-heading" className="text-lg font-semibold">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        {canWrite ? (
          <NewEndoTreatmentButton patientId={patientId} teeth={teeth} providers={providers} today={today}
            defaultProviderId={providers.some((p) => p.id === currentProviderId) ? currentProviderId : undefined} />
        ) : null}
      </div>
      {treatments.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {treatments.map((treatment) => (
            <li key={treatment.id}>
              <Link href={`${base}/${treatment.id}`} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-accent/40 sm:grid-cols-[3rem_minmax(0,1fr)_auto]">
                <span className="text-lg font-semibold tabular-nums" dir="ltr">{treatment.toothNumber}</span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{t(`kinds.${treatment.kind}`)}</span>
                    <Badge variant={endoStatusVariant(treatment.status)}>{t(`status.${treatment.status}`)}</Badge>
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {treatment.completedOn ? t("completedOnShort", { date: formatDateOnly(treatment.completedOn) }) : t("since", { date: formatDateOnly(treatment.startedOn) })}
                    {" · "}<bdi>{withTitle(treatment.providerTitle, treatment.providerName)}</bdi>
                  </span>
                </span>
                <span className="col-start-2 flex gap-x-4 text-xs text-muted-foreground sm:col-start-auto">
                  <span>{t("canalCount", { count: treatment.canalCount })}</span>
                  <span>{t("sessionCount", { count: treatment.sessionCount })}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed bg-card p-5 text-center text-sm text-muted-foreground">{t("empty")}</p>
      )}
    </section>
  );
}
