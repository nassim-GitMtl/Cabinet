import { getTranslations } from "next-intl/server";
import type { ChronicProgram } from "@/features/clinical-core/model";
import type { PatientDiabetesLogs } from "../server/diabetes";
import type { PatientFollowUp } from "../server/follow-up";
import { HomeBpCard } from "./follow-up-controls";
import { MonitoringPlanCard } from "./monitoring-controls";

/**
 * Targets, INR logs and scheduled checks of the patient's open chronic follow-up plans, and the home blood-pressure
 * series, in the clinical tab under the plans themselves.
 */
export async function MonitoringPanel({ patientId, followUp, diabetes, providers, canWrite, canDecide, today, currentProviderId }: {
  patientId: string; followUp: PatientFollowUp; diabetes: PatientDiabetesLogs; providers: { id: string; displayName: string; title: string | null }[];
  canWrite: boolean; canDecide: boolean; today: string; currentProviderId: string;
}) {
  const [t, core] = await Promise.all([
    getTranslations("specialtyModules.general_medicine.monitoring"),
    getTranslations("clinicalCore.chronic"),
  ]);
  const defaultProviderId = providers.some((p) => p.id === currentProviderId) ? currentProviderId : undefined;
  const label = (plan: { program: ChronicProgram; customLabel: string | null }) =>
    plan.program === "other" && plan.customLabel ? plan.customLabel : core(`programs.${plan.program}`);
  const { plans, homeBp } = followUp;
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
              diabetes={diabetes.byPlan[plan.carePlanId]}
              programLabel={label(plan)}
              statusLabel={core(`status.${plan.status}`)}
              providers={providers}
              defaultProviderId={defaultProviderId}
              canWrite={canWrite}
              canDecide={canDecide}
              today={today}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed bg-card p-5 text-center text-sm text-muted-foreground">{t("noPlans")}</p>
      )}
      {homeBp ? (
        <HomeBpCard patientId={patientId} homeBp={homeBp} targetPlanLabel={homeBp.target ? label({ program: homeBp.target.program, customLabel: homeBp.target.planLabel }) : null} providers={providers}
          defaultProviderId={defaultProviderId} canRecord={canWrite} today={today} />
      ) : null}
    </section>
  );
}
