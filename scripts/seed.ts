// Demo data: a FICTITIOUS clinic with fictitious patients and edge cases.
// Run with: npm run db:seed   (idempotent: skips if the demo owner exists)
// Never run against a production database.
import "dotenv/config";
import { sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { memberships, roles, users } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { hashPassword } from "@/server/auth/password";
import { registerClinic } from "@/server/services/onboarding";
import { addPatientAlert, createPatient } from "@/features/patients/server";
import type { PatientInput } from "@/features/patients/schemas";
import { randomUUID } from "node:crypto";
import { createAppointment, getAgendaSetup, setConfirmation, setVisitStatus, type VisitStatus } from "@/features/agenda/server";
import { createInvoiceFromProcedures, recordPayment } from "@/features/billing/server";
import { openCashSession } from "@/features/cash/server";
import { getServicePickerData } from "@/features/catalog/server";
import { createOdontogramFinding } from "@/specialties/dental/server/odontogram";
import { createPaymentSchedule, getPlanPaymentSchedule, updateFinancingRules } from "@/features/payment-plans/server";
import { getProcedureEntrySupport, recordPerformedProcedure } from "@/features/procedures/server";
import { createTreatmentPlan, decideTreatmentPlan, getTreatmentPlan, proposeTreatmentPlan } from "@/features/treatment-plans/server";
import type { ClinicContext } from "@/server/auth/context";
import { addDays, todayInZone } from "@/lib/dates";
import { financingOptions } from "@/lib/financing";
import { contextFromIds } from "./seed-context";

const DEMO_EMAIL = process.env.SEED_DEMO_EMAIL ?? "demo.owner@cabinet.test";
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "demo-cabinet-2026";

const blank: Omit<PatientInput, "firstName" | "lastName"> = {
  firstNameAr: null,
  lastNameAr: null,
  sex: undefined,
  birthDate: null,
  birthDatePrecision: "exact",
  phone: null,
  phoneAlt: null,
  email: null,
  addressLine: null,
  city: null,
  region: null,
  preferredLocale: "fr",
  emergencyName: null,
  emergencyRelationship: null,
  emergencyPhone: null,
  referralSource: null,
  referredBy: null,
  administrativeNotes: null,
  assignedProviderId: null,
};

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed in production");
  const existing = await db.execute(sql`select 1 from users where lower(email) = lower(${DEMO_EMAIL})`);
  if (existing.length) {
    await db.update(users).set({ platformRole: "operator" }).where(sql`lower(${users.email}) = lower(${DEMO_EMAIL})`);
    console.log(`Demo data already present (${DEMO_EMAIL}).`);
    return;
  }

  const { userId, organizationId } = await registerClinic({
    clinicName: "Cabinet Démo Les Oliviers (fictif)",
    kind: "group",
    ownerFullName: "Samira Haddad",
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    ownerIsDentist: true,
    locale: "fr",
  });
  await db.update(users).set({ platformRole: "operator" }).where(sql`${users.id} = ${userId}`);
  const ctx = await contextFromIds(userId, organizationId);

  // Extra staff: a receptionist and an accountant (same demo password).
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  await withDbContext({ organizationId, userId, actorType: "staff" }, async (tx) => {
    const roleRows = await tx.select({ id: roles.id, key: roles.key }).from(roles);
    const roleId = (key: string) => roleRows.find((r) => r.key === key)!.id;
    for (const [email, name, key] of [
      ["demo.reception@cabinet.test", "Karim Meziane", "receptionist"],
      ["demo.compta@cabinet.test", "Nadia Ferhat", "accountant"],
    ] as const) {
      const [u] = await tx.insert(users).values({ email, fullName: name, passwordHash }).returning({ id: users.id });
      await tx.insert(memberships).values({ organizationId, userId: u!.id, roleId: roleId(key), displayName: name });
    }
  });

  const patients: Array<Partial<PatientInput> & { firstName: string; lastName: string }> = [
    { firstName: "Yacine", lastName: "Benali", firstNameAr: "ياسين", lastNameAr: "بن علي", birthDate: "1988-03-14", phone: "0550 12 34 56", city: "Alger", sex: "male" },
    { firstName: "Lina", lastName: "Benali", birthDate: "2016-09-02", phone: "0550 12 34 56", city: "Alger", sex: "female", emergencyName: "Yacine Benali", emergencyRelationship: "Père", emergencyPhone: "0550 12 34 56", administrativeNotes: "Téléphone partagé avec le père (dossier séparé)." },
    { firstName: "Fatima Zohra", lastName: "Belkacem", firstNameAr: "فاطمة الزهراء", lastNameAr: "بلقاسم", birthDate: "1957-01-01", birthDatePrecision: "year", phone: "0661 98 76 54", preferredLocale: "ar", sex: "female" },
    { firstName: "Hélène", lastName: "Öztürk", birthDate: "1979-11-30", email: "helene.ozturk@example.test", phone: "+33 6 12 34 56 78", preferredLocale: "fr", sex: "female" },
    { firstName: "Mohamed", lastName: "Saïdi", birthDate: "1965-06-20", phone: "0770 11 22 33", city: "Oran", referralSource: "Bouche-à-oreille" },
    { firstName: "Amine", lastName: "Kaci", birthDate: "1995-12-05", phone: "0699 45 67 89", city: "Tizi Ouzou", sex: "male" },
    { firstName: "Sara", lastName: "Mansouri", birthDate: "2001-07-18", sex: "female" },
    { firstName: "Rachid", lastName: "Boudiaf", birthDate: "1950-01-01", birthDatePrecision: "estimated", phoneAlt: "021 23 45 67", sex: "male", administrativeNotes: "Pas de téléphone portable : appeler le fixe." },
    { firstName: "Nour", lastName: "Hamdi", firstNameAr: "نور", lastNameAr: "حمدي", birthDate: "2012-04-25", phone: "0555 00 11 22", preferredLocale: "ar" },
    { firstName: "John", lastName: "Carter", birthDate: "1983-02-11", phone: "+44 7700 900123", preferredLocale: "en", email: "j.carter@example.test" },
  ];

  const created: string[] = [];
  for (const p of patients) {
    const r = await createPatient(ctx, { ...blank, ...p }, { confirmNotDuplicate: true });
    if (r.status === "created") created.push(r.id);
  }
  await addPatientAlert(ctx, created[0]!, { kind: "allergy", severity: "critical", label: "Allergie à la pénicilline (déclarée par le patient)", details: null });
  await addPatientAlert(ctx, created[4]!, { kind: "medication", severity: "warning", label: "Sous anticoagulant (à confirmer par le praticien)", details: null });

  await seedDemoDay(ctx, created);

  console.log(`Seeded fictitious demo clinic "${ctx.organization.name}" with ${created.length} patients and a working day.`);
  console.log(`Sign in with ${DEMO_EMAIL} (password: SEED_DEMO_PASSWORD or the default in scripts/seed.ts).`);
}

