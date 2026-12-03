"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { requirePlatformOperator } from "@/server/auth/platform";
import { DEFAULT_TRIAL_DAYS } from "@/lib/trial";
import { parseDateOnly } from "@/lib/dates";
import { parseMoneyInput } from "@/lib/money";
import { parseSubscriptionLimits } from "@/lib/subscription-limits";
import { addSubscriptionPlanVersion, adjustSubscriptionPeriod, assignSubscriptionPlan, convertPlatformClinicToPaid, createPlatformOwnerPasswordReset, createSubscriptionPlan, decideTrialExtensionRequest, extendPlatformTrial, PlatformError, provisionPlatformClinic, recordSubscriptionPayment, rewardReferrer, setAutoAcceptTrials, setPlatformClinicModules, setSubscriptionAccess, setSubscriptionPlanActive, setTrialRequestStatus, TRIAL_REQUEST_STATUSES, type TrialRequestStatus, setPlatformClinicSpecialties } from "./server";
import { parsePracticeSpecialties } from "@/lib/practice-specialties";

const fail = (error: unknown, values?: Record<string, string>): ActionState => {
  if (error instanceof PlatformError) return { error: `platform.errors.${error.code}`, values };
  throw error;
};

export async function provisionClinicAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  const required = ["clinicName", "ownerFullName", "email", "kind", "locale"] as const;
  const fieldErrors: Record<string, string> = Object.fromEntries(required.filter((key) => !values[key]?.trim()).map((key) => [key, "required"]));
  if (values.email && !/^\S+@\S+\.\S+$/.test(values.email)) fieldErrors.email = "invalidEmail";
  const paidStartsOn = values.plan === "paid" ? parseDateOnly(values.paidStartsOn ?? "") : null;
  const paidUntil = values.plan === "paid" ? parseDateOnly(values.paidUntil ?? "") : null;
  if (values.plan === "paid" && !paidStartsOn) fieldErrors.paidStartsOn = "invalidDate";
  if (values.plan === "paid" && (!paidUntil || (paidStartsOn && paidUntil < paidStartsOn))) fieldErrors.paidUntil = "invalidPeriod";
  // Echoed as one value so the form keeps the ticked specialties after an error.
  values.practiceSpecialties = parsePracticeSpecialties(formData.getAll("practiceSpecialties")).join(",");
  if (!values.practiceSpecialties) fieldErrors.practiceSpecialties = "specialtyRequired";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    const result = await provisionPlatformClinic(ctx, {
      clinicName: values.clinicName!, ownerFullName: values.ownerFullName!, email: values.email!,
      kind: values.kind as "solo" | "group" | "specialist" | "pediatric" | "multi_branch",
      locale: values.locale as "fr" | "en" | "ar", ownerIsDentist: values.ownerIsDentist === "on",
      modules: formData.getAll("modules").map(String),
      practiceSpecialties: formData.getAll("practiceSpecialties").map(String),
      trialDays: values.plan === "paid" ? null : Number(values.trialDays || DEFAULT_TRIAL_DAYS),
      paidStartsOn, paidUntil,
      requestId: values.requestId || null,
    });
    revalidatePath("/platform");
    return { ok: true, data: { activationPath: `/reset-password/${result.token}` } };
  } catch (error) {
    return fail(error, values);
  }
}

