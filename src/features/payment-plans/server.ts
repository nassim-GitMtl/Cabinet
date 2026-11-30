import "server-only";

import { createHash } from "node:crypto";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { todayInZone } from "@/lib/dates";
import { FINANCING_LIMITS, financingRuleViolation, normalizeFinancingRules, type FinancingRules } from "@/lib/financing";
import { documentTranslation } from "@/features/printing/document-translations";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import {
  organizations,
  memberships,
  patientContacts,
  patients,
  paymentInstallmentCommitments,
  paymentScheduleAgreements,
  paymentScheduleInstallments,
  paymentSchedules,
  treatmentPlans,
  treatmentPlanVersions,
} from "@/server/db/schema";

export class PaymentScheduleError extends Error {
  constructor(public readonly code: "planUnavailable" | "invalidSchedule" | "cannotReplacePaid" | "cannotReplaceSigned" | "depositTooLow" | "tooLong" | "invalidRules" | "scheduleUnavailable" | "invalidAgreement" | "alreadySigned" | "installmentUnavailable" | "invalidCommitment" | "commitmentUnavailable") { super(code); }
}

export type InstallmentInput = { dueDate: string; amountMinor: number };
export type PaymentScheduleView = {
  id: string; planId: string; versionId: string; patientId: string; currency: string; totalMinor: number; createdAt: Date;
  installments: Array<{
    id: string; number: number; dueDate: string; amountMinor: number; paidMinor: number; remainingMinor: number;
    commitment: null | { id: string; promisedOn: string; amountMinor: number; note: string | null; createdAt: Date };
  }>;
};

// `where` is raw SQL on the `s` alias (Drizzle columns would print the unaliased table name).
const scheduleRows = async (tx: Tx, where: SQL) => {
  const rows = await tx.execute<{
    schedule_id: string; plan_id: string; version_id: string; patient_id: string; currency: string;
    total_minor: string; created_at: Date; installment_id: string; installment_number: number;
    due_date: string; amount_minor: string; paid_minor: string; commitment_id: string | null;
    promised_on: string | null; promised_amount_minor: string | null; commitment_note: string | null; commitment_created_at: Date | null;
  }>(sql`
    select s.id schedule_id, s.plan_id, s.version_id, s.patient_id, s.currency, s.total_minor::text,
           s.created_at, i.id installment_id, i.installment_number, i.due_date::text,
           i.amount_minor::text, c.id commitment_id, c.promised_on::text, c.amount_minor::text promised_amount_minor,
           c.note commitment_note, c.created_at commitment_created_at,
           coalesce((select sum(case when p.status = 'posted' then p.amount_minor
             - coalesce((select sum(r.amount_minor) from refunds r where r.payment_id = p.id), 0) else 0 end)
             from payment_installment_receipts x join payments p on p.id = x.payment_id
            where x.installment_id = i.id), 0)::text paid_minor
      from payment_schedules s join payment_schedule_installments i on i.schedule_id = s.id
      left join lateral (
        select pc.id, pc.promised_on, pc.amount_minor, pc.note, pc.created_at
          from payment_installment_commitments pc
         where pc.installment_id = i.id and pc.kind = 'promised'
           and not exists (select 1 from payment_installment_commitments next where next.supersedes_commitment_id = pc.id)
         limit 1
      ) c on true
     where ${where} and not exists (select 1 from payment_schedules n where n.supersedes_schedule_id = s.id)
     order by s.created_at desc, i.installment_number`);
  const grouped = new Map<string, PaymentScheduleView>();
  for (const row of rows) {
    const schedule = grouped.get(row.schedule_id) ?? {
      id: row.schedule_id, planId: row.plan_id, versionId: row.version_id, patientId: row.patient_id,
      currency: row.currency, totalMinor: Number(row.total_minor), createdAt: row.created_at, installments: [],
    };
    const paidMinor = Number(row.paid_minor);
    const amountMinor = Number(row.amount_minor);
    schedule.installments.push({ id: row.installment_id, number: row.installment_number, dueDate: row.due_date,
      amountMinor, paidMinor, remainingMinor: Math.max(0, amountMinor - paidMinor),
      commitment: row.commitment_id && row.promised_on && row.promised_amount_minor && row.commitment_created_at ? {
        id: row.commitment_id,
        promisedOn: row.promised_on,
        amountMinor: Number(row.promised_amount_minor),
        note: row.commitment_note,
        createdAt: row.commitment_created_at,
      } : null,
    });
    grouped.set(row.schedule_id, schedule);
  }
  return [...grouped.values()];
};

