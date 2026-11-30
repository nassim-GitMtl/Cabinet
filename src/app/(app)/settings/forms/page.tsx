import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { ButtonLink } from "@/components/button-link";
import { Badge } from "@/components/ui/badge";
import { FormTemplateEditor, PublishFormTemplateButton } from "@/features/forms/components/template-editor";
import { listFormTemplates } from "@/features/forms/server";
import { formatDateTime } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";
import type { LocalizedText } from "@/server/db/schema/_shared";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("forms"))("title") }; }
const local = (value: LocalizedText, locale: string) => value[locale as keyof LocalizedText] || value.fr || value.en || value.ar || "";

export default async function FormsSettingsPage() {
  const ctx = await requireClinicContext();
  const [t, locale] = await Promise.all([getTranslations("forms"), getLocale()]);
  if (!can(ctx, "questionnaire.manage") && !can(ctx, "questionnaire.approve")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const templates = await listFormTemplates(ctx);
  return <>
    <PageHeader title={t("title")} description={t("subtitle")} back={<Link href="/settings" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("back")}</Link>} />
    <section className="mb-8 border-y"><div className="grid grid-cols-[1fr_auto_auto] gap-4 border-b py-3 text-xs text-muted-foreground"><span>{t("library.template")}</span><span>{t("library.activity")}</span><span>{t("library.state")}</span></div>{templates.length ? <ol className="divide-y">{templates.map((template) => {
      const current = template.current;
      const latest = template.latest;
      const counts = current ? template.versions.find((version) => version.id === current.id)?.counts : null;
      return <li key={template.key} className="grid gap-4 py-4 lg:grid-cols-[1fr_auto_auto] lg:items-center"><div><p className="font-medium" dir="auto">{local((current ?? latest).title, locale)}</p><p className="mt-1 text-sm text-muted-foreground">{t(`category.${latest.category}`)} · {t("library.version", { number: latest.versionNo })} · {formatDateTime(latest.createdAt, ctx.organization.timezone)}</p></div><p className="text-sm tabular-nums text-muted-foreground">{t("library.counts", { assigned: counts?.assigned ?? 0, completed: counts?.completed ?? 0 })}</p><div className="flex items-center justify-end gap-2">{current ? <Badge variant="outline">{t("library.published")}</Badge> : null}{can(ctx, "questionnaire.manage") ? <ButtonLink href={`/settings/forms/${template.key}`} variant="outline" size="sm">{t("library.newVersion")}</ButtonLink> : null}{!latest.approvedAt && can(ctx, "questionnaire.approve") ? <PublishFormTemplateButton versionId={latest.id} /> : null}</div></li>;
    })}</ol> : <p className="py-8 text-sm text-muted-foreground">{t("library.empty")}</p>}</section>
    {can(ctx, "questionnaire.manage") ? <FormTemplateEditor /> : null}
  </>;
}
