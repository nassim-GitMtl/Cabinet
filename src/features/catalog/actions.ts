"use server";

import { revalidatePath } from "next/cache";
import { fieldErrorsOf, formValues, type ActionState } from "@/lib/action-state";
import { parseMoneyInput } from "@/lib/money";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import { ConflictError } from "@/server/errors";
import {
  addMissingStarterCategories,
  CatalogItemUnavailableError,
  categoryInputSchema,
  createCategory,
  createService,
  DentalAnatomyError,
  DuplicateCodeError,
  getServiceWithHistory,
  serviceInputSchema,
  setServiceFavorite,
  setServiceActive,
  SpecialtyNotPractisedError,
  UnknownCategoryError,
  updateCategory,
  updateService,
} from "./server";

function parse(values: Record<string, string>, currency: string) {
  const priceMinor = parseMoneyInput(values.price ?? "", currency);
  const parsed = serviceInputSchema.safeParse({ ...values, priceMinor: priceMinor ?? -1, deductLabBeforeShare: values.deductLabBeforeShare === "on" });
  const fieldErrors = parsed.success ? {} : fieldErrorsOf(parsed.error);
  if (priceMinor === null || priceMinor < 0) {
    delete fieldErrors.priceMinor;
    fieldErrors.price = "invalidAmount";
  }
  return { parsed, fieldErrors };
}

function mapError(err: unknown, values: Record<string, string>): ActionState {
  if (err instanceof ForbiddenError) return { error: "forbidden", values };
  if (err instanceof ConflictError) return { error: "conflict", values };
  if (err instanceof DuplicateCodeError) return { fieldErrors: { code: "duplicateCode" }, values };
  if (err instanceof UnknownCategoryError) return { fieldErrors: { categoryId: "required" }, values };
  if (err instanceof DentalAnatomyError) return { fieldErrors: { anatomy: "dentalOnly" }, values };
  throw err;
}

export async function saveServiceAction(
  serviceId: string | null,
  version: number | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const { parsed, fieldErrors } = parse(values, ctx.organization.defaultCurrency);
  if (!parsed.success || Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    if (serviceId && version !== null) await updateService(ctx, serviceId, parsed.data, version);
    else await createService(ctx, parsed.data);
  } catch (err) {
    return mapError(err, values);
  }
  revalidatePath("/catalog");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function setServiceActiveAction(serviceId: string, active: boolean) {
  const ctx = await requireClinicContext();
  await setServiceActive(ctx, serviceId, active);
  revalidatePath("/catalog");
}

export async function priceHistoryAction(serviceId: string) {
  const ctx = await requireClinicContext();
  const data = await getServiceWithHistory(ctx, serviceId);
  return (
    data?.history.map((h) => ({
      id: h.id,
      priceMinor: h.priceMinor,
      currency: h.currency,
      effectiveFrom: h.effectiveFrom.toISOString(),
      reason: h.reason,
    })) ?? []
  );
}

export async function setServiceFavoriteAction(serviceId: string, favorite: boolean) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(serviceId)) {
    return false;
  }
  const ctx = await requireClinicContext();
  try {
    await setServiceFavorite(ctx, serviceId, favorite);
    return true;
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof CatalogItemUnavailableError) return false;
    throw error;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function saveCategoryAction(categoryId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (categoryId !== null && !UUID.test(categoryId)) return { error: "notFound" };
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = categoryInputSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error), values };
  try {
    if (categoryId) await updateCategory(ctx, categoryId, parsed.data);
    else await createCategory(ctx, parsed.data);
  } catch (err) {
    if (err instanceof SpecialtyNotPractisedError) return { fieldErrors: { specialty: "specialtyNotPractised" }, values };
    if (err instanceof DentalAnatomyError) return { fieldErrors: { specialty: "categoryHasDentalServices" }, values };
    if (err instanceof UnknownCategoryError) return { error: "notFound", values };
    return mapError(err, values);
  }
  revalidatePath("/catalog");
  return { ok: true };
}

export async function addStarterCategoriesAction(): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    await addMissingStarterCategories(ctx);
  } catch (err) {
    if (err instanceof ForbiddenError) return { error: "forbidden" };
    throw err;
  }
  revalidatePath("/catalog");
  return { ok: true };
}
