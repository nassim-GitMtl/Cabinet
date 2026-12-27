import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ForbiddenState } from "@/components/app/page-header";
import { DocumentHeader } from "@/components/print/document-header";
import { PrintButton } from "@/components/print/print-button";
import { getPrintBranding } from "@/features/clinic-identity/server";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { can, requireClinicContext } from "@/server/auth/context";
import { hasSpecialty } from "@/specialties/access";
import { PerioFigures, PerioGrid } from "@/specialties/dental/components/perio-chart";
import { getPerioChart } from "@/specialties/dental/server/perio";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("specialtyModules.dentistry.perio"))("title") };
}

/** A signed periodontal chart on paper, for the file or for the patient. */
export default async function PrintPerioChartPage({ params }: { params: Promise<{ chartId: string }> }) {
  const { chartId } = await params;
  const ctx = await requireClinicContext();
  if (!hasSpecialty(ctx, "dentistry") || !can(ctx, "dentistry.read") || !can(ctx, "clinical.read")) {
    return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  }
  const [data, branding, locale, t] = await Promise.all([
    getPerioChart(ctx, chartId), getPrintBranding(ctx), getLocale(), getTranslations("specialtyModules.dentistry.perio"),
  ]);
  if (!data || data.chart.status !== "signed") notFound();
  const name = locale === "ar" && data.patientLastNameAr && data.patientFirstNameAr
    ? `${data.patientLastNameAr} ${data.patientFirstNameAr}`
    : `${data.patientLastName.toUpperCase()} ${data.patientFirstName}`;
  return (
    <article lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className={locale === "ar" ? "document-arabic" : undefined}>
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <DocumentHeader
        clinicName={ctx.organization.name}
        issuer={branding.issuer}
        logoVersion={branding.logoVersion}
        title={t("title")}
        subtitle={<p>{t("printedOn", { date: formatDateOnly(todayInZone(ctx.organization.timezone)) })}</p>}
      />
      <section className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-neutral-300 pb-2">
        <p><span className="text-neutral-600">{t("patient")}</span> <bdi className="font-semibold">{name}</bdi> · <bdi dir="ltr">{data.patientNumber}</bdi></p>
        <p>{t("chartTitle", { date: formatDateOnly(data.chart.examinedOn) })} · <bdi>{withTitle(data.providerTitle, data.providerName)}</bdi></p>
      </section>
      <div className="avoid-break space-y-4">
        <PerioFigures summary={data.summary} />
        <PerioGrid teeth={data.teeth} />
      </div>
      {data.chart.note ? <p className="mt-4 text-sm whitespace-pre-line" dir="auto">{data.chart.note}</p> : null}
      <p className="mt-6 text-xs text-neutral-600">{t("printFooter", { name: data.signerName ?? "" })}</p>
    </article>
  );
}
