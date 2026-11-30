import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { BillingError, recordPayment } from "@/features/billing/server";
import { getServicePickerData } from "@/features/catalog/server";
import { composeMessage, resolveTemplates } from "@/features/follow-ups/compose";
import { getFollowUps, getMessageContext, logPatientContact } from "@/features/follow-ups/server";
import { createPatient } from "@/features/patients/server";
import {
  createPaymentSchedule, getPaymentScheduleAgreement, getPlanPaymentSchedule, listPatientPaymentSchedules, PaymentScheduleError,
  recordPaymentInstallmentCommitment, signPaymentScheduleAgreement, updateFinancingRules, withdrawPaymentInstallmentCommitment,
} from "@/features/payment-plans/server";
import { createTreatmentPlan, decideTreatmentPlan, getTreatmentPlan, proposeTreatmentPlan } from "@/features/treatment-plans/server";
import { addDays, addMonths, todayInZone } from "@/lib/dates";
import { financingOptions } from "@/lib/financing";
import { summarizePaymentSchedule } from "@/lib/payment-schedule";
import { ForbiddenError } from "@/server/auth/context";
import { patientContacts, paymentInstallmentCommitments, paymentScheduleAgreements, paymentScheduleInstallments } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const blank = {
  firstNameAr: null, lastNameAr: null, sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: "0550 77 88 99", phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const, emergencyName: null, emergencyRelationship: null,
  emergencyPhone: null, referralSource: null, referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string, accept = true) {
  const ctx = await makeClinic(name);
  const created = await createPatient(ctx, { ...blank, firstName: "Salima", lastName: "Échéance" }, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("fixture");
  const service = (await getServicePickerData(ctx)).categories.flatMap((c) => c.services).find((s) => s.code === "CONS-01")!;
  const planId = await createTreatmentPlan(ctx, created.id, {
    title: "Plan Salima", notes: null, items: [{ serviceId: service.id, quantity: 3, toothNumber: null, surfaces: [], arch: null, quadrant: null }],
  });
  await proposeTreatmentPlan(ctx, planId, (await getTreatmentPlan(ctx, planId))!.version);
  if (accept) await decideTreatmentPlan(ctx, planId, { expectedVersion: (await getTreatmentPlan(ctx, planId))!.version, decision: "accepted", method: "verbal", note: null });
  const total = service.priceMinor * 3;
  const today = todayInZone(ctx.organization.timezone);
  const pay = (amountMinor: number, installmentId: string | null, allocateTo: "auto" | null = null) =>
    recordPayment(ctx, { patientId: created.id, amountMinor, method: "cash", receivedOn: today, idempotencyKey: randomUUID(), allocateTo, installmentId });
  return { ctx, patientId: created.id, planId, total, today, pay };
}

describe("payment schedules for accepted estimates", () => {
  it("applies the clinic's financing rules: minimum deposit and longest duration", async () => {
    const f = await setup("Cabinet Financement Règles");
    const rules = { minDepositPercent: 30, maxMonths: 6 };
    await expect(updateFinancingRules(contextFor(f.ctx, "receptionist"), rules)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateFinancingRules(f.ctx, { minDepositPercent: 95, maxMonths: 6 })).rejects.toMatchObject({ code: "invalidRules" });
    await updateFinancingRules(f.ctx, rules);

    const low = Math.floor(f.total / 5);
    await expect(createPaymentSchedule(f.ctx, f.planId, [{ dueDate: f.today, amountMinor: low }, { dueDate: addMonths(f.today, 1), amountMinor: f.total - low }]))
      .rejects.toMatchObject({ code: "depositTooLow" });
    const deposit = Math.ceil((f.total * 30) / 100);
    await expect(createPaymentSchedule(f.ctx, f.planId, [{ dueDate: f.today, amountMinor: deposit }, { dueDate: addMonths(f.today, 7), amountMinor: f.total - deposit }]))
      .rejects.toMatchObject({ code: "tooLong" });

    // Every offered option is accepted as offered, and paying in full stays possible at any date.
    const longest = financingOptions(f.total, f.ctx.organization.defaultCurrency, rules, f.today).at(-1)!;
    expect(longest.months).toBe(6);
    await createPaymentSchedule(f.ctx, f.planId, longest.installments);
    expect((await getPlanPaymentSchedule(f.ctx, f.planId))!.installments.map((x) => x.amountMinor)).toEqual(longest.installments.map((x) => x.amountMinor));
    await createPaymentSchedule(f.ctx, f.planId, [{ dueDate: addMonths(f.today, 9), amountMinor: f.total }]);
  });

  it("splits the exact accepted total, records receipts per installment and locks a schedule once paid", async () => {
    const f = await setup("Cabinet Échéancier A");
    const first = Math.floor(f.total / 2);
    const twoParts = [{ dueDate: f.today, amountMinor: first }, { dueDate: addDays(f.today, 30), amountMinor: f.total - first }];

    await expect(createPaymentSchedule(f.ctx, f.planId, [{ dueDate: f.today, amountMinor: f.total - 1 }])).rejects.toMatchObject({ code: "invalidSchedule" });
    await expect(createPaymentSchedule(f.ctx, f.planId, [{ dueDate: f.today, amountMinor: first }, { dueDate: f.today, amountMinor: f.total - first }]))
      .rejects.toMatchObject({ code: "invalidSchedule" });
    await expect(createPaymentSchedule(contextFor(f.ctx, "receptionist"), f.planId, twoParts)).rejects.toBeInstanceOf(ForbiddenError);

    // A schedule can be replaced while nothing has been received on it.
    await createPaymentSchedule(f.ctx, f.planId, [{ dueDate: f.today, amountMinor: f.total }]);
    await createPaymentSchedule(f.ctx, f.planId, twoParts);
    let schedule = (await getPlanPaymentSchedule(f.ctx, f.planId))!;
    expect(schedule.installments.map((i) => [i.number, i.amountMinor, i.paidMinor])).toEqual([[1, first, 0], [2, f.total - first, 0]]);

    // Receipts stay patient deposits classified against one installment, never above what is left.
    const one = schedule.installments[0]!;
    await expect(f.pay(first + 1, one.id)).rejects.toBeInstanceOf(BillingError);
    await expect(f.pay(first, one.id, "auto")).rejects.toBeInstanceOf(BillingError);
    await f.pay(first, one.id);
    schedule = (await getPlanPaymentSchedule(f.ctx, f.planId))!;
    expect(schedule.installments[0]).toMatchObject({ paidMinor: first, remainingMinor: 0 });
    expect((await listPatientPaymentSchedules(f.ctx, f.patientId))[0]!.id).toBe(schedule.id);

    await expect(createPaymentSchedule(f.ctx, f.planId, twoParts)).rejects.toMatchObject({ code: "cannotReplacePaid" });
    // The database keeps installments tied to the current schedule and their sum equal to its total.
    await expectDbError(withDbContext({ organizationId: f.ctx.organizationId, userId: f.ctx.userId, actorType: "staff" }, (tx) =>
      tx.insert(paymentScheduleInstallments).values({
        organizationId: f.ctx.organizationId, scheduleId: schedule.id, patientId: f.patientId, installmentNumber: 3,
        dueDate: addDays(f.today, 60), amountMinor: 100, createdByUserId: f.ctx.userId,
      })), /installment total must equal/);
  });

  it("only schedules accepted estimates of the same clinic", async () => {
    const proposed = await setup("Cabinet Échéancier B", false);
    await expect(createPaymentSchedule(proposed.ctx, proposed.planId, [{ dueDate: proposed.today, amountMinor: proposed.total }]))
      .rejects.toBeInstanceOf(PaymentScheduleError);
    const other = await setup("Cabinet Échéancier C");
    await expect(createPaymentSchedule(other.ctx, proposed.planId, [{ dueDate: other.today, amountMinor: proposed.total }]))
      .rejects.toMatchObject({ code: "planUnavailable" });
    expect(await getPlanPaymentSchedule(other.ctx, proposed.planId)).toBeNull();
  });

  it("freezes a signed financing agreement and isolates its evidence by clinic", async () => {
    const f = await setup("Cabinet Accord Financement");
    const first = Math.floor(f.total / 2);
    await createPaymentSchedule(f.ctx, f.planId, [
      { dueDate: f.today, amountMinor: first },
      { dueDate: addMonths(f.today, 1), amountMinor: f.total - first },
    ]);
    const schedule = (await getPlanPaymentSchedule(f.ctx, f.planId))!;
    await expect(signPaymentScheduleAgreement(contextFor(f.ctx, "receptionist"), schedule.id, { language: "fr", signerName: "Salima Échéance" }))
      .rejects.toBeInstanceOf(ForbiddenError);
    await expect(signPaymentScheduleAgreement(f.ctx, schedule.id, { language: "fr", signerName: " " }))
      .rejects.toMatchObject({ code: "invalidAgreement" });

    await signPaymentScheduleAgreement(f.ctx, schedule.id, {
      language: "bilingual", signerName: "Salima Échéance", signerRelationship: null, witnessName: "Nadia Témoin",
    });
    const agreement = (await getPaymentScheduleAgreement(f.ctx, schedule.id))!;
    expect(agreement).toMatchObject({
      scheduleId: schedule.id, patientId: f.patientId, planId: f.planId, language: "bilingual",
      signerName: "Salima Échéance", witnessName: "Nadia Témoin",
      snapshot: { clinicName: "Cabinet Accord Financement", patientName: "Salima Échéance", totalMinor: f.total },
    });
    expect(agreement.snapshot.installments).toEqual([
      { number: 1, dueDate: f.today, amountMinor: first },
      { number: 2, dueDate: addMonths(f.today, 1), amountMinor: f.total - first },
    ]);
    expect(agreement.evidenceHash).toMatch(/^[0-9a-f]{64}$/);
    await expect(signPaymentScheduleAgreement(f.ctx, schedule.id, { language: "fr", signerName: "Salima Échéance" }))
      .rejects.toMatchObject({ code: "alreadySigned" });
    await expect(createPaymentSchedule(f.ctx, f.planId, [{ dueDate: f.today, amountMinor: f.total }]))
      .rejects.toMatchObject({ code: "cannotReplaceSigned" });

    const other = await setup("Cabinet Accord Isolé");
    expect(await getPaymentScheduleAgreement(other.ctx, schedule.id)).toBeNull();
    await expect(signPaymentScheduleAgreement(other.ctx, schedule.id, { language: "fr", signerName: "Intrus" }))
      .rejects.toMatchObject({ code: "scheduleUnavailable" });
    await expectDbError(withDbContext({ organizationId: other.ctx.organizationId, userId: other.ctx.userId, actorType: "staff" }, (tx) =>
      tx.insert(paymentScheduleAgreements).values({
        organizationId: other.ctx.organizationId, scheduleId: schedule.id, patientId: f.patientId, planId: f.planId,
        versionId: schedule.versionId, snapshot: agreement.snapshot, termsSnapshot: agreement.termsSnapshot,
        language: "fr", signerName: "Intrus", signerRelationship: null, witnessName: null,
        evidenceHash: "a".repeat(64), recordedByUserId: other.ctx.userId, signedAt: new Date(),
      })), /schedule does not match/);
  });

  it("records, replaces and withdraws payment promises on a late installment, append-only and per clinic", async () => {
    const f = await setup("Cabinet Promesses");
    const first = Math.floor(f.total / 2);
    await createPaymentSchedule(f.ctx, f.planId, [
      { dueDate: addDays(f.today, -5), amountMinor: first }, { dueDate: addMonths(f.today, 1), amountMinor: f.total - first },
    ]);
    let schedule = (await getPlanPaymentSchedule(f.ctx, f.planId))!;
    expect(summarizePaymentSchedule(schedule.installments, f.today)).toMatchObject({ status: "overdue", overdueMinor: first, overdueCount: 1, oldestDaysOverdue: 5 });
    const late = schedule.installments[0]!;
    const promise = { promisedOn: addDays(f.today, 7), amountMinor: first, channel: "phone" as const, note: "Rappeler après 17 h" };

    // Validation and permissions: a past date or more than what is owed is refused; amounts need payment.read.
    await expect(recordPaymentInstallmentCommitment(f.ctx, late.id, { ...promise, promisedOn: addDays(f.today, -1) })).rejects.toMatchObject({ code: "invalidCommitment" });
    await expect(recordPaymentInstallmentCommitment(f.ctx, late.id, { ...promise, amountMinor: first + 1 })).rejects.toMatchObject({ code: "invalidCommitment" });
    await expect(recordPaymentInstallmentCommitment(contextFor(f.ctx, "assistant"), late.id, promise)).rejects.toBeInstanceOf(ForbiddenError);

    const firstPromise = await recordPaymentInstallmentCommitment(f.ctx, late.id, promise);
    schedule = (await getPlanPaymentSchedule(f.ctx, f.planId))!;
    expect(schedule.installments[0]!.commitment).toMatchObject({ id: firstPromise, promisedOn: promise.promisedOn, amountMinor: first });
    // The promise also logs the contact; money is still owed until a real receipt.
    const contacts = await withDbContext({ organizationId: f.ctx.organizationId, actorType: "system" }, (tx) =>
      tx.select().from(patientContacts).where(eq(patientContacts.installmentId, late.id)));
    expect(contacts).toMatchObject([{ reason: "installment_due", channel: "phone", outcome: "reached" }]);
    expect(schedule.installments[0]!.remainingMinor).toBe(first);

    // Once the promised date has passed unpaid, Relances lists it again as a promise not kept.
    const after = await getFollowUps(f.ctx, { today: addDays(f.today, 8), reminderDate: addDays(f.today, 8) });
    expect(after.installments.find((row) => row.installmentId === late.id)).toMatchObject({ commitment: { id: firstPromise, missed: true }, daysOverdue: 13 });

    // Replacing keeps the history; withdrawing needs a reason and only applies to the current promise.
    const replaced = await recordPaymentInstallmentCommitment(f.ctx, late.id, { ...promise, promisedOn: addDays(f.today, 10), amountMinor: 1000 });
    await expect(withdrawPaymentInstallmentCommitment(f.ctx, firstPromise, "Erreur de saisie")).rejects.toMatchObject({ code: "commitmentUnavailable" });
    await expect(withdrawPaymentInstallmentCommitment(f.ctx, replaced, " ")).rejects.toMatchObject({ code: "invalidCommitment" });
    await withdrawPaymentInstallmentCommitment(f.ctx, replaced, "Le patient a changé d'avis");
    expect((await getPlanPaymentSchedule(f.ctx, f.planId))!.installments[0]!.commitment).toBeNull();
    const events = await withDbContext({ organizationId: f.ctx.organizationId, actorType: "system" }, (tx) =>
      tx.select({ kind: paymentInstallmentCommitments.kind }).from(paymentInstallmentCommitments).where(eq(paymentInstallmentCommitments.installmentId, late.id)));
    expect(events.map((event) => event.kind).sort()).toEqual(["promised", "promised", "withdrawn"]);

    // Append-only for the application, and invisible to another clinic.
    const staffTx = <T>(ctx: typeof f.ctx, fn: Parameters<typeof withDbContext<T>>[1]) => withDbContext({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" }, fn);
    await expectDbError(staffTx(f.ctx, (tx) => tx.update(paymentInstallmentCommitments).set({ note: "x" }).where(eq(paymentInstallmentCommitments.id, firstPromise))), /permission denied/);
    await expectDbError(staffTx(f.ctx, (tx) => tx.delete(paymentInstallmentCommitments).where(eq(paymentInstallmentCommitments.id, firstPromise))), /permission denied/);
    const other = await makeClinic("Cabinet Promesses Autre");
    expect(await staffTx(other, (tx) => tx.select().from(paymentInstallmentCommitments))).toEqual([]);
    await expect(recordPaymentInstallmentCommitment(other, late.id, promise)).rejects.toMatchObject({ code: "installmentUnavailable" });
  });

  it("lists due and late installments in follow-ups with a ready reminder", async () => {
    const f = await setup("Cabinet Échéancier D");
    const first = Math.floor(f.total / 2);
    await createPaymentSchedule(f.ctx, f.planId, [
      { dueDate: addDays(f.today, 3), amountMinor: first }, { dueDate: addDays(f.today, 40), amountMinor: f.total - first },
    ]);
    let lists = await getFollowUps(f.ctx, { today: f.today, reminderDate: f.today });
    expect(lists.installments).toMatchObject([{ patientId: f.patientId, number: 1, remainingMinor: first, dueDate: addDays(f.today, 3) }]);
    const message = composeMessage(resolveTemplates(f.ctx), "installment_due", { ...lists.installments[0]!, date: lists.installments[0]!.dueDate, amount: "1 234,00 DA" }, {
      ...(await getMessageContext(f.ctx)), recallMonths: 6, bookingUrl: null,
    });
    expect(message).toContain("1 234,00 DA");

    // Amounts are financial: without payment.read the list stays empty.
    const followUpOnly = { ...contextFor(f.ctx, "receptionist"), permissions: ["patient.followup" as const] };
    expect((await getFollowUps(followUpOnly, { today: f.today, reminderDate: f.today })).installments).toEqual([]);

    await logPatientContact(f.ctx, {
      patientId: f.patientId, reason: "installment_due", channel: "whatsapp", outcome: "message_prepared",
      appointmentId: null, treatmentPlanId: null, installmentId: lists.installments[0]!.installmentId, note: null,
    });
    lists = await getFollowUps(f.ctx, { today: f.today, reminderDate: f.today });
    expect(lists.installments).toEqual([]);
  });
});
