"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { parseDateOnly } from "@/lib/dates";
import { parseMoneyInput } from "@/lib/money";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import {
  createPaymentSchedule,
  PaymentScheduleError,
  recordPaymentInstallmentCommitment,
  signPaymentScheduleAgreement,
  updateFinancingRules,
  withdrawPaymentInstallmentCommitment,
} from "./server";

export async function createPaymentScheduleAction(planId: string, patientId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const dates = formData.getAll("dueDate").map(String);
  const amounts = formData.getAll("amount").map(String);
  const installments = dates.map((dueDate, index) => ({ dueDate, amountMinor: parseMoneyInput(amounts[index] ?? "", ctx.organization.defaultCurrency) }));
  if (installments.length === 0 || installments.some((x) => !parseDateOnly(x.dueDate) || x.amountMinor === null || x.amountMinor <= 0)) {
    return { error: "paymentPlans.errors.invalidSchedule", values };
  }
  try {
    await createPaymentSchedule(ctx, planId, installments.map((x) => ({ dueDate: x.dueDate, amountMinor: x.amountMinor! })));
  } catch (error) {
    if (error instanceof ForbiddenError) return { error: "forbidden", values };
    if (error instanceof PaymentScheduleError) return { error: `paymentPlans.errors.${error.code}`, values };
    throw error;
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/treatment-plans/${planId}`);
  revalidatePath("/follow-ups");
  revalidatePath("/portal");
  return { ok: true };
}

export async function updateFinancingRulesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const minDepositPercent = Number(values.minDepositPercent);
  const maxMonths = Number(values.maxMonths);
  try {
    await updateFinancingRules(ctx, { minDepositPercent, maxMonths });
  } catch (error) {
    if (error instanceof ForbiddenError) return { error: "forbidden", values };
    if (error instanceof PaymentScheduleError) return { error: `paymentPlans.errors.${error.code}`, values };
    throw error;
  }
  revalidatePath("/settings/financing");
  return { ok: true };
}

export async function signPaymentScheduleAgreementAction(scheduleId: string, patientId: string, planId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const language = values.language;
  if (!["fr", "ar", "bilingual"].includes(language) || values.accepted !== "yes" || values.signerName.trim().length < 2) {
    return {
      error: "paymentPlans.errors.invalidAgreement",
      values,
      fieldErrors: values.accepted === "yes" ? undefined : { accepted: "paymentPlans.errors.acceptRequired" },
    };
  }
  try {
    await signPaymentScheduleAgreement(ctx, scheduleId, {
      language: language as "fr" | "ar" | "bilingual",
      signerName: values.signerName,
      signerRelationship: values.signerRelationship,
      witnessName: values.witnessName,
    });
  } catch (error) {
    if (error instanceof ForbiddenError) return { error: "forbidden", values };
    if (error instanceof PaymentScheduleError) return { error: `paymentPlans.errors.${error.code}`, values };
    throw error;
  }
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/treatment-plans/${planId}`);
  return { ok: true };
}

export async function recordPaymentInstallmentCommitmentAction(input: {
  installmentId: string;
  patientId: string;
  planId: string;
  promisedOn: string;
  amount: string;
  channel: string;
  note?: string;
}): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const promisedOn = parseDateOnly(input.promisedOn);
  const amountMinor = parseMoneyInput(input.amount, ctx.organization.defaultCurrency);
  if (!promisedOn || amountMinor === null || amountMinor <= 0) return { error: "paymentPlans.errors.invalidCommitment" };
  try {
    if (!["whatsapp", "sms", "phone", "in_person"].includes(input.channel)) return { error: "paymentPlans.errors.invalidCommitment" };
    await recordPaymentInstallmentCommitment(ctx, input.installmentId, {
      promisedOn,
      amountMinor,
      channel: input.channel as "whatsapp" | "sms" | "phone" | "in_person",
      note: input.note,
    });
  } catch (error) {
    if (error instanceof ForbiddenError) return { error: "forbidden" };
    if (error instanceof PaymentScheduleError) return { error: `paymentPlans.errors.${error.code}` };
    throw error;
  }
  revalidatePath("/follow-ups");
  revalidatePath(`/patients/${input.patientId}`);
  revalidatePath(`/patients/${input.patientId}/treatment-plans/${input.planId}`);
  return { ok: true };
}

export async function withdrawPaymentInstallmentCommitmentAction(input: {
  commitmentId: string;
  patientId: string;
  planId: string;
  reason: string;
}): Promise<ActionState> {
  const ctx = await requireClinicContext();
  if (input.reason.trim().length < 2) return { error: "paymentPlans.errors.invalidCommitment" };
  try {
    await withdrawPaymentInstallmentCommitment(ctx, input.commitmentId, input.reason);
  } catch (error) {
    if (error instanceof ForbiddenError) return { error: "forbidden" };
    if (error instanceof PaymentScheduleError) return { error: `paymentPlans.errors.${error.code}` };
    throw error;
  }
  revalidatePath("/follow-ups");
  revalidatePath(`/patients/${input.patientId}`);
  revalidatePath(`/patients/${input.patientId}/treatment-plans/${input.planId}`);
  return { ok: true };
}
