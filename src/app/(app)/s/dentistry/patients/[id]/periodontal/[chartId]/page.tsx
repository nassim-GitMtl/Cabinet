import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeftIcon, GitCompareArrowsIcon, PrinterIcon } from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { ButtonLink } from "@/components/button-link";
import { Badge } from "@/components/ui/badge";
import { patientDisplayName } from "@/features/patients/display";
import { formatDateOnly, formatDateTime, todayInZone } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { can, requireClinicContext } from "@/server/auth/context";
import { hasSpecialty } from "@/specialties/access";
import { PerioFigures, PerioGrid } from "@/specialties/dental/components/perio-chart";
import { PerioDraftDetails, PerioDraftWorkspace, PerioErrorForm, PerioSignPanel } from "@/specialties/dental/components/perio-controls";
import { getPerioChart, perioProviders } from "@/specialties/dental/server/perio";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("specialtyModules.dentistry.perio"))("title") };
}

/** One periodontal chart: filled tooth by tooth while draft, read-only once signed. */
export default async function PerioChartPage({ params }: { params: Promise<{ id: string; chartId: string }> }) {
  const { id, chartId } = await params;
  const ctx = await requireClinicContext();
  const t = await getTranslations("specialtyModules.dentistry.perio");
  if (!hasSpecialty(ctx, "dentistry") || !can(ctx, "dentistry.read") || !can(ctx, "clinical.read") || !can(ctx, "patient.read")) {
    return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  }
  const data = await getPerioChart(ctx, chartId);
  if (!data || data.chart.patientId !== id) notFound();
  const locale = await getLocale();
  const { chart } = data;
  const patientOpen = data.patientStatus !== "archived" && data.patientStatus !== "deceased";
  const canRecord = patientOpen && can(ctx, "dentistry.record") && can(ctx, "clinical.write");
  const canSign = can(ctx, "dentistry.sign") && can(ctx, "clinical.sign");
  const draft = chart.status === "draft";
  const providers = draft && canRecord ? await perioProviders(ctx) : [];
  const today = todayInZone(ctx.organization.timezone);
  const base = `/s/dentistry/patients/${id}/periodontal`;
  const patientName = patientDisplayName({ firstName: data.patientFirstName, lastName: data.patientLastName });

  return (
    <>
      <PageHeader
        title={t("chartTitle", { date: formatDateOnly(chart.examinedOn) })}
        description={<><bdi>{patientName}</bdi> · <bdi>{withTitle(data.providerTitle, data.providerName)}</bdi></>}
        back={
          <Link href={`/patients/${id}?tab=clinical`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("back")}
          </Link>
        }
        actions={
          <>
            <Badge variant={chart.status === "signed" ? "default" : chart.status === "entered_in_error" ? "destructive" : "outline"}>{t(`status.${chart.status}`)}</Badge>
            {chart.status === "signed" ? <ButtonLink href={`/print/s/dentistry/periodontal/${chart.id}`} size="sm" variant="outline"><PrinterIcon aria-hidden />{t("print")}</ButtonLink> : null}
          </>
        }
      />

      <div className="space-y-5">
        {chart.status === "signed" || chart.status === "entered_in_error" ? (
          <p className="text-sm text-muted-foreground">
            {t.rich("signedBy", {
              name: data.signerName ?? "", date: chart.signedAt ? formatDateTime(chart.signedAt, ctx.organization.timezone, locale) : "",
              n: (chunks) => <bdi>{chunks}</bdi>, d: (chunks) => <bdi>{chunks}</bdi>,
            })}
          </p>
        ) : null}
        {chart.status === "entered_in_error" ? (
          <div role="status" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <p className="font-medium text-destructive">{t("inErrorTitle")}</p>
            <p className="mt-1" dir="auto">{chart.errorReason}</p>
          </div>
        ) : null}
        {chart.note ? <p className="rounded-xl border bg-card p-3 text-sm whitespace-pre-line" dir="auto">{chart.note}</p> : null}

        {draft && canRecord ? (
          <>
            <p className="text-sm text-muted-foreground">{t("draftHint")}</p>
            <PerioDraftWorkspace chartId={chart.id} teeth={data.teeth} />
            <PerioDraftDetails chartId={chart.id} examinedOn={chart.examinedOn} providerId={chart.providerId} note={chart.note} providers={providers} today={today} />
            <PerioSignPanel chartId={chart.id} canSign={canSign} />
          </>
        ) : (
          <>
            <PerioFigures summary={data.summary} />
            <PerioGrid teeth={data.teeth} />
          </>
        )}

        {chart.status === "signed" && data.comparable.length ? (
          <section aria-labelledby="perio-compare" className="rounded-xl border bg-card p-4">
            <h2 id="perio-compare" className="flex items-center gap-2 text-sm font-medium"><GitCompareArrowsIcon className="size-4 text-muted-foreground" aria-hidden />{t("compareWith")}</h2>
            <ul className="mt-2 flex flex-wrap gap-2">
              {data.comparable.map((other) => (
                <li key={other.id}>
                  <ButtonLink href={`${base}/compare?from=${other.examinedOn <= chart.examinedOn ? other.id : chart.id}&to=${other.examinedOn <= chart.examinedOn ? chart.id : other.id}`} size="sm" variant="outline">
                    {formatDateOnly(other.examinedOn)}
                  </ButtonLink>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {chart.status === "signed" && canSign ? <PerioErrorForm chartId={chart.id} /> : null}
      </div>
    </>
  );
}
