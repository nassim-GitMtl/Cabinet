import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeftIcon } from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { patientDisplayName } from "@/features/patients/display";
import { formatDateOnly } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";
import { hasSpecialty } from "@/specialties/access";
import { PerioFigures, PerioGrid } from "@/specialties/dental/components/perio-chart";
import { CHANGE_MM, compareCharts, summarize } from "@/specialties/dental/perio";
import { getPerioPair } from "@/specialties/dental/server/perio";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("specialtyModules.dentistry.perio"))("compareTitle") };
}

/** Two signed charts of the same patient: the later one with the probing change at every site. */
export default async function PerioComparePage(props: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([props.params, props.searchParams]);
  const ctx = await requireClinicContext();
  const t = await getTranslations("specialtyModules.dentistry.perio");
  if (!hasSpecialty(ctx, "dentistry") || !can(ctx, "dentistry.read") || !can(ctx, "clinical.read") || !can(ctx, "patient.read")) {
    return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  }
  const pair = await getPerioPair(ctx, String(sp.from ?? ""), String(sp.to ?? ""));
  if (!pair || pair.patientId !== id) notFound();
  const comparison = compareCharts(pair.earlier.teeth, pair.later.teeth);
  return (
    <>
      <PageHeader
        title={t("compareTitle")}
        description={<><bdi>{patientDisplayName(pair.patient)}</bdi> · {t("compareRange", { from: formatDateOnly(pair.earlier.examinedOn), to: formatDateOnly(pair.later.examinedOn) })}</>}
        back={
          <Link href={`/s/dentistry/patients/${id}/periodontal/${pair.later.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("backToChart")}
          </Link>
        }
      />
      <div className="space-y-5">
        <PerioFigures summary={summarize(pair.later.teeth)} compareTo={summarize(pair.earlier.teeth)} />
        <p className="text-sm">
          {t("compareCounts", { sites: comparison.sitesCompared, improved: comparison.improvedSites, worsened: comparison.worsenedSites, mm: CHANGE_MM })}
        </p>
        <PerioGrid teeth={pair.later.teeth} changes={comparison.changes} />
      </div>
    </>
  );
}
