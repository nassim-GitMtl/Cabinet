import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { NoteTemplateManager, type NoteTemplateRow } from "@/features/notes/components/template-manager";
import { listAllNoteTemplates } from "@/features/notes/server";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("notes"))("templates.pageTitle") };
}

export default async function NoteTemplatesPage() {
  const ctx = await requireClinicContext();
  if (!can(ctx, "clinical.read") || !can(ctx, "clinical.sign")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const [t, specialtyNames, templates] = await Promise.all([getTranslations("notes"), getTranslations("specialties.names"), listAllNoteTemplates(ctx)]);
  return (
    <>
      <PageHeader
        title={t("templates.pageTitle")}
        description={t("templates.pageDescription")}
        back={<Link href="/settings" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("templates.back")}</Link>}
      />
      <NoteTemplateManager
        canEdit={!ctx.readOnlyCopy}
        specialties={ctx.organization.practiceSpecialties.map((key) => ({ value: key, label: specialtyNames(key) }))}
        templates={templates.map((row): NoteTemplateRow => ({
          id: row.id, name: row.name, kind: row.kind, specialty: row.specialty, isActive: row.isActive,
          body: { chiefComplaint: row.body.chiefComplaint, observations: row.body.observations, assessment: row.body.assessment, plan: row.body.plan, performedWork: row.body.performedWork },
        }))}
      />
    </>
  );
}
