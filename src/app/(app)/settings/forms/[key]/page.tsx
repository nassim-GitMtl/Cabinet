import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { FormTemplateEditor } from "@/features/forms/components/template-editor";
import { getFormTemplateForEditing } from "@/features/forms/server";
import { requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("forms"))("template.newVersion") }; }

export default async function EditFormTemplatePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^form_[0-9a-f]{32}$/.test(key)) notFound();
  const ctx = await requireClinicContext();
  const [version, t] = await Promise.all([getFormTemplateForEditing(ctx, key), getTranslations("forms")]);
  if (!version || version.category === "medical_history") notFound();
  return <><PageHeader title={t("template.newVersion")} description={t("template.newVersionHint")} back={<Link href="/settings/forms" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("title")}</Link>} /><FormTemplateEditor initial={{ key: version.key, category: version.category, title: version.title, description: version.description, consentText: version.consentText, questions: version.questions }} /></>;
}
