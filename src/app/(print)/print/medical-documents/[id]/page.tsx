import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ForbiddenState } from "@/components/app/page-header";
import { DocumentHeader } from "@/components/print/document-header";
import { PrintButton } from "@/components/print/print-button";
import { getPrintBranding } from "@/features/clinic-identity/server";
import { isolatedNumber } from "@/features/medical-documents/model";
import { documentText, getDocumentForPrint } from "@/features/medical-documents/server";
import { publicOrigin } from "@/features/public-page/origin";
import { qrSvg } from "@/features/public-page/qr";
import { formatDateOnly } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("medicalDocuments"))("sectionTitle") };
}

export default async function PrintMedicalDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireClinicContext();
  if (!can(ctx, "clinical.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const [data, branding, origin] = await Promise.all([getDocumentForPrint(ctx, id).catch(() => null), getPrintBranding(ctx), publicOrigin()]);
  if (!data) notFound();
  const { document: doc, status, replacedByNumber } = data;
  const language = doc.language;
  const label = (key: string, values?: Record<string, string>) => documentText(language, key, values);
  const verifyUrl = `${origin.origin}/verify/${doc.verificationToken}`;
  // A QR pointing to an address only reachable inside the clinic would mislead whoever scans it.
  const qr = origin.localOnly ? null : await qrSvg(verifyUrl);

  return (
    <article lang={language} dir={language === "ar" ? "rtl" : "ltr"} className={language === "ar" ? "document-arabic" : undefined}>
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      {/* The clinic identity frozen at issue, so a reprint never shows newer details; the logo is current decoration. */}
      <DocumentHeader
        clinicName={ctx.organization.name}
        issuer={doc.issuer}
        logoVersion={branding.logoVersion}
        title={label("number", { number: isolatedNumber(doc.number) })}
        subtitle={<p>{label("issuedOn", { date: formatDateOnly(doc.issuedOn) })}</p>}
      />

      {status !== "valid" ? (
        <section className="avoid-break mb-5 border-2 border-red-700 p-3 text-center">
          <p className="font-bold text-red-700">{status === "replaced" ? label("replaced", { number: isolatedNumber(replacedByNumber ?? "") }) : label("cancelled")}</p>
        </section>
      ) : null}

      <h1 className="mb-6 mt-8 text-center text-lg font-bold" dir="auto">{doc.title}</h1>
      <div className="min-h-[70mm] whitespace-pre-wrap text-[14px] leading-7" dir="auto">{doc.body}</div>

      <section className="avoid-break mt-10 flex items-start justify-between gap-8">
        <div className="flex items-start gap-3">
          {qr ? (
            <>
              <div className="size-[26mm] shrink-0 [&>svg]:size-full" aria-hidden dangerouslySetInnerHTML={{ __html: qr }} />
              <div className="max-w-[60mm] text-[10px] leading-4 text-neutral-600">
                <p>{label("verify")}</p>
                <p className="mt-1 font-mono" dir="ltr">{doc.number}</p>
              </div>
            </>
          ) : null}
        </div>
        <div className="min-w-[62mm] text-center">
          <p>{label("doneOn", { date: formatDateOnly(doc.issuedOn) })}</p>
          <p className="mt-1 font-semibold"><bdi>{doc.doctorLabel}</bdi></p>
          <p className="mt-1 text-[11px] text-neutral-600">{label("signature")}</p>
          <div className="mt-2 h-[30mm] border border-dashed border-neutral-400" />
        </div>
      </section>
    </article>
  );
}
