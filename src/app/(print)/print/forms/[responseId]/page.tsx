import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ForbiddenState } from "@/components/app/page-header";
import { DocumentHeader } from "@/components/print/document-header";
import { PrintButton } from "@/components/print/print-button";
import { getPrintBranding } from "@/features/clinic-identity/server";
import { getFormEvidence } from "@/features/forms/server";
import { patientDisplayName } from "@/features/patients/display";
import { formatDateTime } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";
import type { LocalizedText } from "@/server/db/schema/_shared";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("forms"))("evidence.documentTitle") }; }
const local = (value: LocalizedText | null, locale: string) => value?.[locale as keyof LocalizedText] || value?.fr || value?.en || value?.ar || "";

export default async function PrintSignedFormPage({ params }: { params: Promise<{ responseId: string }> }) {
  const { responseId } = await params;
  const ctx = await requireClinicContext();
  const t = await getTranslations("forms");
  if (!can(ctx, "clinical.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const [data, branding] = await Promise.all([getFormEvidence(ctx, responseId).catch(() => null), getPrintBranding(ctx)]);
  if (!data) notFound();
  const locale = data.response.language === "ar" ? "ar" : data.response.language === "en" ? "en" : "fr";
  const withdrawn = data.events.find((event) => event.kind === "withdrawn");
  const corrected = data.events.find((event) => event.kind === "corrected");
  return <article lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className={locale === "ar" ? "document-arabic" : undefined}>
    <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
    <DocumentHeader clinicName={ctx.organization.name} issuer={branding.issuer} logoVersion={branding.logoVersion} title={t("evidence.documentTitle")} subtitle={<><p>{t(`category.${data.version.category}`)}</p><p className="tabular">v{data.version.versionNo}</p></>} />
    <section className="avoid-break mb-5 grid grid-cols-2 gap-4 border-b pb-4"><div><p className="text-[11px] text-neutral-600">{t("evidence.patient")}</p><p className="font-semibold"><bdi>{patientDisplayName(data.patient)}</bdi></p><p className="tabular"><bdi dir="ltr">{data.patient.patientNumber}</bdi></p></div><div className="text-end"><p className="text-[11px] text-neutral-600">{t("evidence.completedAt")}</p><p>{formatDateTime(data.response.recordedAt, ctx.organization.timezone, locale)}</p><p>{t(`source.${data.response.source}`)}</p></div></section>
    <h1 className="mb-2 text-xl font-bold" dir="auto">{local(data.version.title, locale)}</h1><p className="mb-5 whitespace-pre-wrap text-neutral-700" dir="auto">{local(data.version.description, locale)}</p>
    {data.version.consentText ? <section className="avoid-break mb-6 border-s-4 border-[#005941] ps-4"><h2 className="mb-2 font-bold">{t("completion.consentTitle")}</h2><p className="whitespace-pre-wrap leading-6" dir="auto">{local(data.version.consentText, locale)}</p></section> : null}
    <table><thead><tr><th>{t("evidence.field")}</th><th>{t("evidence.answer")}</th></tr></thead><tbody>{data.version.questions.map((question) => { const answer = data.response.answers[question.id]; const shown = question.kind === "text" ? answer?.text : answer?.value ? t(`values.${answer.value}`) : t("evidence.unanswered"); return <tr key={question.id}><td dir="auto">{local(question.label, locale)}</td><td dir="auto">{shown}{answer?.details ? <span className="block text-[11px] text-neutral-600">{answer.details}</span> : null}</td></tr>; })}</tbody></table>
    <section className="avoid-break mt-6"><h2 className="mb-3 font-bold">{t("evidence.signatures")}</h2>{data.signatures.length ? <div className="grid grid-cols-3 gap-4">{data.signatures.map((signature) => <div key={signature.id} className="border-t pt-2"><p className="text-[11px] text-neutral-600">{t(`signatureRole.${signature.role}`)}</p><p className="font-semibold" dir="auto">{signature.signerName}</p><p className="text-[11px]">{formatDateTime(signature.signedAt, ctx.organization.timezone, locale)}</p><p className="mt-2 text-[10px] text-neutral-600" dir="auto">{local(signature.statement, locale)}</p><p className="mt-2 break-all font-mono text-[8px] text-neutral-500" dir="ltr">{signature.evidenceHash}</p></div>)}</div> : <p>{t("evidence.noSignatures")}</p>}</section>
    {withdrawn || corrected ? <section className="avoid-break mt-6 border-2 border-red-700 p-3"><p className="font-bold text-red-700">{withdrawn ? t("workflow.withdrawn") : t("workflow.corrected")}</p>{withdrawn ? <p dir="auto">{withdrawn.reason}</p> : null}</section> : null}
    <footer className="mt-8 border-t pt-2 text-[9px] text-neutral-600"><p>{t("evidence.responseHash")}</p><p className="break-all font-mono" dir="ltr">{data.response.contentHash}</p><p className="mt-1">{t("evidence.immutableNotice")}</p></footer>
  </article>;
}
