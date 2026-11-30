import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { AssignedFormCompletion } from "@/features/forms/components/form-completion";
import { getAssignedFormForStaff } from "@/features/forms/server";
import { requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("forms"))("completion.title") }; }

export default async function StaffFormCompletionPage({ params }: { params: Promise<{ id: string; assignmentId: string }> }) {
  const { id, assignmentId } = await params;
  const ctx = await requireClinicContext();
  const [data, locale, t] = await Promise.all([getAssignedFormForStaff(ctx, id, assignmentId), getLocale(), getTranslations("forms")]);
  if (!data) notFound();
  return <div className="mx-auto max-w-5xl"><Link href={`/patients/${id}/forms`} className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("completion.back")}</Link><AssignedFormCompletion mode="staff" reference={assignmentId} patientId={id} category={data.version.category as "intake" | "clinical" | "consent"} title={data.version.title} description={data.version.description} consentText={data.version.consentText} questions={data.version.questions} locale={locale} /></div>;
}
