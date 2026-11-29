import { CheckIcon, MessageCircleIcon } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/button-link";
import { ForbiddenState } from "@/components/app/page-header";
import { SubmitButton } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { handleWhatsAppReplyAction } from "@/features/whatsapp-replies/actions";
import { WhatsAppStaffReplyForm } from "@/features/whatsapp-replies/components/reply-form";
import { listWhatsAppReplies } from "@/features/whatsapp-replies/server";
import { can, hasModule, requireClinicContext } from "@/server/auth/context";

export default async function WhatsAppRepliesPage() {
  const ctx = await requireClinicContext();
  if (!hasModule(ctx, "whatsapp_reminders") || !can(ctx, "patient.followup")) {
    return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  }
  const [rows, t, format] = await Promise.all([listWhatsAppReplies(ctx), getTranslations("whatsappReplies"), getFormatter()]);
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="flex items-center gap-2 text-3xl font-bold"><MessageCircleIcon />{t("title")}</h1><p className="mt-1 text-muted-foreground">{t("subtitle")}</p></div><ButtonLink href="/follow-ups" variant="outline">{t("back")}</ButtonLink></div>
    {rows.length ? <div className="grid gap-3">{rows.map(({ reply, firstName, lastName, startsAt, toE164, dataHome }) => {
      const windowEnds = new Date(reply.receivedAt.getTime() + 24 * 3_600_000);
      const canReply = dataHome === "cloud" && windowEnds > new Date();
      return <article key={reply.id} className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-semibold" dir="auto">{lastName} {firstName}</h2><p className="text-xs text-muted-foreground">{format.dateTime(reply.receivedAt, { dateStyle: "medium", timeStyle: "short" })}{startsAt ? ` · ${format.dateTime(startsAt, { dateStyle: "medium", timeStyle: "short" })}` : ""}</p></div><Badge variant="outline">{t(`kinds.${reply.kind}`)}</Badge></div>
      {reply.body ? <p className="mt-3 whitespace-pre-line rounded-lg bg-muted/50 p-3" dir="auto">{reply.body}</p> : null}
      <p className="mt-2 text-xs text-muted-foreground">{t(`outcomes.${reply.outcome}`)}</p>
      {canReply ? <><p className="mt-2 text-xs text-muted-foreground">{t("windowEnds", { date: windowEnds })}</p><WhatsAppStaffReplyForm replyId={reply.id} /></> : (
        <p className="mt-2 text-xs text-muted-foreground">{dataHome === "clinic" ? t("manualReplyHint") : t("windowExpired")}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {dataHome === "clinic" && toE164 ? <ButtonLink href={`https://wa.me/${toE164.replace(/^\+/, "")}`} target="_blank" rel="noreferrer" size="sm" variant="outline">{t("openWhatsApp")}</ButtonLink> : null}
        <form action={handleWhatsAppReplyAction.bind(null, reply.id)}><SubmitButton size="sm" variant="outline"><CheckIcon />{t("handled")}</SubmitButton></form>
      </div>
    </article>})}</div> : <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">{t("empty")}</p>}
  </div>;
}
