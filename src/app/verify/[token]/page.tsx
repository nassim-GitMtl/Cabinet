import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { BadgeCheckIcon, FileXIcon, SearchXIcon } from "lucide-react";
import { BrandLogo } from "@/components/app/brand-logo";
import { LanguageSwitcher } from "@/components/app/language-switcher";
import { isolatedNumber } from "@/features/medical-documents/model";
import { verifyMedicalDocument } from "@/features/medical-documents/server";
import { verifyPrescription } from "@/features/prescriptions/server";
import { formatDateOnly } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("medicalDocuments.verify"))("pageTitle"), robots: { index: false, follow: false } };
}

type Checked = { clinicName: string; doctor: string; kindLabel: string; number: string; issuedOn: string; status: "valid" | "cancelled" | "replaced"; replacedByNumber: string | null };

/** A certificate or letter first, then a prescription: both carry the same kind of unguessable token. */
async function check(token: string): Promise<Checked | null> {
  const document = await verifyMedicalDocument(token);
  if (document) {
    const kinds = await getTranslations("medicalDocuments.kinds");
    return { ...document, kindLabel: kinds(document.kind) };
  }
  const prescription = await verifyPrescription(token);
  if (!prescription) return null;
  const kinds = await getTranslations("prescriptions.kinds");
  return { ...prescription, kindLabel: kinds(prescription.kind), status: prescription.cancelled ? "cancelled" : "valid", replacedByNumber: null };
}

/** Public check behind the QR code of a certificate or a prescription: issuer, date, number and status, never the patient. */
export default async function VerifyMedicalDocumentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [result, locale, t] = await Promise.all([check(token), getLocale(), getTranslations("medicalDocuments.verify")]);
  const Icon = !result ? SearchXIcon : result.status === "valid" ? BadgeCheckIcon : FileXIcon;
  return (
    <div className="flex min-h-dvh flex-col bg-background" dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <BrandLogo className="h-7" />
        <LanguageSwitcher compact />
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-6">
        <article className="overflow-hidden rounded-2xl border bg-card">
          <header className="flex items-start gap-3 border-b px-5 py-5 sm:px-7">
            <Icon className={result?.status === "valid" ? "mt-0.5 size-6 shrink-0 text-primary" : "mt-0.5 size-6 shrink-0 text-muted-foreground"} aria-hidden />
            <div>
              <h1 className="text-xl font-semibold">
                {!result ? t("notFoundTitle") : result.status === "valid" ? t("validTitle") : result.status === "replaced" ? t("replacedTitle") : t("cancelledTitle")}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {!result ? t("notFoundText") : result.status === "valid" ? t("validText") : result.status === "replaced" ? t("replacedText", { number: isolatedNumber(result.replacedByNumber ?? "") }) : t("cancelledText")}
              </p>
            </div>
          </header>
          {result ? (
            <dl className="divide-y">
              <Fact label={t("clinic")} value={result.clinicName} />
              <Fact label={t("doctor")} value={result.doctor} />
              <Fact label={t("kind")} value={result.kindLabel} />
              <Fact label={t("number")} value={result.number} mono />
              <Fact label={t("issuedOn")} value={formatDateOnly(result.issuedOn)} mono />
            </dl>
          ) : null}
          <p className="border-t px-5 py-4 text-xs text-muted-foreground sm:px-7">{t("privacy")}</p>
        </article>
      </main>
    </div>
  );
}

function Fact({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-5 py-3 sm:px-7">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={mono ? "font-mono text-sm tabular-nums" : "text-sm font-medium"}><bdi dir={mono ? "ltr" : "auto"}>{value}</bdi></dd>
    </div>
  );
}
