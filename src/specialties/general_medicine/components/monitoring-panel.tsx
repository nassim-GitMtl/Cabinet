import { getTranslations } from "next-intl/server";
import type { MonitoringPlanView } from "../server/monitoring";
import { MonitoringPlanCard } from "./monitoring-controls";

/** Scheduled checks of the patient's open chronic follow-up plans, in the clinical tab under the plans themselves. */
export async function MonitoringPanel({ patientId, plans, providers, canWrite, today, currentProviderId }: {
  patientId: string; plans: MonitoringPlanView[]; providers: { id: string; displayName: string; title: string | null }[];
  canWrite: boolean; today: string; currentProviderId: string;
}) {
  const [t, core] = await Promise.all([
    getTranslations("specialtyModules.general_medicine.monitoring"),
    getTranslations("clinicalCore.chronic"),
  ]);
  const defaultProviderId = providers.some((p) => p.id === currentProviderId) ? currentProviderId : undefined;
  return (
    <section id="monitoring" className="scroll-mt-24 space-y-3" aria-labelledby="monitoring-heading">
      <div>
        <h2 id="monitoring-heading" className="text-lg font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      {plans.length ? (
        <div className="grid gap-3">
          {plans.map((plan) => (
            <MonitoringPlanCard
              key={plan.carePlanId}
              patientId={patientId}
              plan={plan}
              programLabel={plan.program === "other" && plan.customLabel ? plan.customLabel : core(`programs.${plan.program}`)}
              statusLabel={core(`status.${plan.status}`)}
              providers={providers}
              defaultProviderId={defaultProviderId}
              canWrite={canWrite}
              today={today}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed bg-card p-5 text-center text-sm text-muted-foreground">{t("noPlans")}</p>
      )}
    </section>
  );
}
