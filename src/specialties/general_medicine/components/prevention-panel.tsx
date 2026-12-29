import { getTranslations } from "next-intl/server";
import type { PatientPrevention } from "../server/prevention";
import { MedicationReviewCard, ScreeningsCard } from "./prevention-controls";
import type { Provider } from "./shared";

/**
 * The patient's prevention record in the clinical tab: screenings already done, as dated and reported, and the review of
 * the current treatments. No screening schedule is proposed here.
 */
export async function PreventionPanel({ patientId, data, providers, canRecord, canDecide, today, currentProviderId }: {
  patientId: string; data: PatientPrevention; providers: Provider[]; canRecord: boolean; canDecide: boolean; today: string;
  currentProviderId: string;
}) {
  const t = await getTranslations("specialtyModules.general_medicine.prevention");
  const defaultProviderId = providers.some((p) => p.id === currentProviderId) ? currentProviderId : undefined;
  const shared = { patientId, providers, defaultProviderId, today };
  return (
    <section id="prevention" className="scroll-mt-24 space-y-3" aria-labelledby="prevention-heading">
      <div>
        <h2 id="prevention-heading" className="text-lg font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <div className="grid gap-3">
        <ScreeningsCard {...shared} screenings={data.screenings} records={data.records} recordCount={data.recordCount} canRecord={canRecord} />
        <MedicationReviewCard {...shared} medicines={data.medicines} reviews={data.reviews} canDecide={canDecide} />
      </div>
    </section>
  );
}
