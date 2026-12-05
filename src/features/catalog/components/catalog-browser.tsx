"use client";

import { useActionState, useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { EyeOffIcon, HistoryIcon, ListPlusIcon, PencilIcon, PlusIcon, PowerIcon, SearchIcon } from "lucide-react";
import { FormError, SelectField, SubmitButton, TextField } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatDateTime } from "@/lib/dates";
import { formatMoney, minorToInput } from "@/lib/money";
import { allowsDentalAnatomy, PRACTICE_SPECIALTIES, type PracticeSpecialty } from "@/lib/practice-specialties";
import { cn } from "@/lib/utils";
import { INTL_LOCALE, isLocale } from "@/i18n/config";
import type { CatalogCategory, CatalogService, MissingStarterCategory } from "../server";
import { addStarterCategoriesAction, priceHistoryAction, saveCategoryAction, saveServiceAction, setServiceActiveAction } from "../actions";

type Props = {
  categories: CatalogCategory[];
  canManage: boolean;
  currency: string;
  currencySymbol: string;
  timeZone: string;
  /** Specialties the clinic practises. */
  clinicSpecialties: readonly PracticeSpecialty[];
  /** Starter categories of those specialties the clinic does not have yet (managers only). */
  missingStarter: MissingStarterCategory[];
};

type SpecialtyFilter = "all" | "shared" | PracticeSpecialty;