/**
 * A fictitious working day, built through the product's own services (so every rule applies): today's appointments
 * in every state, past care with tooth findings, issued invoices with cash and card payments in an open cash day, an
 * accepted estimate on a payment plan with its deposit, a late installment and a proposed estimate to follow up.
 */
async function seedDemoDay(ctx: ClinicContext, p: string[]) {
  const today = todayInZone(ctx.organization.timezone);
  const agenda = await getAgendaSetup(ctx);
  const support = await getProcedureEntrySupport(ctx);
  const services = (await getServicePickerData(ctx)).categories.flatMap((c) => c.services);
  const service = (code: string) => services.find((x) => x.code === code)!;
  const providerId = support.providers[0]!.id;
  const branchId = support.branches[0]!.id;

  // Today's agenda (patients 0..8), each moved to its state through the real reception workflow.
  const FLOW: VisitStatus[] = ["arrived", "waiting", "in_treatment", "completed"];
  const day: Array<[number, string, number, VisitStatus | null, "confirmed" | "reschedule_requested" | null]> = [
    [0, "08:30", 30, "completed", "confirmed"], [1, "09:15", 45, "in_treatment", "confirmed"], [2, "10:00", 30, "waiting", "confirmed"],
    [3, "10:30", 30, "arrived", null], [4, "11:30", 30, null, "confirmed"], [5, "14:00", 60, null, "confirmed"],
    [6, "15:00", 30, null, "reschedule_requested"], [7, "15:30", 30, null, null], [8, "16:30", 30, null, null],
  ];
  for (const [patient, time, durationMin, visit, confirmation] of day) {
    const id = await createAppointment(ctx, {
      patientId: p[patient]!, providerId, chairId: agenda.chairs[0]?.id ?? null, appointmentTypeId: agenda.types[0]?.id ?? null,
      date: today, time, durationMin, notes: null, outsideHoursOverride: true,
    });
    if (confirmation) await setConfirmation(ctx, id, confirmation);
    if (visit) for (const step of FLOW.slice(0, FLOW.indexOf(visit) + 1)) await setVisitStatus(ctx, id, step);
  }

  // Past care with tooth findings (patient 0), then invoices: one paid in cash today, one partly paid by card.
  const care = async (patient: number, code: string, date: string, tooth: string | null = null, surfaces: string[] = []) =>
    (await recordPerformedProcedure(ctx, p[patient]!, {
      serviceId: service(code).id, branchId, performingProviderId: providerId, serviceDate: date, quantity: 1,
      unitPriceMinor: service(code).priceMinor, priceOverrideReason: null, toothNumber: tooth,
      surfaces: surfaces as never, arch: null, quadrant: null,
    })).id;
  const lastWeek = addDays(today, -7);
  const yacine = [await care(0, "CONS-01", lastWeek), await care(0, "RAD-01", lastWeek, "36"), await care(0, "REST-02", lastWeek, "36", ["occlusal", "distal"])];
  for (const [tooth, kind, surfaces] of [["46", "caries", ["occlusal"]], ["36", "existing_filling", ["occlusal", "distal"]], ["18", "missing", []], ["26", "root_canal", []]] as const) {
    await createOdontogramFinding(ctx, p[0]!, {
      toothNumber: tooth, kind, surfaces: [...surfaces], note: null, observedOn: lastWeek, providerId, treatmentPlanItemId: null, performedProcedureId: null,
    });
  }
  const helene = [await care(3, "PREV-01", addDays(today, -3)), await care(3, "PREV-02", addDays(today, -3))];
  await care(1, "CONS-04", today);
  await care(1, "PREV-03", today);
  await openCashSession(ctx, today, 500_000);
  const yacineInvoice = await createInvoiceFromProcedures(ctx, p[0]!, { procedureIds: yacine, issueNow: true });
  const heleneInvoice = await createInvoiceFromProcedures(ctx, p[3]!, { procedureIds: helene, issueNow: true });
  const yacineTotal = ["CONS-01", "RAD-01", "REST-02"].reduce((sum, code) => sum + service(code).priceMinor, 0);
  await recordPayment(ctx, { patientId: p[0]!, amountMinor: yacineTotal, method: "cash", receivedOn: today, idempotencyKey: randomUUID(), allocateTo: yacineInvoice });
  await recordPayment(ctx, { patientId: p[3]!, amountMinor: service("PREV-01").priceMinor, method: "card", receivedOn: today, idempotencyKey: randomUUID(), allocateTo: heleneInvoice });

  // Estimates: accepted with a payment plan and its deposit (patient 5), accepted with a late installment (patient 4),
  // proposed and waiting for the patient's answer (patient 9).
  await updateFinancingRules(ctx, { minDepositPercent: 30, maxMonths: 12 });
  const estimate = async (patient: number, title: string, items: Array<[string, string | null, ("maxillary" | "mandibular")?]>, accept: boolean) => {
    const planId = await createTreatmentPlan(ctx, p[patient]!, {
      title, notes: null,
      items: items.map(([code, tooth, arch]) => ({ serviceId: service(code).id, quantity: 1, toothNumber: tooth, surfaces: [], arch: arch ?? null, quadrant: null })),
    });
    await proposeTreatmentPlan(ctx, planId, (await getTreatmentPlan(ctx, planId))!.version);
    if (accept) await decideTreatmentPlan(ctx, planId, { expectedVersion: (await getTreatmentPlan(ctx, planId))!.version, decision: "accepted", method: "signed_in_clinic", note: null });
    return { planId, total: items.reduce((sum, [code]) => sum + service(code).priceMinor, 0) };
  };
  const crown = await estimate(5, "Dent 46 : traitement canalaire et couronne", [["ENDO-03", "46"], ["PROS-05", "46"], ["PROS-02", "46"]], true);
  const plan = financingOptions(crown.total, ctx.organization.defaultCurrency, { minDepositPercent: 30, maxMonths: 12 }, today).find((o) => o.months === 6)!;
  await createPaymentSchedule(ctx, crown.planId, plan.installments);
  const deposit = (await getPlanPaymentSchedule(ctx, crown.planId))!.installments[0]!;
  await recordPayment(ctx, { patientId: p[5]!, amountMinor: deposit.amountMinor, method: "card", receivedOn: today, idempotencyKey: randomUUID(), allocateTo: null, installmentId: deposit.id });
  const denture = await estimate(4, "Prothèse partielle amovible", [["PROS-06", null, "mandibular"]], true);
  const first = Math.ceil((denture.total * 0.4) / 100) * 100;
  const second = Math.floor((denture.total - first) / 2);
  await createPaymentSchedule(ctx, denture.planId, [
    { dueDate: addDays(today, -12), amountMinor: first }, { dueDate: addDays(today, 18), amountMinor: second },
    { dueDate: addDays(today, 48), amountMinor: denture.total - first - second },
  ]);
  await estimate(9, "Blanchiment et contrôle", [["ESTH-01", null], ["CONS-04", null]], false);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
