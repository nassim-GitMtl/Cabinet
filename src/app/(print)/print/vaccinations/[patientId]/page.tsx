import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ForbiddenState } from "@/components/app/page-header";
import { DocumentHeader } from "@/components/print/document-header";
import { PrintButton } from "@/components/print/print-button";
import { getPrintBranding } from "@/features/clinic-identity/server";
import { pendingDoses } from "@/features/vaccination/model";
import { getVaccinationCard } from "@/features/vaccination/server";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("vaccination"))("card.title") };
}

/** The patient's vaccination card, in the interface language: every dose recorded, grouped by vaccine. */
export default async function PrintVaccinationCardPage({ params }: { params: Promise<{ patientId: string }> }) {
  const { patientId } = await params;
  const ctx = await requireClinicContext();
  if (!can(ctx, "clinical.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const [data, branding, locale, t, tv] = await Promise.all([
    getVaccinationCard(ctx, patientId), getPrintBranding(ctx), getLocale(), getTranslations("vaccination"), getTranslations("vaccination.vaccines"),
  ]);
  if (!data) notFound();
  const { patient, doses } = data;
  const name = locale === "ar" && patient.lastNameAr && patient.firstNameAr
    ? `${patient.lastNameAr} ${patient.firstNameAr}`
    : `${patient.lastName.toUpperCase()} ${patient.firstName}`;
  const born = patient.birthDate
    ? patient.birthDatePrecision === "year" ? patient.birthDate.slice(0, 4) : formatDateOnly(patient.birthDate)
    : null;
  const vaccineLabel = (d: (typeof doses)[number]) => (d.vaccineCode === "other" ? d.vaccineName ?? tv("other") : tv(d.vaccineCode));
  const doseLabel = (d: (typeof doses)[number]) =>
    d.booster ? (d.doseNumber ? t("doseLabel.boosterNumber", { number: d.doseNumber }) : t("doseLabel.booster"))
      : d.doseNumber ? t("doseLabel.dose", { number: d.doseNumber }) : "";
  const groups = new Map<string, typeof doses>();
  for (const d of [...doses].sort((a, b) => a.givenOn.localeCompare(b.givenOn))) groups.set(d.key, [...(groups.get(d.key) ?? []), d]);
  const today = todayInZone(ctx.organization.timezone);
  // Next doses the doctor set and that are not yet given; late ones are left to the consultation, not the card.
  const next = pendingDoses(doses).filter((d) => d.nextDueOn! >= today);
  const ordered = [...groups.values()].sort((a, b) => vaccineLabel(a[0]!).localeCompare(vaccineLabel(b[0]!)));

  return (
    <article lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className={locale === "ar" ? "document-arabic" : undefined}>
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <DocumentHeader
        clinicName={ctx.organization.name}
        issuer={branding.issuer}
        logoVersion={branding.logoVersion}
        title={t("card.title")}
        subtitle={<p>{t("card.printedOn", { date: formatDateOnly(today) })}</p>}
      />
      <section className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-neutral-300 pb-2">
        <p><span className="text-neutral-600">{t("card.patient")}</span> <bdi className="font-semibold">{name}</bdi></p>
        <p className="tabular-nums">
          {born ? <span>{t("card.born", { date: born })}</span> : null}
          {born ? " · " : null}
          <bdi dir="ltr">{patient.patientNumber}</bdi>
        </p>
      </section>

      {ordered.length ? (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-neutral-400 text-start text-xs text-neutral-600">
              <th className="py-1.5 pe-3 text-start font-medium">{t("card.vaccine")}</th>
              <th className="py-1.5 pe-3 text-start font-medium">{t("card.date")}</th>
              <th className="py-1.5 pe-3 text-start font-medium">{t("card.dose")}</th>
              <th className="py-1.5 pe-3 text-start font-medium">{t("card.productLot")}</th>
              <th className="py-1.5 text-start font-medium">{t("card.where")}</th>
            </tr>
          </thead>
          {ordered.map((list) => (
            <tbody key={list[0]!.key} className="avoid-break border-b border-neutral-300">
              {list.map((d, i) => (
                <tr key={d.vaccinationId} className="align-top">
                  <td className="py-1.5 pe-3 font-semibold">{i === 0 ? <bdi>{vaccineLabel(d)}</bdi> : null}</td>
                  <td className="py-1.5 pe-3 tabular-nums">{formatDateOnly(d.givenOn)}</td>
                  <td className="py-1.5 pe-3">{doseLabel(d)}</td>
                  <td className="py-1.5 pe-3">
                    {d.product ? <bdi>{d.product}</bdi> : null}
                    {d.lot ? <span className="block text-xs text-neutral-600">{t("lotValue")} <bdi dir="ltr">{d.lot}</bdi></span> : null}
                  </td>
                  <td className="py-1.5">
                    {d.origin === "this_clinic" ? <bdi>{d.vaccinator ?? ""}</bdi> : <bdi>{d.place ?? t("givenElsewhere")}</bdi>}
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      ) : (
        <p className="text-neutral-600">{t("empty")}</p>
      )}
      {next.length ? (
        <section className="avoid-break mt-5 border-t-2 border-neutral-400 pt-2">
          <h2 className="mb-1 font-semibold">{t("card.nextTitle")}</h2>
          <ul className="space-y-0.5">
            {next.map((d) => (
              <li key={d.vaccinationId} className="flex justify-between gap-6">
                <bdi>{vaccineLabel(d)}</bdi>
                <span className="tabular-nums">{formatDateOnly(d.nextDueOn!)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="mt-6 text-xs text-neutral-600">{t("card.footer")}</p>
    </article>
  );
}
