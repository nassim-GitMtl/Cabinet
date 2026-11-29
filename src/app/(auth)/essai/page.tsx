import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { normalizeReferralCode } from "@/lib/clinic-acquisition";
import { DEFAULT_TRIAL_DAYS } from "@/lib/trial";
import { getSession } from "@/server/auth/context";
import { nodeRole } from "@/server/sync/node";
import { TrialForm } from "./trial-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("trial"))("title", { days: DEFAULT_TRIAL_DAYS }) };
}

const POINTS = ["agenda", "patients", "billing", "languages", "data"] as const;

/** Public "try it free" page: the request lands in the platform console (/platform). Not offered on a clinic computer. */
export default async function TrialPage({ searchParams }: PageProps<"/essai">) {
  if ((await nodeRole()) === "clinic") redirect("/login");
  if (await getSession()) redirect("/dashboard");
  const [t, query] = await Promise.all([getTranslations("trial"), searchParams]);
  const referralCode = normalizeReferralCode(typeof query.ref === "string" ? query.ref : null);
  return (
    <section className="grid w-full max-w-6xl overflow-hidden rounded-2xl border border-border bg-card shadow-xs lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
      <div className="flex flex-col bg-muted/35 p-6 sm:p-8 lg:p-10">
        <div>
          <h1 className="max-w-xl text-3xl leading-tight font-medium sm:text-4xl">
            {t("title", { days: DEFAULT_TRIAL_DAYS })}
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground">{t("subtitle")}</p>
        </div>

        <ul className="mt-8 divide-y divide-border border-y border-border text-sm sm:text-base">
          {POINTS.map((key) => (
            <li key={key} className="flex items-start gap-3 py-3">
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm border border-primary/25 bg-primary/5 text-primary">
                <CheckIcon className="size-3.5" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="leading-6">{t(`points.${key}`)}</span>
            </li>
          ))}
        </ul>

        {referralCode ? (
          <p className="mt-6 border-s-2 border-primary ps-4 text-sm leading-6 text-muted-foreground">
            {t("referred")}
          </p>
        ) : null}
      </div>

      <div className="p-6 sm:p-8 lg:p-10">
        <div className="mb-6 border-b border-border pb-5">
          <h2 className="text-xl font-medium">{t("detailsTitle")}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{t("detailsHint")}</p>
        </div>
        <TrialForm referralCode={referralCode} />
        <p className="mt-6 border-t border-border pt-5 text-sm text-muted-foreground">
          {t("haveAccount")}{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">{t("signIn")}</Link>
        </p>
      </div>
    </section>
  );
}
