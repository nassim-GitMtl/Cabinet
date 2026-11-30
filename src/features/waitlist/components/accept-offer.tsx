"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { acceptWaitlistOfferAction } from "../actions";

export function AcceptWaitlistOffer({ token }: { token: string }) {
  const t = useTranslations("waitlist.public");
  const router = useRouter();
  const [pending, start] = useTransition();
  return <div>
    <Button className="w-full sm:w-auto" disabled={pending} onClick={() => start(async () => {
      const result = await acceptWaitlistOfferAction(token);
      if (result.ok) router.refresh();
      else router.push(`/waitlist/${token}?error=${encodeURIComponent(result.error ?? "waitlist.errors.offerTaken")}`);
    })}>{pending ? <Loader2Icon className="animate-spin" aria-hidden /> : <CheckIcon aria-hidden />}{pending ? t("booking") : t("accept")}</Button>
    <p className="mt-2 text-xs text-muted-foreground">{t("acceptHint")}</p>
  </div>;
}