const UNITS = ["procedure", "tooth", "surface", "arch", "quadrant", "session", "item"] as const;
const ANATOMY = ["none", "tooth", "surface", "arch", "quadrant"] as const;
const NON_DENTAL_UNITS = ["procedure", "session", "item"] as const;

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export function CatalogBrowser({ categories, canManage, currency, currencySymbol, timeZone, clinicSpecialties, missingStarter }: Props) {
  const t = useTranslations("catalog");
  const specialtyName = useTranslations("specialties.names");
  const locale = useLocale();
  const intl = INTL_LOCALE[isLocale(locale) ? locale : "fr"];
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const [editing, setEditing] = useState<CatalogService | "new" | null>(null);
  const [historyFor, setHistoryFor] = useState<CatalogService | null>(null);
  const [editingCategory, setEditingCategory] = useState<CatalogCategory | "new" | null>(null);
  const [specialty, setSpecialty] = useState<SpecialtyFilter>("all");

  // The specialty dimension appears only when the catalogue really spans several specialties.
  const present = PRACTICE_SPECIALTIES.filter((key) => categories.some((category) => category.specialty === key));
  const hasShared = categories.some((category) => category.specialty === null);
  const multiSpecialty = clinicSpecialties.length > 1 || present.length > 1;
  const specialtyLabel = (key: PracticeSpecialty | null) => (key ? specialtyName(key) : t("sharedSpecialty"));

  const nameOf = (s: { name: CatalogService["name"] }) =>
    (s.name as Record<string, string | undefined>)[locale] || s.name.fr;

  const filtered = useMemo(() => {
    const q = fold(deferred.trim());
    const scoped =
      specialty === "all"
        ? categories
        : categories.filter((category) => (specialty === "shared" ? category.specialty === null : category.specialty === specialty));
    if (!q) return scoped;
    return scoped
      .map((c) => ({
        ...c,
        services: c.services.filter((s) =>
          fold(`${s.code} ${s.name.fr} ${s.name.en ?? ""} ${s.name.ar ?? ""}`).includes(q),
        ),
      }))
      .filter((c) => c.services.length > 0);
  }, [categories, deferred, specialty]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="ps-9"
          />
        </div>
        {multiSpecialty ? (
          <NativeSelect
            aria-label={t("specialtyFilter")}
            value={specialty}
            onChange={(event) => setSpecialty(event.target.value as SpecialtyFilter)}
            className="w-full sm:w-52"
          >
            <NativeSelectOption value="all">{t("allSpecialties")}</NativeSelectOption>
            {present.map((key) => (
              <NativeSelectOption key={key} value={key}>
                {specialtyName(key)}
              </NativeSelectOption>
            ))}
            {hasShared ? <NativeSelectOption value="shared">{t("sharedSpecialty")}</NativeSelectOption> : null}
          </NativeSelect>
        ) : null}
        {canManage ? (
          <div className="flex gap-2 sm:ms-auto">
            <Button variant="outline" onClick={() => setEditingCategory("new")}>
              <PlusIcon aria-hidden />
              {t("newCategory")}
            </Button>
            <Button onClick={() => setEditing("new")}>
              <PlusIcon aria-hidden />
              {t("newService")}
            </Button>
          </div>
        ) : null}
      </div>

      {canManage && missingStarter.length ? (
        <StarterNotice missing={missingStarter} specialtyLabel={specialtyLabel} nameOf={nameOf} />
      ) : null}

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : null}

      {filtered.map((cat) => (
        <section key={cat.id} aria-labelledby={`cat-${cat.id}`} className="overflow-hidden rounded-xl border bg-card">
          <div className="flex min-h-11 items-center gap-2 border-b bg-muted/50 py-1.5 ps-4 pe-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              <h2 id={`cat-${cat.id}`} className="text-sm font-semibold">
                <bdi>{nameOf(cat)}</bdi>
              </h2>
              {/* The specialty, unless the category is already named after it. */}
              {multiSpecialty && specialtyLabel(cat.specialty) !== nameOf(cat) ? (
                <span className="text-xs text-muted-foreground">{specialtyLabel(cat.specialty)}</span>
              ) : null}
            </div>
            {canManage ? (
              <Button variant="ghost" size="icon-sm" aria-label={t("editCategory")} title={t("editCategory")} onClick={() => setEditingCategory(cat)}>
                <PencilIcon aria-hidden />
              </Button>
            ) : null}
          </div>
          <ul className="divide-y">
            {cat.services.map((s) => (
              <li key={s.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3", !s.isActive && "opacity-60")}>
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">
                    {nameOf(s)}
                    {!s.isActive ? (
                      <Badge variant="secondary" className="ms-2">
                        <EyeOffIcon aria-hidden />
                        {t("inactive")}
                      </Badge>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <span className="tabular">{s.code}</span> · {t(`units.${s.pricingUnit as (typeof UNITS)[number]}`)} ·{" "}
                    {t("minutes", { n: s.defaultDurationMin })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {s.isDemoPrice ? (
                    <Badge variant="outline" className="border-warning/60 text-warning-foreground">
                      {t("demoBadge")}
                    </Badge>
                  ) : null}
                  <span className="min-w-28 text-end font-semibold tabular">{formatMoney(s.priceMinor, s.currency, intl, currencySymbol)}</span>
                  <Button variant="ghost" size="icon-sm" aria-label={t("priceHistory")} title={t("priceHistory")} onClick={() => setHistoryFor(s)}>
                    <HistoryIcon aria-hidden />
                  </Button>
                  {canManage ? (
                    <Button variant="ghost" size="icon-sm" aria-label={t("editTitle")} title={t("editTitle")} onClick={() => setEditing(s)}>
                      <PencilIcon aria-hidden />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {editing ? (
        <ServiceDialog
          key={editing === "new" ? "new" : `${editing.id}-${editing.version}`}
          service={editing === "new" ? null : editing}
          categories={categories}
          currency={currency}
          currencySymbol={currencySymbol}
          clinicSpecialties={clinicSpecialties}
          onClose={() => setEditing(null)}
          nameOf={nameOf}
        />
      ) : null}
      {editingCategory ? (
        <CategoryDialog
          category={editingCategory === "new" ? null : editingCategory}
          clinicSpecialties={clinicSpecialties}
          specialtyLabel={specialtyLabel}
          onClose={() => setEditingCategory(null)}
          nameOf={nameOf}
        />
      ) : null}
      {historyFor ? (
        <HistoryDialog service={historyFor} intl={intl} symbol={currencySymbol} timeZone={timeZone} onClose={() => setHistoryFor(null)} title={nameOf(historyFor)} />
      ) : null}
    </div>
  );
}

function ServiceDialog({
  service,
  categories,
  currency,
  currencySymbol,
  clinicSpecialties,
  onClose,
  nameOf,
}: {
  service: CatalogService | null;
  categories: CatalogCategory[];
  currency: string;
  currencySymbol: string;
  clinicSpecialties: readonly PracticeSpecialty[];
  onClose: () => void;
  nameOf: (s: { name: CatalogService["name"] }) => string;
}) {
  const t = useTranslations("catalog");
  const [state, action] = useActionState(async (prev: ActionState, formData: FormData) => {
    const result = await saveServiceAction(service?.id ?? null, service?.version ?? null, prev, formData);
    if (result.ok) onClose();
    return result;
  }, initialActionState);
  const [pending, startTransition] = useTransition();

  const d: Record<string, string> = state.values ?? {
    categoryId: service?.categoryId ?? categories[0]?.id ?? "",
    code: service?.code ?? "",
    nameFr: service?.name.fr ?? "",
    nameEn: service?.name.en ?? "",
    nameAr: service?.name.ar ?? "",
    pricingUnit: service?.pricingUnit ?? "procedure",
    anatomy: service?.anatomy ?? "none",
    defaultDurationMin: String(service?.defaultDurationMin ?? 30),
    price: service ? minorToInput(service.priceMinor, service.currency) : "",
    deductLabBeforeShare: service?.deductLabBeforeShare ? "on" : "",
  };
  const fe = state.fieldErrors ?? {};
  const [categoryId, setCategoryId] = useState(d.categoryId);
  const category = categories.find((c) => c.id === categoryId);
  // Per tooth, face, arch or quadrant only for dental categories.
  const dental = allowsDentalAnatomy(category?.specialty ?? null, clinicSpecialties);
  const units = dental ? UNITS : NON_DENTAL_UNITS;
  const unitDefault = (units as readonly string[]).includes(d.pricingUnit) ? d.pricingUnit : "procedure";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{service ? t("editTitle") : t("newService")}</DialogTitle>
          <DialogDescription>{service ? nameOf(service) : t("subtitle")}</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4" noValidate>
          <FormError error={state.error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label={t("fields.category")}
              name="categoryId"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              options={categories.map((c) => ({ value: c.id, label: nameOf(c) }))}
              error={fe.categoryId}
            />
            <TextField label={t("fields.code")} name="code" required defaultValue={d.code} error={fe.code} autoComplete="off" />
            <TextField label={t("fields.nameFr")} name="nameFr" required defaultValue={d.nameFr} error={fe.nameFr} fieldClassName="sm:col-span-2" autoComplete="off" />
            <TextField label={t("fields.nameEn")} name="nameEn" optionalLabel defaultValue={d.nameEn} autoComplete="off" />
            <TextField label={t("fields.nameAr")} name="nameAr" optionalLabel dir="rtl" lang="ar" defaultValue={d.nameAr} autoComplete="off" />
            <SelectField
              key={`unit-${dental}`}
              label={t("fields.unit")}
              name="pricingUnit"
              defaultValue={unitDefault}
              options={units.map((u) => ({ value: u, label: t(`units.${u}`) }))}
            />
            {dental ? (
              <SelectField
                label={t("fields.anatomy")}
                name="anatomy"
                defaultValue={d.anatomy}
                options={ANATOMY.map((a) => ({ value: a, label: t(`anatomy.${a}`) }))}
                error={fe.anatomy}
              />
            ) : (
              <input type="hidden" name="anatomy" value="none" />
            )}
            <TextField
              label={t("fields.duration")}
              name="defaultDurationMin"
              type="number"
              inputMode="numeric"
              min={0}
              max={600}
              defaultValue={d.defaultDurationMin}
              error={fe.defaultDurationMin}
            />
            <TextField
              label={t("fields.price", { currency: currencySymbol })}
              name="price"
              inputMode="decimal"
              required
              defaultValue={d.price}
              error={fe.price}
              autoComplete="off"
              className="tabular"
            />
            {service ? (
              <TextField
                label={t("fields.priceReason")}
                name="priceChangeReason"
                optionalLabel
                hint={t("fields.priceReasonHint")}
                fieldClassName="sm:col-span-2"
                defaultValue={d.priceChangeReason}
                autoComplete="off"
              />
            ) : null}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox name="deductLabBeforeShare" defaultChecked={d.deductLabBeforeShare === "on"} className="mt-0.5" />
            <span>
              {t("fields.deductLab")}
              <span className="block text-xs text-muted-foreground">{t("fields.deductLabHint")}</span>
            </span>
          </label>
          <input type="hidden" name="currency" value={currency} />
          <div className="flex flex-wrap justify-between gap-2">
            <SubmitButton>{service ? t("editTitle") : t("newService")}</SubmitButton>
            {service ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    await setServiceActiveAction(service.id, !service.isActive);
                    onClose();
                  })
                }
              >
                <PowerIcon aria-hidden />
                {service.isActive ? t("deactivate") : t("activate")}
              </Button>
            ) : null}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StarterNotice({
  missing,
  specialtyLabel,
  nameOf,
}: {
  missing: MissingStarterCategory[];
  specialtyLabel: (key: PracticeSpecialty | null) => string;
  nameOf: (s: { name: CatalogService["name"] }) => string;
}) {
  const t = useTranslations("catalog.starter");
  const [state, action] = useActionState(addStarterCategoriesAction, initialActionState);
  const count = missing.reduce((total, category) => total + category.services, 0);
  return (
    <section aria-labelledby="starter-title" className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <h2 id="starter-title" className="text-sm font-semibold">
          {t("title")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("body", { count })}
        </p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {missing.map((category) => (
            <li key={category.code}>
              <Badge variant="secondary" title={specialtyLabel(category.specialty)}>
                <bdi>{nameOf(category)}</bdi>
              </Badge>
            </li>
          ))}
        </ul>
        <FormError error={state.error} />
      </div>
      <form action={action}>
        <SubmitButton variant="outline">
          <ListPlusIcon aria-hidden />
          {t("add")}
        </SubmitButton>
      </form>
    </section>
  );
}

function CategoryDialog({
  category,
  clinicSpecialties,
  specialtyLabel,
  onClose,
  nameOf,
}: {
  category: CatalogCategory | null;
  clinicSpecialties: readonly PracticeSpecialty[];
  specialtyLabel: (key: PracticeSpecialty | null) => string;
  onClose: () => void;
  nameOf: (s: { name: CatalogService["name"] }) => string;
}) {
  const t = useTranslations("catalog");
  const [state, action] = useActionState(async (prev: ActionState, formData: FormData) => {
    const result = await saveCategoryAction(category?.id ?? null, prev, formData);
    if (result.ok) onClose();
    return result;
  }, initialActionState);
  const d: Record<string, string> = state.values ?? {
    code: category?.code ?? "",
    nameFr: category?.name.fr ?? "",
    nameEn: category?.name.en ?? "",
    nameAr: category?.name.ar ?? "",
    specialty: category ? category.specialty ?? "shared" : clinicSpecialties.length === 1 ? clinicSpecialties[0]! : "shared",
  };
  const fe = state.fieldErrors ?? {};
  // A category keeps a specialty the clinic has since stopped practising until someone moves it.
  const choices = PRACTICE_SPECIALTIES.filter((key) => clinicSpecialties.includes(key) || key === category?.specialty);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{category ? t("editCategory") : t("newCategory")}</DialogTitle>
          <DialogDescription>{category ? nameOf(category) : t("categoryDescription")}</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4" noValidate>
          <FormError error={state.error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t("fields.nameFr")} name="nameFr" required defaultValue={d.nameFr} error={fe.nameFr} autoComplete="off" />
            <TextField label={t("fields.code")} name="code" required defaultValue={d.code} error={fe.code} autoComplete="off" />
            <TextField label={t("fields.nameEn")} name="nameEn" optionalLabel defaultValue={d.nameEn} autoComplete="off" />
            <TextField label={t("fields.nameAr")} name="nameAr" optionalLabel dir="rtl" lang="ar" defaultValue={d.nameAr} autoComplete="off" />
            <SelectField
              label={t("fields.specialty")}
              name="specialty"
              defaultValue={d.specialty}
              options={[
                ...choices.map((key) => ({ value: key, label: specialtyLabel(key) })),
                { value: "shared", label: specialtyLabel(null) },
              ]}
              hint={t("fields.specialtyHint")}
              error={fe.specialty}
              fieldClassName="sm:col-span-2"
            />
          </div>
          <SubmitButton>{category ? t("editCategory") : t("newCategory")}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type HistoryRow = Awaited<ReturnType<typeof priceHistoryAction>>[number];

function HistoryDialog({
  service,
  intl,
  symbol,
  timeZone,
  title,
  onClose,
}: {
  service: CatalogService;
  intl: string;
  symbol: string;
  timeZone: string;
  title: string;
  onClose: () => void;
}) {
  const t = useTranslations();
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    priceHistoryAction(service.id).then((r) => !cancelled && setRows(r));
    return () => {
      cancelled = true;
    };
  }, [service.id]);
  const reasonLabel = (r: string | null) =>
    r === "starter_catalog_demo" ? t("catalog.demoBadge") : r === "created" ? t("common.create") : r;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("catalog.priceHistory")}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        {rows === null ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : (
          <ol className="divide-y rounded-lg border">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span>
                  <span className="block tabular">{formatDateTime(r.effectiveFrom, timeZone, intl)}</span>
                  {r.reason ? <span className="block text-xs text-muted-foreground">{reasonLabel(r.reason)}</span> : null}
                </span>
                <span className="font-semibold tabular">{formatMoney(r.priceMinor, r.currency, intl, symbol)}</span>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
