import { getTranslations } from "next-intl/server";
import type { PatientSoreThroatScores } from "../server/scores";
import { SoreThroatScoreButton, SoreThroatScoreList, SourceNote } from "./score-controls";
import type { Provider } from "./shared";

/** Clinical scores of the patient, in the clinical tab: the McIsaac scores recorded, newest first. */
export async function ScoresPanel({ patientId, data, providers, canRecord, currentProviderId }: {
  patientId: string; data: PatientSoreThroatScores; providers: Provider[]; canRecord: boolean; currentProviderId: string;
}) {
  const t = await getTranslations("specialtyModules.general_medicine.scores");
  const defaultProviderId = providers.some((p) => p.id === currentProviderId) ? currentProviderId : undefined;
  return (
    <section id="scores" className="scroll-mt-24 space-y-3" aria-labelledby="scores-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="scores-heading" className="text-lg font-semibold">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        {canRecord ? (
          <SoreThroatScoreButton patientId={patientId} appointmentId={null} age={data.age} providers={providers} defaultProviderId={defaultProviderId} />
        ) : null}
      </div>
      {data.count ? (
        <div className="space-y-2">
          <SoreThroatScoreList scores={data.scores} count={data.count} canRecord={canRecord} />
          <SourceNote />
        </div>
      ) : (
        <p className="rounded-xl border border-dashed bg-card p-5 text-center text-sm text-muted-foreground">{t("mcisaac.none")}</p>
      )}
    </section>
  );
}
