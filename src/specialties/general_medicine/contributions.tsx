import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ListChecksIcon } from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { listProviders } from "@/features/patients/server";
import { VisitSection } from "@/features/visit-cockpit/components/visit-section";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { can, type ClinicContext } from "@/server/auth/context";
import { DueLabel } from "./components/monitoring-controls";
import { MonitoringPanel } from "./components/monitoring-panel";
import { generalMedicineManifest } from "./manifest";
import { listPatientMonitoring } from "./server/monitoring";

/** What the general medicine module adds to shared screens. Read only through src/specialties/server-registry.tsx. */
export const generalMedicineContributions = {
  manifest: generalMedicineManifest,
  /** The module has no shell tool (its manifest declares none): never called. */
  shellTools(): { desktop: ReactNode; mobile: ReactNode } {
    return { desktop: null, mobile: null };
  },
  async patientExtensions(ctx: ClinicContext, patientId: string, options: {
    canWrite: boolean;
    today: string;
  }): Promise<Array<{ key: string; tab: "clinical"; node: ReactNode }>> {
    const [plans, providers] = await Promise.all([listPatientMonitoring(ctx, patientId, options.today), listProviders(ctx)]);
    const canRecord = options.canWrite && can(ctx, generalMedicineManifest.permissions.record) && providers.length > 0;
    return [{
      key: "monitoring",
      tab: "clinical",
      node: <MonitoringPanel patientId={patientId} plans={plans} providers={providers} canWrite={canRecord} today={options.today}
        currentProviderId={ctx.membershipId} />,
    }];
  },
  async visitContributions(ctx: ClinicContext, patientId: string) {
    const [plans, t] = await Promise.all([
      listPatientMonitoring(ctx, patientId, todayInZone(ctx.organization.timezone)),
      getTranslations(`${generalMedicineManifest.translationNamespace}.monitoring`),
    ]);
    // Checks late or due within the month, on active plans: the visit is often the moment to order or do them.
    const due = plans.filter((plan) => plan.status === "active").flatMap((plan) => plan.checks.filter((check) => check.state !== "ok"));
    if (!due.length) return [];
    return [{
      key: "monitoring",
      node: <VisitSection
        id="visit-monitoring"
        icon={<ListChecksIcon className="size-4" aria-hidden />}
        title={t("visit.title")}
        description={t("visit.description")}
        action={<ButtonLink href={`/patients/${patientId}?tab=clinical#monitoring`} size="sm" variant="outline">{t("visit.open")}</ButtonLink>}
      >
        <ul className="divide-y rounded-lg border bg-background">
          {due.map((check) => (
            <li key={check.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
              <span className="min-w-0">
                <bdi className="text-sm font-medium">{check.code === "other" && check.customLabel ? check.customLabel : t(`codes.${check.code}`)}</bdi>
                <span className="block text-xs text-muted-foreground">
                  {check.lastDoneOn ? t("lastDone", { date: formatDateOnly(check.lastDoneOn) }) : t("neverDone")}
                </span>
              </span>
              <DueLabel state={check.state} dueOn={check.dueOn} />
            </li>
          ))}
        </ul>
      </VisitSection>,
    }];
  },
} as const;
