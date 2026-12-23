import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { CorrespondentDirectory } from "@/features/correspondence/components/correspondent-directory";
import { listCorrespondents } from "@/features/correspondence/server";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("correspondence"))("directory.pageTitle") };
}

export default async function CorrespondentsPage() {
  const ctx = await requireClinicContext();
  const t = await getTranslations("correspondence");
  if (!can(ctx, "clinical.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const correspondents = await listCorrespondents(ctx, { includeInactive: true });
  return (
    <>
      <PageHeader
        title={t("directory.pageTitle")}
        description={t("directory.pageDescription")}
        back={<Link href="/settings" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("directory.back")}</Link>}
      />
      <CorrespondentDirectory canEdit={can(ctx, "clinical.write") && !ctx.readOnlyCopy} correspondents={correspondents} />
    </>
  );
}
