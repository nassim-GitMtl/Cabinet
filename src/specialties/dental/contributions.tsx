import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/button-link";
import { VisitSection } from "@/features/visit-cockpit/components/visit-section";
import { can, type ClinicContext } from "@/server/auth/context";
import { OdontogramPanel } from "./components/odontogram-panel";
import { ToothIcon, ToothNumberGuide } from "./components/tooth-number-guide";
import { dentalManifest } from "./manifest";
import { getCurrentOdontogramFindings, getOdontogram } from "./server/odontogram";
import { listPerioCharts } from "./server/perio";
import { PerioPanel } from "./components/perio-panel";
import { EndoPanel } from "./components/endo-panel";
import { teethOf } from "./dentition";
import { listEndoTreatments } from "./server/endo";
import type { VisitContext } from "../types";

/** What the dentistry module adds to shared screens. Read only through src/specialties/server-registry.tsx. */
export const dentalContributions = {
  manifest: dentalManifest,
  shellTools(): { desktop: ReactNode; mobile: ReactNode } {
    return {
      desktop: <ToothNumberGuide />,
      mobile: <ToothNumberGuide compact />,
    };
  },
  /** No dashboard section yet (the manifest declares none): never called. */
  async dashboardSections(): Promise<Array<{ key: string; node: ReactNode }>> {
    return [];
  },
  async patientExtensions(ctx: ClinicContext, patientId: string, options: {
    canWrite: boolean;
    today: string;
  }): Promise<Array<{ key: string; tab: "clinical"; node: ReactNode }>> {
    const [odontogram, perioCharts, endoTreatments] = await Promise.all([
      getOdontogram(ctx, patientId), listPerioCharts(ctx, patientId), listEndoTreatments(ctx, patientId),
    ]);
    const canRecord = options.canWrite && can(ctx, dentalManifest.permissions.record);
    return [{
      key: "odontogram",
      tab: "clinical",
      node: <OdontogramPanel
        patientId={patientId}
        findings={odontogram.findings}
        providers={odontogram.providers}
        planItems={odontogram.planItems}
        procedures={odontogram.procedures}
        canWrite={canRecord}
        today={options.today}
        dentition={odontogram.dentition}
      />,
    }, {
      key: "periodontal",
      tab: "clinical",
      node: <PerioPanel
        patientId={patientId}
        charts={perioCharts}
        providers={odontogram.providers}
        canWrite={canRecord}
        today={options.today}
        currentProviderId={ctx.membershipId}
      />,
    }, {
      key: "endodontic",
      tab: "clinical",
      node: <EndoPanel
        patientId={patientId}
        treatments={endoTreatments}
        teeth={[...teethOf(odontogram.dentition.value)].sort((a, b) => Number(a) - Number(b))}
        providers={odontogram.providers}
        canWrite={canRecord}
        today={options.today}
        currentProviderId={ctx.membershipId}
      />,
    }];
  },
  /** Dental sections read the patient's chart, not the visit itself. */
  async visitContributions(ctx: ClinicContext, { patientId }: VisitContext) {
    const [findings, endoTreatments, t] = await Promise.all([
      getCurrentOdontogramFindings(ctx, patientId),
      listEndoTreatments(ctx, patientId),
      getTranslations(dentalManifest.translationNamespace),
    ]);
    const openEndo = endoTreatments.filter((treatment) => treatment.status === "open");
    const sections = [{
      key: "odontogram",
      node: <VisitSection
        id="visit-chart"
        icon={<ToothIcon className="size-4" />}
        title={t("visit.title")}
        description={t("visit.description")}
        action={<ButtonLink href={`/patients/${patientId}?tab=clinical`} size="sm" variant="outline">{t("visit.open")}</ButtonLink>}
      >
        {findings.length ? (
          <ul className="flex flex-wrap gap-2">
            {findings.map((finding) => (
              <li key={finding.id} className="rounded-lg border bg-background px-2.5 py-2 text-sm">
                <span className="font-semibold tabular" dir="ltr">{finding.toothNumber}</span>
                <span className="ms-2 text-muted-foreground">{t(`odontogram.kinds.${finding.kind}`)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">{t("visit.empty")}</p>}
      </VisitSection>,
    }];
    // Teeth whose root canal treatment is under way: the next session is often today's.
    if (openEndo.length) {
      sections.push({
        key: "endodontic",
        node: <VisitSection
          id="visit-endodontic"
          icon={<ToothIcon className="size-4" />}
          title={t("endo.visitTitle")}
          description={t("endo.visitDescription")}
        >
          <ul className="flex flex-wrap gap-2">
            {openEndo.map((treatment) => (
              <li key={treatment.id}>
                <ButtonLink href={`/s/dentistry/patients/${patientId}/endodontic/${treatment.id}`} size="sm" variant="outline">
                  <span className="font-semibold tabular-nums" dir="ltr">{treatment.toothNumber}</span>
                  <span className="text-muted-foreground">{t("endo.sessionCount", { count: treatment.sessionCount })}</span>
                </ButtonLink>
              </li>
            ))}
          </ul>
        </VisitSection>,
      });
    }
    return sections;
  },
} as const;
