"use client";

import { useEffect, useState } from "react";
import { BanknoteIcon, CalendarClockIcon, ContactIcon, HistoryIcon, PauseCircleIcon, PencilIcon, PlayCircleIcon, PlusIcon, ArchiveIcon, BadgeCheckIcon } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { FormError, SelectField, SubmitButton, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addDays, todayInZone } from "@/lib/dates";
import { formatMoney, minorToInput } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { wilayaName } from "@/lib/wilayas";
import {
  adjustMarketplacePeriodAction, marketplaceHistoryAction, recordMarketplacePaymentAction, saveMarketplaceListingAction,
  setMarketplaceStatusAction,
} from "../actions";
import type { MarketplaceHistoryItem, PlatformMarketplaceListing } from "../server";
import { ListingFields, useRefreshingAction } from "./listing-form";

const TIME_ZONE = "Africa/Algiers";
const FILTERS = ["pending", "visible", "unpaid", "inactive", "all"] as const;
type Filter = (typeof FILTERS)[number];
type DialogKind = "edit" | "verify" | "payment" | "period" | "suspended" | "archived" | "reactivate" | "history";
const METHODS = ["ccp", "baridimob", "bank_transfer", "cash", "other"] as const;

const matches = (filter: Filter, l: PlatformMarketplaceListing) =>
  filter === "all" ? true
    : filter === "pending" ? l.status === "pending"
      : filter === "visible" ? l.visible
        : filter === "unpaid" ? l.status === "active" && !l.visible
          : l.status === "suspended" || l.status === "archived";

