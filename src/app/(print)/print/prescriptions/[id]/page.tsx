import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ForbiddenState } from "@/components/app/page-header";
import { DocumentHeader } from "@/components/print/document-header";
import { PrintButton } from "@/components/print/print-button";
import { getPrintBranding } from "@/features/clinic-identity/server";
import { isolatedNumber } from "@/features/medical-documents/model";
import { getPrescriptionForPrint, prescriptionText } from "@/features/prescriptions/server";
import { publicOrigin } from "@/features/public-page/origin";
import { qrSvg } from "@/features/public-page/qr";
import { formatDateOnly } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("prescriptions"))("sectionTitle") };
}

/** A5 by default, the usual prescription pad; `?format=a4` for clinics that print on A4. */
export default async function PrintPrescriptionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ format?: string }> }) {
  const [{ id }, { format }] = await Promise.all([params, searchParams]);
  const a4 = format === "a4";
  const ctx = await requireClinicContext();
  if (!can(ctx, "clinical.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const [data, branding, origin] = await Promise.all([getPrescriptionForPrint(ctx, id).catch(() => null), getPrintBranding(ctx), publicOrigin()]);
  if (!data) notFound();
  const { prescription: rx, items, cancelled, renewsNumber } = data;
  const language = rx.language;
  const label = (key: string, values?: Record<string, string | number>) => prescriptionText(language, key, values);
  const number = (value: number) => new Intl.NumberFormat(language === "ar" ? "ar-DZ" : language, { maximumFractionDigits: 1 }).format(value);
  // A QR pointing to an address only reachable inside the clinic would mislead whoever scans it.
  const qr = origin.localOnly ? null : await qrSvg(`${origin.origin}/verify/${rx.verificationToken}`);

  return (
    <article
      lang={language}
      dir={language === "ar" ? "rtl" : "ltr"}
      className={[language === "ar" ? "document-arabic" : "", a4 ? "" : "mx-auto max-w-[148mm] text-[12px]"].join(" ").trim() || undefined}
    >
      {a4 ? null : <style>{"@page { size: A5; margin: 10mm 10mm 12mm; }"}</style>}
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      {/* The clinic identity frozen at issue, so a reprint never shows newer details; the logo is current decoration. */}
      <DocumentHeader
        clinicName={ctx.organization.name}
        issuer={rx.issuer}
        logoVersion={branding.logoVersion}
        title={label("number", { number: isolatedNumber(rx.number) })}
        subtitle={<p>{label("date", { date: formatDateOnly(rx.issuedOn) })}</p>}
      />

      {cancelled ? (
        <section className="avoid-break mb-4 border-2 border-red-700 p-2 text-center">
          <p className="font-bold text-red-700">{label("cancelled")}</p>
        </section>
      ) : null}

      <section className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-neutral-300 pb-2">
        <p>
          <span className="text-neutral-600">{label("patient")}</span>{" "}
          <bdi className="font-semibold">{rx.patient.name}</bdi>
        </p>
        <p className="tabular-nums">
          {[rx.patient.age !== null ? label("age", { age: rx.patient.age }) : null, rx.patient.weightKg !== null ? label("weight", { weight: number(rx.patient.weightKg) }) : null].filter(Boolean).join(" · ")}
        </p>
      </section>

      <h1 className="mb-4 text-center text-base font-bold">{label(`titles.${rx.kind}`)}</h1>
      {renewsNumber ? <p className="mb-3 text-center text-neutral-600">{label("renews", { number: isolatedNumber(renewsNumber) })}</p> : null}
      {rx.urgency === "urgent" ? <p className="mb-3 text-center font-bold">{label("urgent")}</p> : null}
      {rx.performerName || rx.clinicalInfo ? (
        <div className="avoid-break mb-4 space-y-1 border-y border-neutral-300 py-2">
          {rx.performerName ? <p><span className="text-neutral-600">{label("performer")}</span> <bdi className="font-semibold">{rx.performerName}</bdi></p> : null}
          {rx.clinicalInfo ? <p className="whitespace-pre-line"><span className="text-neutral-600">{label("clinicalInfo")}</span> <bdi dir="auto">{rx.clinicalInfo}</bdi></p> : null}
        </div>
      ) : null}

      <ol className={a4 ? "min-h-[90mm] space-y-4" : "min-h-[60mm] space-y-3"}>
        {items.map((item) => {
          const [, ...details] = item.text.split("\n");
          return (
            <li key={item.position} className="avoid-break flex gap-3">
              <span className="w-5 shrink-0 tabular-nums text-neutral-500">{item.position}.</span>
              <div className="min-w-0">
                <p className="font-semibold"><bdi dir="auto">{item.label}</bdi></p>
                {details.length ? <p className="whitespace-pre-line leading-relaxed">{details.join("\n")}</p> : null}
              </div>
            </li>
          );
        })}
      </ol>

      {rx.notes ? <p className="avoid-break mt-5 whitespace-pre-line border-t border-neutral-300 pt-2" dir="auto">{rx.notes}</p> : null}

      <section className="avoid-break mt-8 flex items-start justify-between gap-6">
        <div className="flex items-start gap-3">
          {qr ? (
            <>
              <div className="size-[22mm] shrink-0 [&>svg]:size-full" aria-hidden dangerouslySetInnerHTML={{ __html: qr }} />
              <div className="max-w-[45mm] text-[9px] leading-4 text-neutral-600">
                <p>{label("verify")}</p>
                <p className="mt-1 font-mono" dir="ltr">{rx.number}</p>
              </div>
            </>
          ) : null}
        </div>
        <div className="min-w-[52mm] text-center">
          <p className="font-semibold"><bdi>{rx.doctorLabel}</bdi></p>
          {rx.doctor.specialty ? <p className="text-[11px] text-neutral-600">{rx.doctor.specialty}</p> : null}
          <p className="mt-1 text-[10px] text-neutral-600">{label("signature")}</p>
          <div className={a4 ? "mt-2 h-[28mm] border border-dashed border-neutral-400" : "mt-2 h-[22mm] border border-dashed border-neutral-400"} />
        </div>
      </section>
    </article>
  );
}
