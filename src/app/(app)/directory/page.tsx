import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { MailIcon, MapPinIcon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ProposeListingButton } from "@/features/marketplace/components/listing-form";
import { getDirectory, listOwnSubmissions, type DirectoryListing, type OwnSubmission } from "@/features/marketplace/server";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { MARKETPLACE_CATEGORIES } from "@/lib/marketplace";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { WILAYAS, wilayaName } from "@/lib/wilayas";
import { can, requireClinicContext } from "@/server/auth/context";
import { nodeRole } from "@/server/sync/node";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("marketplace"))("title") };
}

/** Professionals near the clinic (nurses, pharmacies, suppliers…), verified by the platform team. */
export default async function DirectoryPage({ searchParams }: PageProps<"/directory">) {
  const ctx = await requireClinicContext();
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  if (!can(ctx, "marketplace.read")) return <ForbiddenState message={t("errors.forbiddenPage")} />;
  if ((await nodeRole()) === "clinic") return <ForbiddenState message={t("marketplace.cloudOnly")} />;

  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const canPropose = can(ctx, "marketplace.manage");
  const [directory, submissions] = await Promise.all([
    getDirectory(ctx, { wilaya: str(sp.wilaya), category: str(sp.category) }),
    canPropose ? listOwnSubmissions(ctx) : Promise.resolve([] as OwnSubmission[]),
  ]);
  const { wilaya, category, siteWilaya } = directory;

  const inScope = directory.counts.filter((c) => !wilaya || c.wilaya === wilaya);
  const perCategory = new Map<string, number>();
  for (const c of inScope) perCategory.set(c.category, (perCategory.get(c.category) ?? 0) + c.listings);
  const totalInScope = inScope.reduce((sum, c) => sum + c.listings, 0);
  const perWilaya = new Map<string, number>();
  for (const c of directory.counts) if (!category || c.category === category) perWilaya.set(c.wilaya, (perWilaya.get(c.wilaya) ?? 0) + c.listings);

  const href = (patch: { wilaya?: string | null; category?: string | null }) => {
    const p = new URLSearchParams();
    const w = patch.wilaya !== undefined ? patch.wilaya : sp.wilaya === "all" ? "all" : wilaya;
    const c = patch.category !== undefined ? patch.category : category;
    if (w && w !== siteWilaya) p.set("wilaya", w);
    if (c) p.set("category", c);
    return `/directory${p.size ? `?${p}` : ""}`;
  };
  const tabs = MARKETPLACE_CATEGORIES.filter((c) => perCategory.has(c) || c === category);
  const elsewhere = wilaya
    ? [...perWilaya.entries()].filter(([w]) => w !== wilaya).sort((a, b) => b[1] - a[1]).slice(0, 6)
    : [];

  return (
    <>
      <PageHeader
        title={t("marketplace.title")}
        description={t("marketplace.subtitle")}
        actions={canPropose ? <ProposeListingButton defaultWilaya={siteWilaya} /> : null}
      />

      {!siteWilaya ? (
        <p className="mb-5 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground sm:px-5">
          {t("marketplace.noSiteWilaya")}{" "}
          {can(ctx, "org.settings.manage") ? (
            <Link href="/settings/sites" className="font-medium text-foreground underline underline-offset-4">{t("marketplace.setSiteWilaya")}</Link>
          ) : null}
        </p>
      ) : null}

      <form method="get" className="mb-5 grid gap-3 border-y py-4 sm:grid-cols-[minmax(14rem,24rem)_auto] sm:items-end sm:rounded-xl sm:border sm:bg-card sm:p-4">
        {category ? <input type="hidden" name="category" value={category} /> : null}
        <label className="grid gap-1 text-xs text-muted-foreground">
          {t("marketplace.wilaya")}
          <NativeSelect name="wilaya" defaultValue={wilaya ?? "all"} className="w-full">
            <NativeSelectOption value="all">{t("marketplace.allAlgeria")}</NativeSelectOption>
            {WILAYAS.map((w) => (
              <NativeSelectOption key={w.code} value={w.code}>
                {`${w.code} · ${locale === "ar" ? w.ar : w.fr}${w.code === siteWilaya ? ` — ${t("marketplace.yourWilaya")}` : ""}`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        <Button type="submit" variant="outline" className="sm:justify-self-start">{t("marketplace.show")}</Button>
      </form>

      {tabs.length ? (
        <nav aria-label={t("marketplace.category")} className="mb-5 flex gap-6 overflow-x-auto border-b text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[null, ...tabs].map((c) => (
            <Link
              key={c ?? "all"}
              href={href({ category: c })}
              aria-current={category === c ? "page" : undefined}
              className={cn(
                "shrink-0 border-b-2 px-0.5 py-3 font-medium transition-colors",
                category === c ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
              )}
            >
              {c ? t(`marketplace.categories.${c}`) : t("marketplace.allCategories")}
              <span className="ms-1.5 font-normal text-muted-foreground tabular-nums">{c ? perCategory.get(c) ?? 0 : totalInScope}</span>
            </Link>
          ))}
        </nav>
      ) : null}

      {directory.listings.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {directory.listings.map((listing) => (
            <ListingCard key={listing.id} listing={listing} locale={locale} showWilaya={!wilaya} t={t} countryCode={ctx.organization.countryCode} />
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed bg-card px-4 py-8 text-center sm:px-6">
          <p className="font-medium">{t("marketplace.empty")}</p>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{t(canPropose ? "marketplace.emptyHintPropose" : "marketplace.emptyHint")}</p>
          {elsewhere.length || wilaya ? (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {elsewhere.map(([w, n]) => (
                <ButtonLink key={w} href={href({ wilaya: w })} variant="outline" size="sm">
                  <bdi>{wilayaName(w, locale)}</bdi>
                  <span className="text-muted-foreground tabular-nums">{n}</span>
                </ButtonLink>
              ))}
              {wilaya ? <ButtonLink href={href({ wilaya: "all" })} variant="ghost" size="sm">{t("marketplace.searchAll")}</ButtonLink> : null}
            </div>
          ) : null}
        </div>
      )}

      {canPropose && submissions.length ? (
        <section aria-labelledby="own-submissions" className="mt-10 overflow-hidden border-y bg-card sm:rounded-xl sm:border">
          <div className="border-b px-4 py-4 sm:px-5">
            <h2 id="own-submissions" className="font-medium">{t("marketplace.submissions.title")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("marketplace.submissions.hint")}</p>
          </div>
          <ul className="divide-y">
            {submissions.map((s) => (
              <li key={s.id} className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4 sm:px-5">
                <div className="min-w-0">
                  <p className="font-medium"><bdi>{s.name}</bdi></p>
                  <p className="text-sm text-muted-foreground">
                    {t(`marketplace.categories.${s.category}`)} · <bdi>{s.locality ? `${s.locality}, ` : ""}{wilayaName(s.wilaya, locale)}</bdi> · {t("marketplace.submissions.sent", { date: formatDateOnly(todayInZone(ctx.organization.timezone, s.createdAt)) })}
                  </p>
                </div>
                <p className={cn("text-sm", s.visible ? "font-medium text-foreground" : "text-muted-foreground")}>
                  {t(`marketplace.submissions.state.${s.visible ? "visible" : s.status === "active" ? "verified" : s.status}`)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="mt-6 max-w-3xl text-sm text-muted-foreground">{t("marketplace.explain")}</p>
    </>
  );
}

function ListingCard({ listing, locale, showWilaya, t, countryCode }: {
  listing: DirectoryListing;
  locale: string;
  showWilaya: boolean;
  t: Awaited<ReturnType<typeof getTranslations>>;
  countryCode: string;
}) {
  const where = [listing.locality, showWilaya || !listing.locality ? wilayaName(listing.wilaya, locale) : null].filter(Boolean).join(", ");
  const whatsapp = listing.whatsapp?.replace(/^\+/, "");
  return (
    <li className="flex min-w-0 flex-col rounded-xl border bg-card p-4 sm:p-5">
      <p className="text-xs text-muted-foreground">{t(`marketplace.categories.${listing.category}`)}</p>
      <h3 className="mt-1 font-medium"><bdi>{listing.name}</bdi></h3>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
        <MapPinIcon className="size-4 shrink-0" aria-hidden />
        <bdi>{listing.address ? `${listing.address} · ${where}` : where}</bdi>
      </p>
      {listing.description ? <p className="mt-3 line-clamp-3 text-sm" dir="auto">{listing.description}</p> : null}
      <p className="mt-3 text-sm font-medium tabular-nums"><bdi dir="ltr">{formatPhone(listing.phone, countryCode)}</bdi></p>
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <ButtonLink href={`tel:${listing.phone}`} size="sm" variant="outline">
          <PhoneIcon aria-hidden />
          {t("marketplace.call")}
        </ButtonLink>
        {whatsapp ? (
          <ButtonLink href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" size="sm" variant="outline">
            <MessageCircleIcon aria-hidden />
            {t("marketplace.whatsapp")}
          </ButtonLink>
        ) : null}
        {listing.email ? (
          <ButtonLink href={`mailto:${listing.email}`} size="sm" variant="outline">
            <MailIcon aria-hidden />
            {t("marketplace.email")}
          </ButtonLink>
        ) : null}
      </div>
    </li>
  );
}
