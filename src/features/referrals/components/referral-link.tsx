"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, MessageCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DEFAULT_TRIAL_DAYS } from "@/lib/trial";

/** The clinic's referral link (built on the server from the configured public address) with copy and WhatsApp share. */
export function ReferralLink({ code, url }: { code: string; url: string }) {
  const t = useTranslations("referral");
  const [copied, setCopied] = useState(false);
  const share = `https://wa.me/?text=${encodeURIComponent(t("shareMessage", { link: url, days: DEFAULT_TRIAL_DAYS }))}`;
  return <div className="space-y-3">
    <code className="block break-all rounded-lg border bg-muted/40 p-3 text-sm" dir="ltr">{url}</code>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}>{copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}{copied ? t("copied") : t("copy")}</Button>
      <a href={share} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted"><MessageCircleIcon className="size-4" aria-hidden />{t("share")}</a>
    </div>
    <p className="text-xs text-muted-foreground">{t("code", { code })}</p>
  </div>;
}