export async function updateClinicSpecialtiesAction(organizationId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const specialties = parsePracticeSpecialties(formData.getAll("practiceSpecialties"));
  if (!specialties.length) return { fieldErrors: { practiceSpecialties: "specialtyRequired" } };
  try {
    await setPlatformClinicSpecialties(ctx, organizationId, specialties);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function updateClinicModulesAction(organizationId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  try {
    await setPlatformClinicModules(ctx, organizationId, formData.getAll("modules").map(String));
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function createOwnerPasswordResetAction(organizationId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  try {
    const result = await createPlatformOwnerPasswordReset(ctx, organizationId, { resetMfa: formData.get("resetMfa") === "on" });
    return { ok: true, data: { path: `/reset-password/${result.token}`, expiresAt: result.expiresAt.toISOString() } };
  } catch (error) {
    return fail(error);
  }
}

function planInput(formData: FormData, values: Record<string, string>) {
  const currency = (values.currency || "DZD").trim().toUpperCase();
  const priceMinor = parseMoneyInput(values.price ?? "", currency);
  const billingPeriodMonths = Number(values.billingPeriodMonths);
  const limits = parseSubscriptionLimits(values);
  const fieldErrors: Record<string, string> = {};
  for (const key of ["nameFr", "nameEn", "nameAr", "reason"] as const) if (!values[key]?.trim()) fieldErrors[key] = "required";
  if (priceMinor === null || priceMinor < 0) fieldErrors.price = "invalidAmount";
  if (!/^[A-Z]{3}$/.test(currency)) fieldErrors.currency = "invalidCurrency";
  if (!Number.isInteger(billingPeriodMonths) || billingPeriodMonths < 1 || billingPeriodMonths > 36) fieldErrors.billingPeriodMonths = "invalid";
  if (!limits) fieldErrors.limits = "platform.errors.invalidLimits";
  return {
    fieldErrors,
    input: {
      names: { fr: values.nameFr ?? "", en: values.nameEn ?? "", ar: values.nameAr ?? "" },
      priceMinor: priceMinor ?? -1, currency, billingPeriodMonths,
      modules: formData.getAll("modules").map(String), limits: limits ?? {}, reason: values.reason ?? "",
    },
  };
}

export async function createSubscriptionPlanAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  if (!values.code?.trim()) return { fieldErrors: { code: "required" }, values };
  const parsed = planInput(formData, values);
  if (Object.keys(parsed.fieldErrors).length) return { fieldErrors: parsed.fieldErrors, values };
  try {
    await createSubscriptionPlan(ctx, values.code, parsed.input);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function addSubscriptionPlanVersionAction(planId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  const parsed = planInput(formData, values);
  if (Object.keys(parsed.fieldErrors).length) return { fieldErrors: parsed.fieldErrors, values };
  try {
    await addSubscriptionPlanVersion(ctx, planId, parsed.input);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function setSubscriptionPlanActiveAction(planId: string, active: boolean, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  if (!values.reason?.trim()) return { fieldErrors: { reason: "required" }, values };
  try {
    await setSubscriptionPlanActive(ctx, planId, active, values.reason);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function assignSubscriptionPlanAction(organizationId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  const limits = parseSubscriptionLimits(values);
  const fieldErrors: Record<string, string> = {};
  if (!values.planVersionId) fieldErrors.planVersionId = "required";
  if (!values.reason?.trim()) fieldErrors.reason = "required";
  if (!limits) fieldErrors.limits = "platform.errors.invalidLimits";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await assignSubscriptionPlan(ctx, organizationId, values.planVersionId!, limits!, values.reason!);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) { return fail(error, values); }
}

export async function extendTrialAction(organizationId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  try {
    await extendPlatformTrial(ctx, organizationId, Number(formData.get("days")));
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function convertToPaidAction(organizationId: string): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  try {
    await convertPlatformClinicToPaid(ctx, organizationId);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function recordSubscriptionPaymentAction(organizationId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  const currency = (values.currency || "DZD").trim().toUpperCase();
  const amountMinor = parseMoneyInput(values.amount ?? "", currency);
  const receivedOn = parseDateOnly(values.receivedOn ?? "");
  const startsOn = parseDateOnly(values.startsOn ?? "");
  const paidUntil = parseDateOnly(values.paidUntil ?? "");
  const fieldErrors: Record<string, string> = {};
  if (amountMinor === null || amountMinor <= 0) fieldErrors.amount = "invalidAmount";
  if (!/^[A-Z]{3}$/.test(currency)) fieldErrors.currency = "invalidCurrency";
  if (!receivedOn) fieldErrors.receivedOn = "invalidDate";
  if (!startsOn) fieldErrors.startsOn = "invalidDate";
  if (!paidUntil || (startsOn && paidUntil < startsOn)) fieldErrors.paidUntil = "invalidPeriod";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await recordSubscriptionPayment(ctx, organizationId, {
      amountMinor: amountMinor!, currency, method: values.method as "ccp" | "baridimob" | "bank_transfer" | "cash" | "other",
      reference: values.reference || null, receivedOn: receivedOn!, startsOn: startsOn!, paidUntil: paidUntil!, note: values.note || null,
    });
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error, values);
  }
}

export async function adjustSubscriptionPeriodAction(organizationId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  const startsOn = parseDateOnly(values.startsOn ?? "");
  const paidUntil = parseDateOnly(values.paidUntil ?? "");
  const fieldErrors: Record<string, string> = {};
  if (!startsOn) fieldErrors.startsOn = "invalidDate";
  if (!paidUntil || (startsOn && paidUntil < startsOn)) fieldErrors.paidUntil = "invalidPeriod";
  if (!values.reason?.trim()) fieldErrors.reason = "required";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await adjustSubscriptionPeriod(ctx, organizationId, { startsOn: startsOn!, paidUntil: paidUntil!, reason: values.reason! });
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error, values);
  }
}

export async function setSubscriptionAccessAction(organizationId: string, access: "active" | "suspended" | "revoked", _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  const values = formValues(formData);
  if (!values.reason?.trim()) return { fieldErrors: { reason: "required" }, values };
  try {
    await setSubscriptionAccess(ctx, organizationId, access, values.reason);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error, values);
  }
}

export async function setTrialRequestStatusAction(requestId: string, status: TrialRequestStatus): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  if (!TRIAL_REQUEST_STATUSES.includes(status)) return { error: "platform.errors.requestUnavailable" };
  try {
    await setTrialRequestStatus(ctx, requestId, status);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function rewardReferrerAction(referredOrganizationId: string): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  try {
    await rewardReferrer(ctx, referredOrganizationId);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function decideTrialExtensionAction(requestId: string, decision: "approved" | "declined"): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  try {
    await decideTrialExtensionRequest(ctx, requestId, decision);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function setAutoAcceptTrialsAction(enabled: boolean): Promise<ActionState> {
  const ctx = await requirePlatformOperator();
  if (typeof enabled !== "boolean") return { error: "platform.errors.clinicUnavailable" };
  try {
    await setAutoAcceptTrials(ctx, enabled);
    revalidatePath("/platform");
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}
