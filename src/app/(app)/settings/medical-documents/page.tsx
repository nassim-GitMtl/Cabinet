import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { TemplateManager } from "@/features/medical-documents/components/template-manager";
import { listTemplates } from "@/features/medical-documents/server";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("medicalDocuments"))("templates.pageTitle") };
}

export default async function MedicalDocumentTemplatesPage() {
  const ctx = await requireClinicContext();
  const t = await getTranslations("medicalDocuments");
  if (!can(ctx, "clinical.read") || !can(ctx, "clinical.sign")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const all = await listTemplates(ctx, { includeInactive: true });
  return (
    <>
      <PageHeader
        title={t("templates.pageTitle")}
        description={t("templates.pageDescription")}
        back={<Link href="/settings" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("templates.back")}</Link>}
      />
      <TemplateManager
        canEdit={!ctx.readOnlyCopy}
        templates={all.filter((item) => item.name !== null).map((item) => ({ id: item.id, kind: item.kind, language: item.language, name: item.name!, title: item.title, body: item.body, isActive: item.isActive }))}
        builtins={all.filter((item) => item.name === null).map((item) => ({ kind: item.kind, language: item.language, title: item.title, body: item.body }))}
      />
    </>
  );
}
