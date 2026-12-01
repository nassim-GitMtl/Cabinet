import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/button-link";
import { DocumentHeader } from "@/components/print/document-header";
import { DocumentText } from "@/components/print/document-text";
import { PrintButton } from "@/components/print/print-button";
import { getPortalPaymentAgreement } from "@/features/consent/portal-data";
import { documentDirection, documentLocale, type DocumentLanguage } from "@/features/printing/document-language";
import { documentTranslation } from "@/features/printing/document-translations";
import { formatDateOnly, formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { requirePatientSession } from "@/server/portal/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("paymentPlans.agreement"))("documentTitle") };
}

export default async function PortalPaymentAgreementPage({ params }: {
  params: Promise<{ organizationId: string; scheduleId: string }>;
}) {
  const { organizationId, scheduleId } = await params;
  const ctx = await requirePatientSession();
  const agreement = await getPortalPaymentAgreement(ctx, organizationId, scheduleId);
  if (!agreement) notFound();
  const language = agreement.language as DocumentLanguage;
  const documentIntl = documentLocale(language);
  const portalT = await getTranslations("portal.financing");
  const text = (key: string, values?: Record<string, string | number>) => (
    <DocumentText language={language}
      fr={documentTranslation("fr", `paymentPlans.agreement.${key}`, values)}
      ar={documentTranslation("ar", `paymentPlans.agreement.${key}`, values)} />
  );
  const terms = <DocumentText language={language} fr={agreement.termsSnapshot.fr}
    ar={agreement.termsSnapshot.ar || agreement.termsSnapshot.fr} />;

  return <div className="space-y-4">
    <nav className="no-print flex flex-wrap items-center justify-between gap-3 border-b pb-4">
      <ButtonLink href="/portal" variant="outline">{portalT("back")}</ButtonLink>
      <PrintButton />
    </nav>
    <article lang={documentIntl} dir={documentDirection(language)}
      className={language === "ar" ? "document-arabic" : undefined}>
      <DocumentHeader clinicName={agreement.snapshot.clinicName} issuer={null} title={text("documentTitle")}
        subtitle={<><p><bdi>{agreement.snapshot.planTitle}</bdi></p><p>{text("estimateVersion", { version: agreement.snapshot.versionNumber })}</p></>} />
      <dl className="avoid-break mb-5 grid grid-cols-2 gap-x-5 gap-y-2 border-y py-3 text-sm">
        <div><dt className="text-neutral-600">{text("patient")}</dt><dd className="font-semibold"><bdi>{agreement.snapshot.patientName}</bdi></dd></div>
        <div><dt className="text-neutral-600">{text("signedOn")}</dt><dd>{formatDateTime(agreement.signedAt, agreement.timezone, documentIntl)}</dd></div>
        <div><dt className="text-neutral-600">{text("total")}</dt><dd className="font-semibold tabular-nums" dir="auto">{formatMoney(agreement.snapshot.totalMinor, agreement.snapshot.currency, documentIntl, agreement.currencyDisplay)}</dd></div>
        <div><dt className="text-neutral-600">{text("installmentCount", { count: agreement.snapshot.installments.length })}</dt><dd>{text("fixedSchedule")}</dd></div>
      </dl>
      <section className="avoid-break mb-5 border-s-2 border-primary ps-3 text-sm leading-relaxed">{terms}</section>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead><tr className="border-b"><th className="pb-2 text-start">{text("installment")}</th><th className="pb-2 text-end">{text("dueDate")}</th><th className="pb-2 text-end">{text("amount")}</th></tr></thead>
          <tbody className="divide-y">{agreement.snapshot.installments.map((item) => <tr key={item.number}>
            <td className="py-2">{text("installmentNumber", { number: item.number })}</td>
            <td className="py-2 text-end tabular-nums"><time dateTime={item.dueDate}>{formatDateOnly(item.dueDate)}</time></td>
            <td className="py-2 text-end tabular-nums" dir="auto">{formatMoney(item.amountMinor, agreement.snapshot.currency, documentIntl, agreement.currencyDisplay)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <section className="avoid-break mt-8 grid grid-cols-2 gap-8 text-sm">
        <div className="border-t pt-2"><p className="text-neutral-600">{text("signedBy")}</p><p className="font-semibold"><bdi>{agreement.signerName}</bdi></p>{agreement.signerRelationship ? <p><bdi>{agreement.signerRelationship}</bdi></p> : null}</div>
        <div className="border-t pt-2"><p className="text-neutral-600">{text("recordedBy")}</p><p className="font-semibold"><bdi>{agreement.snapshot.recordedByName}</bdi></p>{agreement.witnessName ? <p>{text("witness")}: <bdi>{agreement.witnessName}</bdi></p> : null}</div>
      </section>
      <footer className="mt-8 break-all border-t pt-2 text-[10px] text-neutral-600">
        <p>{text("evidenceHash")}: <bdi>{agreement.evidenceHash}</bdi></p>
        <p>{text("immutableNotice")}</p>
      </footer>
    </article>
  </div>;
}
