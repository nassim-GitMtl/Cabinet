"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { parseDateOnly } from "@/lib/dates";
import { parseMoneyInput } from "@/lib/money";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import { requirePlatformOperator } from "@/server/auth/platform";
import {
  adjustMarketplacePeriod, listMarketplaceHistory, MARKETPLACE_PAYMENT_METHODS, MarketplaceError, recordMarketplacePayment,
  saveMarketplaceListing, setMarketplaceStatus, submitListing, type ListingInput, type MarketplaceHistoryItem,
  type MarketplacePaymentMethod,
} from "./server";

/** Errors that belong to one field are shown under it; the rest above the form. */
const FIELD_ERRORS: Partial<Record<MarketplaceError["code"], [field: string, key: string]>> = {
  invalidCategory: ["category", "required"],
  nameRequired: ["name", "required"],
  invalidWilaya: ["wilaya", "required"],
  invalidPhone: ["phone", "invalidPhone"],
  invalidWhatsapp: ["whatsapp", "invalidPhone"],
  invalidEmail: ["email", "invalidEmail"],
  invalidFee: ["fee", "invalidAmount"],
};

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof MarketplaceError) {
    const field = FIELD_ERRORS[error.code];
    if (field) return { fieldErrors: { [field[0]]: field[1] }, values };
    return { error: `marketplace.errors.${error.code}`, values };
  }
  throw error;
}

const listingInput = (v: Record<string, string>): ListingInput => ({
  category: v.category ?? "", name: v.name ?? "", wilaya: v.wilaya ?? "", locality: v.locality || null,
  address: v.address || null, phone: v.phone ?? "", whatsapp: v.whatsapp || null, email: v.email || null,
  description: v.description || null,
});

function requiredFields(v: Record<string, string>) {
  const fieldErrors: Record<string, string> = {};
  for (const key of ["category", "name", "wilaya", "phone"] as const) if (!v[key]?.trim()) fieldErrors[key] = "required";
  return fieldErrors;
}

/** A clinic proposes a professional for the directory. */
export async function submitListingAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const fieldErrors = requiredFields(values);
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await submitListing(ctx, listingInput(values));
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath("/directory");
  return { ok: true };
}

// --- Platform operator -------------------------------------------------------------------------------------------

export async function saveMarketplaceListingAction(listingId: string | null, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  const fieldErrors = requiredFields(values);
  const currency = (values.currency || "DZD").trim().toUpperCase();
  const fee = values.fee?.trim() ? parseMoneyInput(values.fee, currency) : 0;
  if (fee === null || fee < 0) fieldErrors.fee = "invalidAmount";
  if (!/^[A-Z]{3}$/.test(currency)) fieldErrors.currency = "invalidCurrency";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await saveMarketplaceListing(ctx, listingId, { ...listingInput(values), monthlyFeeMinor: fee!, currency });
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath("/platform");
  return { ok: true };
}

export async function setMarketplaceStatusAction(
  listingId: string, status: "active" | "suspended" | "archived", _previous: ActionState, formData: FormData,
): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  if (status !== "active" && !values.reason?.trim()) return { fieldErrors: { reason: "required" }, values };
  try {
    await setMarketplaceStatus(ctx, listingId, status, values.reason || null);
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath("/platform");
  return { ok: true };
}

export async function recordMarketplacePaymentAction(listingId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  const currency = (values.currency || "DZD").trim().toUpperCase();
  const amountMinor = parseMoneyInput(values.amount ?? "", currency);
  const receivedOn = parseDateOnly(values.receivedOn ?? "");
  const startsOn = parseDateOnly(values.startsOn ?? "");
  const paidUntil = parseDateOnly(values.paidUntil ?? "");
  const method = values.method as MarketplacePaymentMethod;
  const fieldErrors: Record<string, string> = {};
  if (amountMinor === null || amountMinor <= 0) fieldErrors.amount = "invalidAmount";
  if (!/^[A-Z]{3}$/.test(currency)) fieldErrors.currency = "invalidCurrency";
  if (!MARKETPLACE_PAYMENT_METHODS.includes(method)) fieldErrors.method = "required";
  if (!receivedOn) fieldErrors.receivedOn = "invalidDate";
  if (!startsOn) fieldErrors.startsOn = "invalidDate";
  if (!paidUntil || (startsOn && paidUntil < startsOn)) fieldErrors.paidUntil = "invalidPeriod";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await recordMarketplacePayment(ctx, listingId, {
      amountMinor: amountMinor!, currency, method, reference: values.reference || null,
      receivedOn: receivedOn!, startsOn: startsOn!, paidUntil: paidUntil!, note: values.note || null,
    });
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath("/platform");
  return { ok: true };
}

export async function adjustMarketplacePeriodAction(listingId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  const paidUntil = values.paidUntil?.trim() ? parseDateOnly(values.paidUntil) : null;
  const fieldErrors: Record<string, string> = {};
  if (values.paidUntil?.trim() && !paidUntil) fieldErrors.paidUntil = "invalidDate";
  if (!values.reason?.trim()) fieldErrors.reason = "required";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await adjustMarketplacePeriod(ctx, listingId, paidUntil, values.reason!);
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath("/platform");
  return { ok: true };
}

/** Read on demand when the operator opens a listing's history. */
export async function marketplaceHistoryAction(listingId: string): Promise<MarketplaceHistoryItem[]> {
  const ctx = await requirePlatformOperator();
  return listMarketplaceHistory(ctx, listingId);
}