/** Operator view of the professional directory: verify proposals, price, record payments, hide or retire listings. */
export function PlatformMarketplace({ listings, now }: { listings: PlatformMarketplaceListing[]; now: string }) {
  const t = useTranslations("marketplace.platform");
  const locale = useLocale();
  const today = todayInZone(TIME_ZONE, new Date(now));
  const soon = addDays(today, 7);
  const counts = Object.fromEntries(FILTERS.map((f) => [f, listings.filter((l) => matches(f, l)).length])) as Record<Filter, number>;
  const [filter, setFilter] = useState<Filter>(counts.pending ? "pending" : "all");
  const [adding, setAdding] = useState(false);
  const monthly = new Map<string, number>();
  for (const l of listings) if (l.visible) monthly.set(l.currency, (monthly.get(l.currency) ?? 0) + l.monthlyFeeMinor);
  const summary = [
    ["pending", String(counts.pending)],
    ["visible", String(counts.visible)],
    ["expiringSoon", String(listings.filter((l) => l.visible && l.paidUntil! <= soon).length)],
    ["monthly", monthly.size ? [...monthly].map(([c, v]) => formatMoney(v, c, locale)).join(" · ") : formatMoney(0, "DZD", locale)],
  ] as const;
  const shown = listings.filter((l) => matches(filter, l));

  return (
    <section aria-labelledby="directory-listings" className="mt-10">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="directory-listings" className="flex items-center gap-2 text-lg font-semibold"><ContactIcon className="size-5" aria-hidden />{t("title")}</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <Button onClick={() => setAdding(true)}><PlusIcon aria-hidden />{t("add")}</Button>
      </div>
      <dl className="mb-4 grid grid-cols-2 overflow-hidden rounded-xl border bg-card sm:grid-cols-4">
        {summary.map(([key, value], i) => (
          <div key={key} className={cn("p-3", i % 2 === 1 && "border-s", i >= 2 && "border-t sm:border-t-0", i > 0 && "sm:border-s")}>
            <dt className="text-xs text-muted-foreground">{t(`summary.${key}`)}</dt>
            <dd className={cn("mt-1 font-medium tabular-nums", key === "monthly" ? "text-lg" : "text-2xl")}><bdi dir="ltr">{value}</bdi></dd>
          </div>
        ))}
      </dl>
      <div role="tablist" aria-label={t("filterLabel")} className="mb-3 flex gap-6 overflow-x-auto border-b text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "shrink-0 border-b-2 px-0.5 py-3 font-medium transition-colors",
              filter === f ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            {t(`filters.${f}`)}<span className="ms-1.5 font-normal text-muted-foreground tabular-nums">{counts[f]}</span>
          </button>
        ))}
      </div>
      {shown.length ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {shown.map((listing) => <ListingRow key={listing.id} listing={listing} today={today} />)}
        </ul>
      ) : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("empty")}</p>}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{t("add")}</DialogTitle><DialogDescription>{t("addHint")}</DialogDescription></DialogHeader>
          {adding ? <EditForm listing={null} close={() => setAdding(false)} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ListingRow({ listing, today }: { listing: PlatformMarketplaceListing; today: string }) {
  const t = useTranslations("marketplace");
  const tp = useTranslations("marketplace.platform");
  const locale = useLocale();
  const format = useFormatter();
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const date = (value: string) => format.dateTime(new Date(`${value}T12:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const tone = listing.visible ? "bg-success" : listing.status === "pending" || listing.status === "suspended" ? "bg-warning" : "bg-muted-foreground/50";
  const state = listing.visible ? "visible" : listing.status;
  const where = [listing.locality, wilayaName(listing.wilaya, locale)].filter(Boolean).join(", ");
  const close = () => setDialog(null);
  return (
    <li className="grid gap-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium" dir="auto">{listing.name}</span>
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground"><span className={cn("size-2 rounded-full", tone)} aria-hidden />{tp(`rowState.${state}`)}</span>
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t(`categories.${listing.category}`)} · <bdi>{where}</bdi> · <bdi dir="ltr">{formatPhone(listing.phone)}</bdi>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {listing.submittedByClinic ? tp("submittedBy", { clinic: listing.submittedByClinic }) : tp("addedByPlatform")}
          {" · "}
          {listing.paidUntil
            ? listing.paidUntil >= today ? tp("paidThrough", { date: date(listing.paidUntil) }) : tp("expiredOn", { date: date(listing.paidUntil) })
            : tp("notPaid")}
        </p>
      </div>
      <div className="flex flex-col gap-2 lg:items-end">
        <p className="text-sm tabular-nums">
          {listing.monthlyFeeMinor ? <bdi dir="ltr">{tp("perMonth", { amount: formatMoney(listing.monthlyFeeMinor, listing.currency, locale) })}</bdi> : <span className="text-muted-foreground">{tp("noFee")}</span>}
        </p>
        <div className="flex flex-wrap gap-2 lg:justify-end">
          {listing.status === "pending" ? <Button size="sm" onClick={() => setDialog("verify")}><BadgeCheckIcon />{tp("actions.verify")}</Button> : null}
          {listing.status !== "archived" ? <Button size="sm" variant="outline" onClick={() => setDialog("payment")}><BanknoteIcon />{tp("actions.payment")}</Button> : null}
          <Button size="sm" variant="outline" onClick={() => setDialog("edit")}><PencilIcon />{tp("actions.edit")}</Button>
          {listing.status !== "archived" ? <Button size="sm" variant="outline" onClick={() => setDialog("period")}><CalendarClockIcon />{tp("actions.period")}</Button> : null}
          {listing.status === "suspended" || listing.status === "archived" ? <Button size="sm" variant="outline" onClick={() => setDialog("reactivate")}><PlayCircleIcon />{tp("actions.reactivate")}</Button> : null}
          {listing.status === "active" ? <Button size="sm" variant="outline" onClick={() => setDialog("suspended")}><PauseCircleIcon />{tp("actions.suspend")}</Button> : null}
          {listing.status !== "archived" ? <Button size="sm" variant="ghost" onClick={() => setDialog("archived")}><ArchiveIcon />{tp("actions.archive")}</Button> : null}
          <Button size="sm" variant="ghost" onClick={() => setDialog("history")}><HistoryIcon />{tp("actions.history")}</Button>
        </div>
      </div>
      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          {dialog === "edit" ? <>
            <DialogHeader><DialogTitle>{tp("dialogs.editTitle", { name: listing.name })}</DialogTitle><DialogDescription className="sr-only">{tp("dialogs.editTitle", { name: listing.name })}</DialogDescription></DialogHeader>
            <EditForm listing={listing} close={close} />
          </> : null}
          {dialog === "verify" || dialog === "reactivate" || dialog === "suspended" || dialog === "archived" ? <>
            <DialogHeader>
              <DialogTitle>{tp(`dialogs.${dialog}.title`, { name: listing.name })}</DialogTitle>
              <DialogDescription>{tp(`dialogs.${dialog}.hint`)}</DialogDescription>
            </DialogHeader>
            <StatusForm listing={listing} kind={dialog} close={close} />
          </> : null}
          {dialog === "payment" ? <>
            <DialogHeader><DialogTitle>{tp("actions.payment")}</DialogTitle><DialogDescription>{tp("dialogs.paymentHint", { name: listing.name })}</DialogDescription></DialogHeader>
            <PaymentForm listing={listing} today={today} close={close} />
          </> : null}
          {dialog === "period" ? <>
            <DialogHeader><DialogTitle>{tp("actions.period")}</DialogTitle><DialogDescription>{tp("dialogs.periodHint")}</DialogDescription></DialogHeader>
            <PeriodForm listing={listing} close={close} />
          </> : null}
          {dialog === "history" ? <>
            <DialogHeader><DialogTitle>{tp("dialogs.historyTitle", { name: listing.name })}</DialogTitle><DialogDescription className="sr-only">{tp("dialogs.historyTitle", { name: listing.name })}</DialogDescription></DialogHeader>
            <History listingId={listing.id} />
          </> : null}
        </DialogContent>
      </Dialog>
    </li>
  );
}

function useSaved(close: () => void) {
  const t = useTranslations("marketplace.platform");
  return () => { toast.success(t("saved")); close(); };
}

function EditForm({ listing, close }: { listing: PlatformMarketplaceListing | null; close: () => void }) {
  const t = useTranslations("marketplace.platform");
  const [state, action] = useRefreshingAction(saveMarketplaceListingAction.bind(null, listing?.id ?? null), useSaved(close));
  const v = state.values;
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <ListingFields state={state} listing={listing ?? undefined} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("fee")} name="fee" inputMode="decimal" dir="ltr" defaultValue={v?.fee ?? (listing ? minorToInput(listing.monthlyFeeMinor, listing.currency) : "")} error={state.fieldErrors?.fee} />
        <TextField label={t("currency")} name="currency" dir="ltr" required defaultValue={v?.currency ?? listing?.currency ?? "DZD"} error={state.fieldErrors?.currency} />
      </div>
      <SubmitButton className="w-full">{listing ? t("save") : t("add")}</SubmitButton>
    </form>
  );
}

function StatusForm({ listing, kind, close }: { listing: PlatformMarketplaceListing; kind: "verify" | "reactivate" | "suspended" | "archived"; close: () => void }) {
  const t = useTranslations("marketplace.platform");
  const status = kind === "verify" || kind === "reactivate" ? "active" : kind;
  const [state, action] = useRefreshingAction(setMarketplaceStatusAction.bind(null, listing.id, status), useSaved(close));
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextField
        label={status === "active" ? t("note") : t("reason")}
        name="reason"
        required={status !== "active"}
        optionalLabel={status === "active"}
        defaultValue={state.values?.reason}
        error={state.fieldErrors?.reason}
        dir="auto"
      />
      <SubmitButton variant={kind === "archived" ? "destructive" : "default"} className="w-full">{t(`dialogs.${kind}.confirm`)}</SubmitButton>
    </form>
  );
}

function PaymentForm({ listing, today, close }: { listing: PlatformMarketplaceListing; today: string; close: () => void }) {
  const t = useTranslations("marketplace.platform");
  const tm = useTranslations("platform.subscription.methods");
  const [state, action] = useRefreshingAction(recordMarketplacePaymentAction.bind(null, listing.id), useSaved(close));
  const v = state.values;
  const startsOn = listing.paidUntil && listing.paidUntil >= today ? addDays(listing.paidUntil, 1) : today;
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormError error={state.error} /></div>
      <TextField label={t("amount")} name="amount" inputMode="decimal" dir="ltr" required defaultValue={v?.amount ?? (listing.monthlyFeeMinor ? minorToInput(listing.monthlyFeeMinor, listing.currency) : "")} error={state.fieldErrors?.amount} />
      <TextField label={t("currency")} name="currency" dir="ltr" required defaultValue={v?.currency ?? listing.currency} error={state.fieldErrors?.currency} />
      <SelectField label={t("method")} name="method" defaultValue={v?.method ?? "ccp"} options={METHODS.map((m) => ({ value: m, label: tm(m) }))} error={state.fieldErrors?.method} />
      <TextField label={t("receivedOn")} name="receivedOn" type="date" required defaultValue={v?.receivedOn ?? today} error={state.fieldErrors?.receivedOn} />
      <TextField label={t("startsOn")} name="startsOn" type="date" required defaultValue={v?.startsOn ?? startsOn} error={state.fieldErrors?.startsOn} />
      <TextField label={t("paidUntilLabel")} name="paidUntil" type="date" required defaultValue={v?.paidUntil ?? addDays(startsOn, 29)} error={state.fieldErrors?.paidUntil} />
      <TextField label={t("reference")} name="reference" dir="auto" maxLength={160} defaultValue={v?.reference} />
      <TextField label={t("note")} name="note" dir="auto" maxLength={1000} defaultValue={v?.note} />
      <SubmitButton className="sm:col-span-2">{t("savePayment")}</SubmitButton>
    </form>
  );
}

function PeriodForm({ listing, close }: { listing: PlatformMarketplaceListing; close: () => void }) {
  const t = useTranslations("marketplace.platform");
  const [state, action] = useRefreshingAction(adjustMarketplacePeriodAction.bind(null, listing.id), useSaved(close));
  return (
    <form action={action} className="space-y-4">
      <FormError error={state.error} />
      <TextField label={t("paidUntilLabel")} name="paidUntil" type="date" optionalLabel defaultValue={state.values?.paidUntil ?? listing.paidUntil ?? ""} error={state.fieldErrors?.paidUntil} />
      <TextField label={t("reason")} name="reason" required dir="auto" defaultValue={state.values?.reason} error={state.fieldErrors?.reason} />
      <SubmitButton className="w-full">{t("savePeriod")}</SubmitButton>
    </form>
  );
}

function History({ listingId }: { listingId: string }) {
  const t = useTranslations("marketplace.platform");
  const tm = useTranslations("platform.subscription.methods");
  const locale = useLocale();
  const format = useFormatter();
  const [items, setItems] = useState<MarketplaceHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    marketplaceHistoryAction(listingId).then((rows) => { if (live) setItems(rows); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [listingId]);
  const date = (value: string | null) => value ? format.dateTime(new Date(`${value}T12:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) : t("none");
  if (failed) return <p role="alert" className="text-sm text-destructive">{t("historyFailed")}</p>;
  if (!items) return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  if (!items.length) return <p className="text-sm text-muted-foreground">{t("historyEmpty")}</p>;
  return (
    <ol className="divide-y rounded-xl border">
      {items.map((event) => (
        <li key={event.id} className="p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="font-medium">
              {event.action === "status_changed" && event.previousStatus
                ? t("events.status_changed", { from: t(`status.${event.previousStatus}`), to: t(`status.${event.newStatus}`) })
                : t(`events.${event.action}`)}
            </p>
            <time className="shrink-0 text-xs tabular-nums text-muted-foreground">{format.dateTime(event.occurredAt, { dateStyle: "medium", timeStyle: "short" })}</time>
          </div>
          {event.payment ? (
            <p className="mt-1 text-sm">
              <bdi dir="ltr">{formatMoney(event.payment.amountMinor, event.payment.currency, locale)}</bdi> · {tm(event.payment.method)}
              {event.payment.reference ? <> · <bdi>{event.payment.reference}</bdi></> : null}
            </p>
          ) : null}
          {event.previousPaidUntil !== event.newPaidUntil ? (
            <p className="mt-1 text-sm text-muted-foreground">{t("periodChange", { from: date(event.previousPaidUntil), to: date(event.newPaidUntil) })}</p>
          ) : null}
          {event.reason ? <p className="mt-1 text-sm text-muted-foreground" dir="auto">{event.reason}</p> : null}
          <p className="mt-1 text-xs text-muted-foreground"><bdi>{event.actorName}</bdi></p>
        </li>
      ))}
    </ol>
  );
}
