import { getFormatter, getTranslations } from "next-intl/server";
import { CalendarClockIcon, HourglassIcon, LockIcon, PauseCircleIcon } from "lucide-react";
import { normalizePhone } from "@/lib/phone";
import { trialUrgent } from "@/lib/trial";
import { renewalNoticeLevel } from "@/lib/subscription";
import { can, type ClinicContext } from "@/server/auth/context";
import { nodeRole } from "@/server/sync/node";
import { bannerTrialExtensionRequest } from "../extension-server";
import { TrialExtensionRequestControl } from "./trial-extension-request";

/** Platform contact shown to trial clinics (PLATFORM_CONTACT_PHONE / PLATFORM_CONTACT_EMAIL). */
export function platformContact(env: Record<string, string | undefined> = process.env) {
  const phone = normalizePhone(env.PLATFORM_CONTACT_PHONE, "DZ");
  const email = env.PLATFORM_CONTACT_EMAIL?.trim() || null;
  return { phone, whatsApp: phone ? `https://wa.me/${phone.replace(/\D/g, "")}` : null, email };
}

/** Top-of-page notice while a clinic is on trial; once over, explains the view-only mode and how to continue. */
export async function TrialNotice({ ctx }: { ctx: ClinicContext }) {
  if (ctx.readOnlyCopy) return null;
  const [t, format] = await Promise.all([getTranslations("trial.notice"), getFormatter()]);
  // Requests are kept by the hosted service: a clinic computer shows the contact links only.
  const canRequest = ctx.trial.onTrial && can(ctx, "trial.extension.request") && (await nodeRole()) === "cloud";
  const request = canRequest ? <TrialExtensionRequestControl request={await bannerTrialExtensionRequest(ctx)} /> : null;
  const contact = platformContact();
  const links = <>
    {contact.whatsApp ? <a href={contact.whatsApp} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">{t("whatsApp")}</a> : null}
    {contact.phone ? <a href={`tel:${contact.phone}`} className="font-medium text-primary hover:underline" dir="ltr">{contact.phone}</a> : null}
    {contact.email ? <a href={`mailto:${contact.email}`} className="font-medium text-primary hover:underline" dir="ltr">{contact.email}</a> : null}
  </>;
  if (!ctx.trial.onTrial) {
    const level = renewalNoticeLevel(ctx.subscription);
    if (ctx.subscription.access === "suspended") {
      return <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm">
        <PauseCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1"><p className="font-medium">{t("subscriptionSuspendedTitle")}</p><p className="text-muted-foreground">{t("subscriptionSuspendedBody")}</p><div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">{links}</div></div>
      </div>;
    }
    if (level === "none") return null;
    const paidUntil = format.dateTime(new Date(`${ctx.subscription.paidUntil}T12:00:00Z`), { dateStyle: "long", timeZone: "UTC" });
    if (level === "expired") {
      return <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm">
        <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1"><p className="font-medium">{t("subscriptionExpiredTitle")}</p><p className="text-muted-foreground">{t("subscriptionExpiredBody", { date: paidUntil })}</p><div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">{links}</div></div>
      </div>;
    }
    return <div role="status" className={`mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border p-3 text-sm ${level === "urgent" ? "border-warning/50 bg-warning/10" : "border-primary/25 bg-primary/5"}`}>
      <CalendarClockIcon className="size-4 shrink-0" aria-hidden />
      <p><span className="font-medium">{t(level === "urgent" ? "renewalUrgent" : "renewalSoon", { days: ctx.subscription.daysLeft ?? 0 })}</span> <span className="text-muted-foreground">{t("paidUntil", { date: paidUntil })}</span></p>
      {links}
    </div>;
  }
  if (ctx.trial.expired) {
    return <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm">
      <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1"><p className="font-medium">{t("expiredTitle")}</p><p className="text-muted-foreground">{t("expiredBody")}</p><div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">{request}{links}</div></div>
    </div>;
  }
  const urgent = trialUrgent(ctx.trial);
  return <div role="status" className={`mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border p-3 text-sm ${urgent ? "border-warning/50 bg-warning/10" : "border-primary/25 bg-primary/5"}`}>
    <HourglassIcon className="size-4 shrink-0" aria-hidden />
    <p><span className="font-medium">{t("daysLeft", { days: ctx.trial.daysLeft ?? 0 })}</span> <span className="text-muted-foreground">{t("endsOn", { date: format.dateTime(ctx.trial.endsAt!, { dateStyle: "long", timeZone: ctx.organization.timezone }) })}</span></p>
    {request}
    {links}
  </div>;
}