export async function createPaymentSchedule(ctx: ClinicContext, planId: string, installments: InstallmentInput[]) {
  requirePermission(ctx, "treatment_plan.manage");
  if (!installments.length || installments.length > 24 || installments.some((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x.dueDate) || !Number.isSafeInteger(x.amountMinor) || x.amountMinor <= 0)) {
    throw new PaymentScheduleError("invalidSchedule");
  }
  const sorted = [...installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (sorted.some((x, i) => i > 0 && x.dueDate <= sorted[i - 1]!.dueDate)) throw new PaymentScheduleError("invalidSchedule");
  return tenantTx(ctx, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`payment-schedule-plan:${planId}`}, 0))`);
    const [plan] = await tx.select({ patientId: treatmentPlans.patientId, status: treatmentPlans.status,
      currentVersion: treatmentPlans.currentVersion, versionId: treatmentPlanVersions.id,
      currency: treatmentPlanVersions.currency, totalMinor: treatmentPlanVersions.totalMinor })
      .from(treatmentPlans).innerJoin(treatmentPlanVersions, and(eq(treatmentPlanVersions.planId, treatmentPlans.id), eq(treatmentPlanVersions.versionNumber, treatmentPlans.currentVersion)))
      .where(eq(treatmentPlans.id, planId)).for("update", { of: treatmentPlans }).limit(1);
    if (!plan || !["accepted", "completed"].includes(plan.status)) throw new PaymentScheduleError("planUnavailable");
    if (sorted.reduce((sum, x) => sum + x.amountMinor, 0) !== plan.totalMinor) throw new PaymentScheduleError("invalidSchedule");
    // The clinic's own financing rules, read now: minimum deposit and longest duration (a single payment is always allowed).
    const [org] = await tx.select({ settings: organizations.settings }).from(organizations).where(eq(organizations.id, ctx.organizationId)).limit(1);
    const rules = normalizeFinancingRules(org?.settings.financing);
    const violation = financingRuleViolation(sorted, plan.totalMinor, rules, todayInZone(ctx.organization.timezone));
    if (violation) throw new PaymentScheduleError(violation);
    const [current] = await tx.select({ id: paymentSchedules.id }).from(paymentSchedules)
      .where(and(eq(paymentSchedules.planId, planId), sql`not exists (select 1 from payment_schedules n where n.supersedes_schedule_id = ${paymentSchedules.id})`))
      .orderBy(desc(paymentSchedules.createdAt)).limit(1);
    if (current) {
      const [used] = await tx.execute<{ used: boolean; signed: boolean }>(sql`
        select exists(select 1 from payment_installment_receipts where schedule_id = ${current.id}) used,
               exists(select 1 from payment_schedule_agreements where schedule_id = ${current.id}) signed`);
      if (used?.used) throw new PaymentScheduleError("cannotReplacePaid");
      if (used?.signed) throw new PaymentScheduleError("cannotReplaceSigned");
    }
    const [schedule] = await tx.insert(paymentSchedules).values({
      organizationId: ctx.organizationId, patientId: plan.patientId, planId, versionId: plan.versionId,
      supersedesScheduleId: current?.id ?? null, currency: plan.currency, totalMinor: plan.totalMinor, createdByUserId: ctx.userId,
    }).returning({ id: paymentSchedules.id });
    await tx.insert(paymentScheduleInstallments).values(sorted.map((x, index) => ({
      organizationId: ctx.organizationId, scheduleId: schedule!.id, patientId: plan.patientId,
      installmentNumber: index + 1, dueDate: x.dueDate, amountMinor: x.amountMinor, createdByUserId: ctx.userId,
    })));
    await audit(tx, { organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
      action: current ? "payment_schedule.replaced" : "payment_schedule.created", entityType: "payment_schedule",
      entityId: schedule!.id, patientId: plan.patientId, metadata: { planId, versionId: plan.versionId, installmentCount: sorted.length } });
    return { id: schedule!.id, patientId: plan.patientId };
  });
}

export async function getPlanPaymentSchedule(ctx: ClinicContext, planId: string) {
  requirePermission(ctx, "treatment_plan.read");
  return tenantTx(ctx, async (tx) => (await scheduleRows(tx, sql`s.plan_id = ${planId}`))[0] ?? null);
}

export async function listPatientPaymentSchedules(ctx: ClinicContext, patientId: string) {
  requirePermission(ctx, "payment.read");
  return tenantTx(ctx, (tx) => scheduleRows(tx, sql`s.patient_id = ${patientId}`));
}

export type PaymentScheduleAgreementInput = {
  language: "fr" | "ar" | "bilingual";
  signerName: string;
  signerRelationship?: string | null;
  witnessName?: string | null;
};

const cleanOptional = (value: string | null | undefined) => value?.trim() || null;

export async function signPaymentScheduleAgreement(ctx: ClinicContext, scheduleId: string, input: PaymentScheduleAgreementInput) {
  requirePermission(ctx, "treatment_plan.manage");
  const signerName = input.signerName.trim();
  const signerRelationship = cleanOptional(input.signerRelationship);
  const witnessName = cleanOptional(input.witnessName);
  if (!(["fr", "ar", "bilingual"] as const).includes(input.language) || signerName.length < 2 || signerName.length > 200
    || (signerRelationship?.length ?? 0) > 200 || (witnessName?.length ?? 0) > 200) {
    throw new PaymentScheduleError("invalidAgreement");
  }
  return tenantTx(ctx, async (tx) => {
    let [schedule] = await tx.select().from(paymentSchedules).where(eq(paymentSchedules.id, scheduleId)).limit(1);
    if (!schedule) throw new PaymentScheduleError("scheduleUnavailable");
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`payment-schedule-plan:${schedule.planId}`}, 0))`);
    [schedule] = await tx.select().from(paymentSchedules).where(eq(paymentSchedules.id, scheduleId)).limit(1);
    if (!schedule) throw new PaymentScheduleError("scheduleUnavailable");
    const [superseding] = await tx.select({ id: paymentSchedules.id }).from(paymentSchedules)
      .where(eq(paymentSchedules.supersedesScheduleId, schedule.id)).limit(1);
    if (superseding) throw new PaymentScheduleError("scheduleUnavailable");
    const [existing] = await tx.select({ id: paymentScheduleAgreements.id }).from(paymentScheduleAgreements)
      .where(eq(paymentScheduleAgreements.scheduleId, schedule.id)).limit(1);
    if (existing) throw new PaymentScheduleError("alreadySigned");

    const [detail] = await tx.select({
      patientFirstName: patients.firstName,
      patientLastName: patients.lastName,
      recordedByName: memberships.displayName,
      planTitle: treatmentPlanVersions.title,
      versionNumber: treatmentPlanVersions.versionNumber,
    }).from(treatmentPlans)
      .innerJoin(treatmentPlanVersions, eq(treatmentPlanVersions.id, schedule.versionId))
      .innerJoin(patients, eq(patients.id, schedule.patientId))
      .innerJoin(memberships, and(eq(memberships.organizationId, schedule.organizationId), eq(memberships.userId, ctx.userId)))
      .where(and(eq(treatmentPlans.id, schedule.planId), eq(treatmentPlans.patientId, schedule.patientId)))
      .limit(1);
    const installments = await tx.select({
      number: paymentScheduleInstallments.installmentNumber,
      dueDate: paymentScheduleInstallments.dueDate,
      amountMinor: paymentScheduleInstallments.amountMinor,
    }).from(paymentScheduleInstallments)
      .where(eq(paymentScheduleInstallments.scheduleId, schedule.id))
      .orderBy(paymentScheduleInstallments.installmentNumber);
    if (!detail || !installments.length) throw new PaymentScheduleError("scheduleUnavailable");

    const snapshot = {
      clinicName: ctx.organization.name,
      patientName: `${detail.patientFirstName} ${detail.patientLastName}`.trim(),
      recordedByName: detail.recordedByName,
      planTitle: detail.planTitle,
      versionNumber: detail.versionNumber,
      currency: schedule.currency,
      totalMinor: schedule.totalMinor,
      installments,
    };
    const termsSnapshot = {
      fr: documentTranslation("fr", "paymentPlans.agreement.terms"),
      ar: documentTranslation("ar", "paymentPlans.agreement.terms"),
    };
    const signedAt = new Date();
    const evidenceHash = createHash("sha256").update(JSON.stringify({
      scheduleId: schedule.id, patientId: schedule.patientId, planId: schedule.planId, versionId: schedule.versionId,
      snapshot, termsSnapshot, language: input.language, signerName, signerRelationship, witnessName,
      recordedByUserId: ctx.userId, signedAt: signedAt.toISOString(),
    })).digest("hex");
    const [agreement] = await tx.insert(paymentScheduleAgreements).values({
      organizationId: ctx.organizationId,
      scheduleId: schedule.id,
      patientId: schedule.patientId,
      planId: schedule.planId,
      versionId: schedule.versionId,
      snapshot,
      termsSnapshot,
      language: input.language,
      signerName,
      signerRelationship,
      witnessName,
      evidenceHash,
      recordedByUserId: ctx.userId,
      signedAt,
    }).returning({ id: paymentScheduleAgreements.id });
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: "payment_schedule.agreement_signed",
      entityType: "payment_schedule_agreement",
      entityId: agreement!.id,
      patientId: schedule.patientId,
      metadata: { scheduleId: schedule.id, planId: schedule.planId, versionId: schedule.versionId, language: input.language, installmentCount: installments.length },
    });
    return agreement!.id;
  });
}

