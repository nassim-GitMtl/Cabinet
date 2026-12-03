import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import {
  AmbulanceIcon,
  FlaskConicalIcon,
  HandHeartIcon,
  MailIcon,
  MapPinIcon,
  MessageCircleIcon,
  PackageOpenIcon,
  PhoneIcon,
  PillIcon,
  SearchIcon,
  ShieldCheckIcon,
  StethoscopeIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { ButtonLink } from "@/components/button-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DirectoryDescription } from "@/features/marketplace/components/directory-description";
import { ProposeListingButton } from "@/features/marketplace/components/listing-form";
import { getDirectory, listOwnSubmissions, type DirectoryListing, type OwnSubmission } from "@/features/marketplace/server";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { MARKETPLACE_CATEGORIES } from "@/lib/marketplace";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { WILAYAS, wilayaName } from "@/lib/wilayas";
import { can, requireClinicContext } from "@/server/auth/context";
import { nodeRole } from "@/server/sync/node";

const DIRECTORY_PAGE_SIZE = 12;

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
  const query = str(sp.q)?.trim().slice(0, 100) ?? "";
  const canPropose = can(ctx, "marketplace.manage");
  const [directory, submissions] = await Promise.all([
    getDirectory(ctx, { wilaya: str(sp.wilaya), category: str(sp.category) }),
    canPropose ? listOwnSubmissions(ctx) : Promise.resolve([] as OwnSubmission[]),
  ]);
  const { wilaya, category, siteWilaya } = directory;
  const normalizedQuery = normalizeSearch(query, locale);
  const listings = normalizedQuery
    ? directory.listings.filter((listing) => {
        const values = [
          listing.name,
          listing.locality,
          listing.address,
          listing.description,
          wilayaName(listing.wilaya, locale),
          t(`marketplace.categories.${listing.category}`),
        ];
        return values.some((value) => value && normalizeSearch(value, locale).includes(normalizedQuery));
      })
    : directory.listings;
  const requestedLimit = Number.parseInt(str(sp.limit) ?? "", 10);
  const visibleLimit = Number.isSafeInteger(requestedLimit) && requestedLimit > DIRECTORY_PAGE_SIZE
    ? Math.min(Math.ceil(requestedLimit / DIRECTORY_PAGE_SIZE) * DIRECTORY_PAGE_SIZE, 500)
    : DIRECTORY_PAGE_SIZE;
  const visibleListings = listings.slice(0, visibleLimit);
  const remainingListings = Math.max(0, listings.length - visibleListings.length);

  const inScope = directory.counts.filter((c) => !wilaya || c.wilaya === wilaya);
  const perCategory = new Map<string, number>();
  for (const c of inScope) perCategory.set(c.category, (perCategory.get(c.category) ?? 0) + c.listings);
  const totalInScope = inScope.reduce((sum, c) => sum + c.listings, 0);
  const perWilaya = new Map<string, number>();
  for (const c of directory.counts) if (!category || c.category === category) perWilaya.set(c.wilaya, (perWilaya.get(c.wilaya) ?? 0) + c.listings);

  const href = (patch: { wilaya?: string | null; category?: string | null; q?: string | null; limit?: number }) => {
    const p = new URLSearchParams();
    const w = patch.wilaya !== undefined ? patch.wilaya : sp.wilaya === "all" ? "all" : wilaya;
    const c = patch.category !== undefined ? patch.category : category;
    const q = patch.q !== undefined ? patch.q : query;
    if (w && w !== siteWilaya) p.set("wilaya", w);
    if (c) p.set("category", c);
    if (q) p.set("q", q);
    if (patch.limit && patch.limit > DIRECTORY_PAGE_SIZE) p.set("limit", String(patch.limit));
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

      <section className="mb-6 overflow-hidden border-y bg-card sm:rounded-xl sm:border" aria-label={t("marketplace.searchLabel")}>
        <form method="get" className="grid gap-3 p-4 sm:grid-cols-[minmax(14rem,1fr)_minmax(13rem,19rem)_auto] sm:items-end sm:p-5">
          {category ? <input type="hidden" name="category" value={category} /> : null}
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-muted-foreground">
            {t("marketplace.searchLabel")}
            <span className="relative">
              <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input name="q" defaultValue={query} placeholder={t("marketplace.searchPlaceholder")} className="ps-9" />
            </span>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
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
          <Button type="submit">
            <SearchIcon aria-hidden />
            {t("marketplace.searchAction")}
          </Button>
        </form>

        {tabs.length ? (
          <nav aria-label={t("marketplace.category")} className="flex gap-5 overflow-x-auto border-t px-4 text-sm [scrollbar-width:none] sm:px-5 [&::-webkit-scrollbar]:hidden">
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
      </section>

      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-medium">{t("marketplace.resultsCount", { count: listings.length })}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {query ? t("marketplace.resultsFor", { query }) : wilaya ? <bdi>{wilayaName(wilaya, locale)}</bdi> : t("marketplace.allAlgeria")}
          </p>
        </div>
        {query ? <ButtonLink href={href({ q: null })} variant="ghost" size="sm">{t("marketplace.clearSearch")}</ButtonLink> : null}
      </div>

      {listings.length ? (
        <div className="overflow-hidden border-y bg-card sm:rounded-xl sm:border">
          <ul className="divide-y">
            {visibleListings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} locale={locale} t={t} countryCode={ctx.organization.countryCode} />
            ))}
          </ul>
          {remainingListings ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 px-4 py-3 sm:px-5">
              <p className="text-sm text-muted-foreground tabular-nums">
                {t("marketplace.showingCount", { shown: visibleListings.length, total: listings.length })}
              </p>
              <ButtonLink href={href({ limit: visibleLimit + DIRECTORY_PAGE_SIZE })} variant="outline" size="sm">
                {t("marketplace.showMore", { count: Math.min(DIRECTORY_PAGE_SIZE, remainingListings) })}
              </ButtonLink>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed bg-card px-4 py-8 text-center sm:px-6">
          <p className="font-medium">{query ? t("marketplace.emptySearch", { query }) : t("marketplace.empty")}</p>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{t(canPropose ? "marketplace.emptyHintPropose" : "marketplace.emptyHint")}</p>
          {query ? (
            <ButtonLink href={href({ q: null })} variant="outline" size="sm" className="mt-4">{t("marketplace.clearSearch")}</ButtonLink>
          ) : elsewhere.length || wilaya ? (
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

      <div className="mt-6 flex max-w-4xl gap-3 border-t pt-5 text-sm text-muted-foreground">
        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <p>{t("marketplace.explain")}</p>
      </div>
    </>
  );
}

const CATEGORY_ICONS: Record<DirectoryListing["category"], LucideIcon> = {
  nurse: HandHeartIcon,
  pharmacy: PillIcon,
  resident_doctor: StethoscopeIcon,
  care_assistant: HandHeartIcon,
  supplier: PackageOpenIcon,
  laboratory: FlaskConicalIcon,
  ambulance: AmbulanceIcon,
  equipment_technician: WrenchIcon,
  other: StethoscopeIcon,
};

function ListingCard({ listing, locale, t, countryCode }: {
  listing: DirectoryListing;
  locale: string;
  t: Awaited<ReturnType<typeof getTranslations>>;
  countryCode: string;
}) {
  const CategoryIcon = CATEGORY_ICONS[listing.category];
  const wilaya = wilayaName(listing.wilaya, locale);
  const address = [listing.address, listing.locality].filter(Boolean).join(" · ");
  const whatsapp = listing.whatsapp?.replace(/^\+/, "");
  return (
    <li className="grid min-w-0 gap-3 px-4 py-4 sm:grid-cols-[2.75rem_minmax(0,1fr)_auto] sm:gap-4 sm:px-5 sm:py-5">
      <div className="flex size-11 items-center justify-center rounded-lg border bg-muted/50 text-muted-foreground" aria-hidden>
        <CategoryIcon className="size-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{t(`marketplace.categories.${listing.category}`)}</p>
        <h3 className="mt-0.5 text-base font-medium"><bdi>{listing.name}</bdi></h3>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground/75">
            <MapPinIcon className="size-3.5 shrink-0 text-primary" aria-hidden />
            <bdi>{listing.wilaya} · {wilaya}</bdi>
          </span>
          {address ? <span dir="auto">{address}</span> : null}
        </div>
        {listing.description ? (
          <DirectoryDescription
            text={listing.description}
            moreLabel={t("marketplace.descriptionMore")}
            lessLabel={t("marketplace.descriptionLess")}
          />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:max-w-72 sm:justify-end sm:self-center">
        <ButtonLink href={`tel:${listing.phone}`} size="sm">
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
          <ButtonLink href={`mailto:${listing.email}`} size="icon-sm" variant="ghost" aria-label={t("marketplace.email")} title={t("marketplace.email")}>
            <MailIcon aria-hidden />
          </ButtonLink>
        ) : null}
        <a href={`tel:${listing.phone}`} className="w-full text-end text-xs font-medium text-muted-foreground tabular-nums hover:text-foreground">
          <bdi dir="ltr">{formatPhone(listing.phone, countryCode)}</bdi>
        </a>
      </div>
    </li>
  );
}

function normalizeSearch(value: string, locale: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase(locale);
}
