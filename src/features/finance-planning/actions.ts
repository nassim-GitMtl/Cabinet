"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { parseDateOnly, todayInZone } from "@/lib/dates";
import { parseMoneyInput } from "@/lib/money";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import { EXPENSE_CATEGORIES, type ExpenseCategory, type PayMethod } from "@/features/cash/server";
import {
  createProfitDistribution,
  FinancePlanningError,
  recordDistributionPayment,
  reverseDistributionPayment,
  saveMonthlyBudget,
  saveProfitStructure,
} from "./server";

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof FinancePlanningError) return { error: `financePlanning.errors.${error.code}`, values };
  throw error;
}

function done(): ActionState {
  revalidatePath("/finance");
  revalidatePath("/settings/activity");
  return { ok: true };
}

function basisPoints(value: string | undefined) {
  if (!value || !/^\d{1,3}(?:[.,]\d{1,2})?$/.test(value.trim())) return null;
  const [whole, decimal = ""] = value.trim().replace(",", ".").split(".");
  const bp = Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
  return Number.isInteger(bp) && bp > 0 && bp <= 10_000 ? bp : null;
}

export async function saveBudgetAction(month: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const revenue = parseMoneyInput(values.revenue ?? "", ctx.organization.defaultCurrency);
  const expenseValues = {} as Record<ExpenseCategory, number>;
  const fieldErrors: Record<string, string> = {};
  if (revenue === null || revenue < 0) fieldErrors.revenue = "invalidAmount";
  for (const category of EXPENSE_CATEGORIES) {
    const amount = parseMoneyInput(values[`expense_${category}`] || "0", ctx.organization.defaultCurrency);
    if (amount === null || amount < 0) fieldErrors[`expense_${category}`] = "invalidAmount";
    else expenseValues[category] = amount;
  }
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await saveMonthlyBudget(ctx, { month, revenueTargetMinor: revenue!, expenses: expenseValues, note: values.note || null });
  } catch (error) { return fail(error, values); }
  return done();
}

export async function saveStructureAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const effectiveOn = parseDateOnly(values.effectiveOn ?? "");
  const holders = Array.from({ length: 8 }, (_, index) => {
    const name = values[`holder_${index}_name`]?.trim() ?? "";
    const shareBp = basisPoints(values[`holder_${index}_share`]);
    return { name, shareBp };
  }).filter((holder) => holder.name);
  const fieldErrors: Record<string, string> = {};
  if (!effectiveOn) fieldErrors.effectiveOn = "invalidDate";
  holders.forEach((holder, index) => { if (holder.shareBp === null) fieldErrors[`holder_${index}_share`] = "invalidAmount"; });
  if (!holders.length) fieldErrors.holder_0_name = "required";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await saveProfitStructure(ctx, { effectiveOn: effectiveOn!, holders: holders.map((h) => ({ name: h.name, shareBp: h.shareBp! })), note: values.note || null });
  } catch (error) { return fail(error, values); }
  return done();
}

export async function createDistributionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const amount = parseMoneyInput(values.amount ?? "", ctx.organization.defaultCurrency);
  const periodFrom = parseDateOnly(values.periodFrom ?? "");
  const periodTo = parseDateOnly(values.periodTo ?? "");
  const approvedOn = parseDateOnly(values.approvedOn ?? "");
  const fieldErrors: Record<string, string> = {};
  if (amount === null || amount <= 0) fieldErrors.amount = "invalidAmount";
  if (!periodFrom) fieldErrors.periodFrom = "invalidDate";
  if (!periodTo) fieldErrors.periodTo = "invalidDate";
  if (!approvedOn) fieldErrors.approvedOn = "invalidDate";
  if (!values.approvalReference?.trim()) fieldErrors.approvalReference = "required";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await createProfitDistribution(ctx, {
      periodFrom: periodFrom!, periodTo: periodTo!, approvedOn: approvedOn!, amountMinor: amount!,
      approvalReference: values.approvalReference!, note: values.note || null,
    });
  } catch (error) { return fail(error, values); }
  return done();
}

export async function payDistributionAction(allocationId: string, remainingMinor: number, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const amount = parseMoneyInput(values.amount ?? "", ctx.organization.defaultCurrency);
  const paidOn = parseDateOnly(values.paidOn ?? "");
  const method = (["bank_transfer", "cheque", "other"] as PayMethod[]).find((m) => m === values.method);
  const fieldErrors: Record<string, string> = {};
  if (amount === null || amount <= 0 || amount > remainingMinor) fieldErrors.amount = "invalidAmount";
  if (!paidOn || paidOn > todayInZone(ctx.organization.timezone)) fieldErrors.paidOn = "invalidDate";
  if (!method) fieldErrors.method = "required";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  try {
    await recordDistributionPayment(ctx, { allocationId, paidOn: paidOn!, amountMinor: amount!, method: method!, reference: values.reference || null });
  } catch (error) { return fail(error, values); }
  return done();
}

export async function reverseDistributionPaymentAction(paymentId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  if (!values.reason?.trim()) return { fieldErrors: { reason: "required" }, values };
  try { await reverseDistributionPayment(ctx, paymentId, values.reason); }
  catch (error) { return fail(error, values); }
  return done();
}