export async function getPaymentScheduleAgreement(ctx: ClinicContext, scheduleId: string) {
  requirePermission(ctx, "treatment_plan.read");
  return tenantTx(ctx, async (tx) => {
    const [agreement] = await tx.select().from(paymentScheduleAgreements)
      .where(eq(paymentScheduleAgreements.scheduleId, scheduleId)).limit(1);
    return agreement ?? null;
  });
}

export type PaymentInstallmentCommitmentInput = {
  promisedOn: string;
  amountMinor: number;
  channel: "whatsapp" | "sms" | "phone" | "in_person";
  note?: string | null;
};

const currentInstallmentCommitment = async (tx: Tx, installmentId: string) => {
  const [current] = await tx.select().from(paymentInstallmentCommitments)
    .where(and(
      eq(paymentInstallmentCommitments.installmentId, installmentId),
      sql`not exists (select 1 from payment_installment_commitments next where next.supersedes_commitment_id = ${paymentInstallmentCommitments.id})`,
    ))
    .orderBy(desc(paymentInstallmentCommitments.createdAt))
    .limit(1);
  return current ?? null;
};

/** Records the patient's administrative promise; it never records or implies a payment. */
export async function recordPaymentInstallmentCommitment(ctx: ClinicContext, installmentId: string, input: PaymentInstallmentCommitmentInput) {
  requirePermission(ctx, "patient.followup");
  requirePermission(ctx, "payment.read");
  const note = cleanOptional(input.note);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.promisedOn) || input.promisedOn < todayInZone(ctx.organization.timezone)
    || !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || (note?.length ?? 0) > 300) {
    throw new PaymentScheduleError("invalidCommitment");
  }
  if (!(["whatsapp", "sms", "phone", "in_person"] as const).includes(input.channel)) throw new PaymentScheduleError("invalidCommitment");
  return tenantTx(ctx, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`payment-installment-commitment:${installmentId}`}, 0))`);
    const [installment] = await tx.execute<{
      schedule_id: string; patient_id: string; amount_minor: string; paid_minor: string;
    }>(sql`
      select i.schedule_id, i.patient_id, i.amount_minor::text,
             coalesce((select sum(case when p.status = 'posted' then p.amount_minor
               - coalesce((select sum(r.amount_minor) from refunds r where r.payment_id = p.id), 0) else 0 end)
               from payment_installment_receipts x join payments p on p.id = x.payment_id
              where x.installment_id = i.id), 0)::text paid_minor
        from payment_schedule_installments i
        join payment_schedules s on s.id = i.schedule_id
       where i.id = ${installmentId}
         and not exists (select 1 from payment_schedules n where n.supersedes_schedule_id = s.id)
       limit 1`);
    if (!installment) throw new PaymentScheduleError("installmentUnavailable");
    const remainingMinor = Math.max(0, Number(installment.amount_minor) - Number(installment.paid_minor));
    if (remainingMinor === 0 || input.amountMinor > remainingMinor) throw new PaymentScheduleError("invalidCommitment");
    const current = await currentInstallmentCommitment(tx, installmentId);
    const [commitment] = await tx.insert(paymentInstallmentCommitments).values({
      organizationId: ctx.organizationId,
      scheduleId: installment.schedule_id,
      installmentId,
      patientId: installment.patient_id,
      kind: "promised",
      promisedOn: input.promisedOn,
      amountMinor: input.amountMinor,
      note,
      supersedesCommitmentId: current?.id ?? null,
      createdByUserId: ctx.userId,
    }).returning({ id: paymentInstallmentCommitments.id });
    const [contact] = await tx.insert(patientContacts).values({
      organizationId: ctx.organizationId,
      patientId: installment.patient_id,
      reason: "installment_due",
      channel: input.channel,
      outcome: "reached",
      appointmentId: null,
      treatmentPlanId: null,
      visitDate: null,
      installmentId,
      note,
      createdByUserId: ctx.userId,
    }).returning({ id: patientContacts.id });
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: current ? "payment_installment.commitment_replaced" : "payment_installment.commitment_recorded",
      entityType: "payment_installment_commitment",
      entityId: commitment!.id,
      patientId: installment.patient_id,
      metadata: { installmentId, scheduleId: installment.schedule_id, promisedOn: input.promisedOn, amountMinor: input.amountMinor },
    });
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: "patient.contact_logged",
      entityType: "patient_contact",
      entityId: contact!.id,
      patientId: installment.patient_id,
      metadata: { reason: "installment_due", channel: input.channel, outcome: "reached" },
    });
    return commitment!.id;
  });
}

/** Withdraws the current promise as a new immutable event with a mandatory administrative reason. */
export async function withdrawPaymentInstallmentCommitment(ctx: ClinicContext, commitmentId: string, reason: string) {
  requirePermission(ctx, "patient.followup");
  requirePermission(ctx, "payment.read");
  const note = reason.trim();
  if (note.length < 2 || note.length > 300) throw new PaymentScheduleError("invalidCommitment");
  return tenantTx(ctx, async (tx) => {
    const [requested] = await tx.select({ installmentId: paymentInstallmentCommitments.installmentId })
      .from(paymentInstallmentCommitments).where(eq(paymentInstallmentCommitments.id, commitmentId)).limit(1);
    if (!requested) throw new PaymentScheduleError("commitmentUnavailable");
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`payment-installment-commitment:${requested.installmentId}`}, 0))`);
    const current = await currentInstallmentCommitment(tx, requested.installmentId);
    if (!current || current.id !== commitmentId || current.kind !== "promised") throw new PaymentScheduleError("commitmentUnavailable");
    const [withdrawn] = await tx.insert(paymentInstallmentCommitments).values({
      organizationId: ctx.organizationId,
      scheduleId: current.scheduleId,
      installmentId: current.installmentId,
      patientId: current.patientId,
      kind: "withdrawn",
      promisedOn: null,
      amountMinor: null,
      note,
      supersedesCommitmentId: current.id,
      createdByUserId: ctx.userId,
    }).returning({ id: paymentInstallmentCommitments.id });
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: "payment_installment.commitment_withdrawn",
      entityType: "payment_installment_commitment",
      entityId: withdrawn!.id,
      patientId: current.patientId,
      metadata: { installmentId: current.installmentId, scheduleId: current.scheduleId },
    });
    return withdrawn!.id;
  });
}

/** The clinic's financing rules (defaults when never set). */
export const financingRules = (ctx: ClinicContext): FinancingRules => normalizeFinancingRules(ctx.organization.settings.financing);

export async function updateFinancingRules(ctx: ClinicContext, rules: FinancingRules) {
  requirePermission(ctx, "org.settings.manage");
  const { minDepositPercent, maxMonths } = rules;
  const within = (value: number, range: { min: number; max: number }) => Number.isInteger(value) && value >= range.min && value <= range.max;
  if (!within(minDepositPercent, FINANCING_LIMITS.minDepositPercent) || !within(maxMonths, FINANCING_LIMITS.maxMonths)) {
    throw new PaymentScheduleError("invalidRules");
  }
  return tenantTx(ctx, async (tx) => {
    await tx.update(organizations)
      .set({ settings: sql`${organizations.settings} || ${JSON.stringify({ financing: { minDepositPercent, maxMonths } })}::jsonb` })
      .where(eq(organizations.id, ctx.organizationId));
    await audit(tx, { organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
      action: "financing.rules_updated", entityType: "organization", entityId: ctx.organizationId, metadata: { minDepositPercent, maxMonths } });
  });
}
