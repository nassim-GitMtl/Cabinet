import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ForbiddenState } from "@/components/app/page-header";
import { DocumentHeader } from "@/components/print/document-header";
import { DocumentText } from "@/components/print/document-text";
import { PrintButton } from "@/components/print/print-button";
import { pageFormat } from "@/features/billing/page-format";
import { getPaymentScheduleAgreement } from "@/features/payment-plans/server";
import { documentDirection, documentLocale, type DocumentLanguage } from "@/features/printing/document-language";
import { documentTranslation } from "@/features/printing/document-translations";
import { formatDateOnly, formatDateTime } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("paymentPlans.agreement"))("documentTitle") };
}

export default async function PrintPaymentAgreementPage({ params }: { params: Promise<{ scheduleId: string }> }) {
  const { scheduleId } = await params;
  const ctx = await requireClinicContext();
  const uiT = await getTranslations("paymentPlans");
  if (!can(ctx, "treatment_plan.read") || !can(ctx, "patient.read")) return <ForbiddenState message={uiT("errors.forbidden")} />;
  const agreement = await getPaymentScheduleAgreement(ctx, scheduleId);
  if (!agreement || !["fr", "ar", "bilingual"].includes(agreement.language)) notFound();
  const language = agreement.language as DocumentLanguage;
  const locale = documentLocale(language);
  const fmt = await pageFormat(ctx, locale);
  const text = (key: string, values?: Record<string, string | number>) => (
    <DocumentText language={language} fr={documentTranslation("fr", `paymentPlans.agreement.${key}`, values)} ar={documentTranslation("ar", `paymentPlans.agreement.${key}`, values)} />
  );
  const terms = <DocumentText language={language} fr={agreement.termsSnapshot.fr} ar={agreement.termsSnapshot.ar || agreement.termsSnapshot.fr} />;
  return <article lang={locale} dir={documentDirection(language)} className={language === "ar" ? "document-arabic" : undefined}>
    <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
    <DocumentHeader clinicName={agreement.snapshot.clinicName} issuer={null} title={text("documentTitle")}
      subtitle={<><p><bdi>{agreement.snapshot.planTitle}</bdi></p><p>{text("estimateVersion", { version: agreement.snapshot.versionNumber })}</p></>} />
    <dl className="avoid-break mb-5 grid grid-cols-2 gap-x-5 gap-y-2 border-y py-3 text-sm">
      <div><dt className="text-neutral-600">{text("patient")}</dt><dd className="font-semibold"><bdi>{agreement.snapshot.patientName}</bdi></dd></div>
      <div><dt className="text-neutral-600">{text("signedOn")}</dt><dd>{formatDateTime(agreement.signedAt, ctx.organization.timezone, fmt.intl)}</dd></div>
      <div><dt className="text-neutral-600">{text("total")}</dt><dd className="font-semibold num">{fmt.money(agreement.snapshot.totalMinor, agreement.snapshot.currency)}</dd></div>
      <div><dt className="text-neutral-600">{text("installmentCount", { count: agreement.snapshot.installments.length })}</dt><dd>{text("fixedSchedule")}</dd></div>
    </dl>
    <section className="avoid-break mb-5 border-s-2 border-[#005941] ps-3 text-sm leading-relaxed">{terms}</section>
    <table><thead><tr><th>{text("installment")}</th><th className="num">{text("dueDate")}</th><th className="num">{text("amount")}</th></tr></thead>
      <tbody>{agreement.snapshot.installments.map((item) => <tr key={item.number}><td>{text("installmentNumber", { number: item.number })}</td><td className="num">{formatDateOnly(item.dueDate)}</td><td className="num">{fmt.money(item.amountMinor, agreement.snapshot.currency)}</td></tr>)}</tbody></table>
    <section className="avoid-break mt-8 grid grid-cols-2 gap-8 text-sm">
      <div className="border-t pt-2"><p className="text-neutral-600">{text("signedBy")}</p><p className="font-semibold"><bdi>{agreement.signerName}</bdi></p>{agreement.signerRelationship ? <p><bdi>{agreement.signerRelationship}</bdi></p> : null}</div>
      <div className="border-t pt-2"><p className="text-neutral-600">{text("recordedBy")}</p><p className="font-semibold"><bdi>{agreement.snapshot.recordedByName}</bdi></p>{agreement.witnessName ? <p>{text("witness")}: <bdi>{agreement.witnessName}</bdi></p> : null}</div>
    </section>
    <footer className="mt-8 break-all border-t pt-2 text-[10px] text-neutral-600"><p>{text("evidenceHash")}: <bdi>{agreement.evidenceHash}</bdi></p><p>{text("immutableNotice")}</p></footer>
  </article>;
}
