import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { CalculatorIcon, ListChecksIcon } from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { listProviders } from "@/features/patients/server";
import { VisitSection } from "@/features/visit-cockpit/components/visit-section";
import { formatResultNumber } from "@/features/diagnostics/model";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { can, type ClinicContext } from "@/server/auth/context";
import type { VisitContext } from "@/specialties/types";
import { PracticeDashboardSection } from "./components/dashboard";
import { MonitoringPanel } from "./components/monitoring-panel";
import { PreventionPanel } from "./components/prevention-panel";
import { SoreThroatScoreButton, SoreThroatScoreList, SourceNote } from "./components/score-controls";
import { ScoresPanel } from "./components/scores-panel";
import { DueLabel, TargetMark } from "./components/shared";
import { ramadanPlanDue } from "./diabetes";
import { formatMeasured, formatTarget } from "./follow-up";
import { medicationReviewDue } from "./prevention";
import { generalMedicineManifest } from "./manifest";
import { getPracticeDashboard } from "./server/dashboard";
import { getDiabetesLogs } from "./server/diabetes";
import { getPatientFollowUp } from "./server/follow-up";
import { getPrevention } from "./server/prevention";
import { getSoreThroatScores } from "./server/scores";

/** What the general medicine module adds to shared screens. Read only through src/specialties/server-registry.tsx. */
export const generalMedicineContributions = {
  manifest: generalMedicineManifest,
  /** The module has no shell tool (its manifest declares none): never called. */
  shellTools(): { desktop: ReactNode; mobile: ReactNode } {
    return { desktop: null, mobile: null };
  },
  /** The practitioner's day, shown on the clinic dashboard. Needs clinical and patient reading besides the module key. */
  async dashboardSections(ctx: ClinicContext, today: string): Promise<Array<{ key: string; node: ReactNode }>> {
    if (!can(ctx, "clinical.read") || !can(ctx, "patient.read")) return [];
    const [data, locale] = await Promise.all([getPracticeDashboard(ctx, today), getLocale()]);
    const language = locale === "ar" || locale === "en" ? locale : "fr";
    return [{
      key: "practice",
      node: <PracticeDashboardSection data={data} today={today} language={language} canClose={can(ctx, "clinical.sign")} />,
    }];
  },
  async patientExtensions(ctx: ClinicContext, patientId: string, options: {
    canWrite: boolean;
    today: string;
  }): Promise<Array<{ key: string; tab: "clinical"; node: ReactNode }>> {
    const [followUp, scores, prevention, providers] = await Promise.all([
      getPatientFollowUp(ctx, patientId, options.today),
      getSoreThroatScores(ctx, patientId, options.today),
      getPrevention(ctx, patientId, options.today),
      listProviders(ctx),
    ]);
    const diabetes = await getDiabetesLogs(ctx, patientId, options.today, followUp.plans);
    const writable = options.canWrite && providers.length > 0;
    const canRecord = writable && can(ctx, generalMedicineManifest.permissions.record) && can(ctx, "clinical.write");
    const canDecide = writable && can(ctx, generalMedicineManifest.permissions.sign) && can(ctx, "clinical.sign");
    return [{
      key: "monitoring",
      tab: "clinical",
      node: <MonitoringPanel patientId={patientId} followUp={followUp} diabetes={diabetes} providers={providers} canWrite={canRecord} canDecide={canDecide}
        today={options.today} currentProviderId={ctx.membershipId} />,
    }, {
      key: "scores",
      tab: "clinical",
      node: <ScoresPanel patientId={patientId} data={scores} providers={providers} canRecord={canRecord} currentProviderId={ctx.membershipId} />,
    }, {
      key: "prevention",
      tab: "clinical",
      node: <PreventionPanel patientId={patientId} data={prevention} providers={providers} canRecord={canRecord} canDecide={canDecide}
        today={options.today} currentProviderId={ctx.membershipId} />,
    }];
  },
  async visitContributions(ctx: ClinicContext, visit: VisitContext) {
    const { patientId } = visit;
    const today = todayInZone(ctx.organization.timezone);
    const [{ plans }, scores, prevention, providers, t, f, s, p, locale] = await Promise.all([
      getPatientFollowUp(ctx, patientId, today),
      getSoreThroatScores(ctx, patientId, today),
      getPrevention(ctx, patientId, today),
      listProviders(ctx),
      getTranslations(`${generalMedicineManifest.translationNamespace}.monitoring`),
      getTranslations(`${generalMedicineManifest.translationNamespace}.followUp`),
      getTranslations(`${generalMedicineManifest.translationNamespace}.scores`),
      getTranslations(`${generalMedicineManifest.translationNamespace}.prevention.medication`),
      getLocale(),
    ]);
    const diabetes = await getDiabetesLogs(ctx, patientId, today, plans);
    // A diabetes plan without a fasting plan for the coming Ramadan, from two months before it.
    const { period } = diabetes;
    const ramadanRows = (carePlanId: string) => {
      const logs = diabetes.byPlan[carePlanId];
      if (!logs || !ramadanPlanDue(period, today, !!logs.ramadan.current)) return [];
      return [{
        key: `ramadan-${carePlanId}`,
        label: f("ramadan.year", { year: period.year }),
        detail: <>{period.ongoing ? f("ramadan.visitOngoing") : f("ramadan.visitStarts", { date: formatDateOnly(period.startsOn) })}</>,
        end: <span className="text-sm">{f("ramadan.visitDue")}</span>,
      }];
    };
    // Five or more current treatments never reviewed, or whose next review is late or within the month.
    const { medicines, reviews } = prevention;
    const review = medicationReviewDue(medicines.count, reviews.last?.nextReviewOn ?? null, !!reviews.last, today);
    const reviewRows = review.due ? [{
      key: "medication-review",
      label: p("title"),
      detail: <>{p("current", { count: medicines.count })}{" · "}
        {reviews.last ? p("last", { date: formatDateOnly(reviews.last.reviewedOn) }) : p("never")}</>,
      end: review.state === "never" || !reviews.last?.nextReviewOn
        ? <span className="text-sm">{p("visitDue")}</span>
        : <DueLabel state={review.state} dueOn={reviews.last.nextReviewOn} />,
    }] : [];
    // On active plans: checks and INR late or due within the month, and targets the last value does not reach. The
    // visit is often the moment to order, do or discuss them.
    const active = plans.filter((plan) => plan.status === "active");
    const rows = active.flatMap((plan) => [
      ...plan.targets.filter((target) => target.state === "above" || target.state === "below").map((target) => ({
        key: `target-${target.id}`,
        label: f(`targets.measures.${target.measure}`),
        detail: <>{f("targets.targetLabel")} <bdi dir="ltr" className="tabular-nums">{formatTarget(target.measure, target.bounds, locale)}</bdi></>,
        end: (
          <span className="flex items-center gap-2 text-sm">
            <bdi dir="ltr" className="tabular-nums">{formatMeasured(target.last!, locale)}</bdi>
            <TargetMark state={target.state} />
          </span>
        ),
      })),
      ...(plan.inr?.last?.nextInrOn && plan.inr.nextState && plan.inr.nextState !== "ok" ? [{
        key: `inr-${plan.carePlanId}`,
        label: f("inr.title"),
        detail: <>{f("inr.last")} <bdi dir="ltr" className="tabular-nums">{formatResultNumber(plan.inr.last.inr, locale)}</bdi>
          {" · "}{formatDateOnly(plan.inr.last.measuredOn)}</>,
        end: <DueLabel state={plan.inr.nextState} dueOn={plan.inr.last.nextInrOn} />,
      }] : []),
      ...(plan.exacerbations?.recent.count && plan.exacerbations.last ? [{
        key: `exacerbations-${plan.carePlanId}`,
        label: f("exacerbations.title"),
        detail: <>{f("exacerbations.last", { date: formatDateOnly(plan.exacerbations.last.startedOn) })}</>,
        end: <span className="text-sm">{f("exacerbations.recent", { count: plan.exacerbations.recent.count })}</span>,
      }] : []),
      ...ramadanRows(plan.carePlanId),
      ...plan.checks.filter((check) => check.state !== "ok").map((check) => ({
        key: `check-${check.id}`,
        label: check.code === "other" && check.customLabel ? check.customLabel : t(`codes.${check.code}`),
        detail: <>{check.lastDoneOn ? t("lastDone", { date: formatDateOnly(check.lastDoneOn) }) : t("neverDone")}</>,
        end: <DueLabel state={check.state} dueOn={check.dueOn} />,
      })),
    ]);
    // Scores taken during this visit, or today when there is no appointment; the form joins the score to the visit.
    const canRecord = providers.length > 0 && can(ctx, generalMedicineManifest.permissions.record) && can(ctx, "clinical.write")
      && !visit.encounterClosed;
    const visitScores = scores.scores.filter((score) =>
      visit.encounterId ? score.encounterId === visit.encounterId : !score.encounterId && score.scoredOn === today);
    const defaultProviderId = providers.some((p) => p.id === ctx.membershipId) ? ctx.membershipId : undefined;
    const scoreSection = canRecord || visitScores.length ? [{
      key: "scores",
      node: <VisitSection
        id="visit-scores"
        icon={<CalculatorIcon className="size-4" aria-hidden />}
        title={s("title")}
        description={s("visitDescription")}
        action={canRecord ? <SoreThroatScoreButton patientId={patientId} appointmentId={visit.appointmentId} age={scores.age} providers={providers}
          defaultProviderId={defaultProviderId} /> : null}
      >
        {visitScores.length ? (
          <div className="space-y-2">
            <SoreThroatScoreList scores={visitScores} count={visitScores.length} canRecord={canRecord} />
            <SourceNote />
          </div>
        ) : <p className="text-sm text-muted-foreground">{s("visitNone")}</p>}
      </VisitSection>,
    }] : [];
    rows.push(...reviewRows);
    if (!rows.length) return scoreSection;
    return [...scoreSection, {
      key: "monitoring",
      node: <VisitSection
        id="visit-monitoring"
        icon={<ListChecksIcon className="size-4" aria-hidden />}
        title={t("visit.title")}
        description={t("visit.description")}
        action={<ButtonLink href={`/patients/${patientId}?tab=clinical#monitoring`} size="sm" variant="outline">{t("visit.open")}</ButtonLink>}
      >
        <ul className="divide-y rounded-lg border bg-background">
          {rows.map((row) => (
            <li key={row.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
              <span className="min-w-0">
                <bdi className="text-sm font-medium">{row.label}</bdi>
                <span className="block text-xs text-muted-foreground">{row.detail}</span>
              </span>
              {row.end}
            </li>
          ))}
        </ul>
      </VisitSection>,
    }];
  },
} as const;
