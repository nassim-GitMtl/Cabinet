import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/app/language-switcher";
import { BrandLogo } from "@/components/app/brand-logo";
import { AssignedFormCompletion } from "@/features/forms/components/form-completion";
import { getAssignedTabletForm } from "@/features/forms/server";
import { formatDateOnly } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("forms"))("completion.tabletTitle"), robots: { index: false } }; }

export default async function TabletAssignedFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await getAssignedTabletForm(token);
  if (!data) notFound();
  const [locale, t] = await Promise.all([getLocale(), getTranslations("forms")]);
  return <main className="min-h-dvh bg-background px-4 py-6 sm:px-6"><div className="mx-auto max-w-5xl"><div className="mb-8 flex items-center justify-between border-b pb-4"><BrandLogo className="h-7 w-auto" /><LanguageSwitcher compact /></div><div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-muted-foreground">{t("completion.tabletTitle")}</p><p className="mt-1 font-medium" dir="auto"><bdi>{data.firstName} {data.lastName}</bdi> · <bdi dir="ltr">{data.patientNumber}</bdi></p></div>{data.dueDate ? <p className="text-sm text-muted-foreground">{t("patient.due", { date: formatDateOnly(data.dueDate) })}</p> : null}</div><AssignedFormCompletion mode="tablet" reference={token} category={data.category} title={data.title} description={data.description} consentText={data.consentText} questions={data.questions} locale={locale} /><p className="mt-8 border-t pt-4 text-xs text-muted-foreground">{t("completion.privacy")}</p></div></main>;
}
