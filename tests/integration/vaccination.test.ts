import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getFollowUps, logPatientContact } from "@/features/follow-ups/server";
import { createPatient } from "@/features/patients/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import {
  correctVaccination,
  getVaccinationCard,
  getVaccinations,
  markVaccinationInError,
  recordVaccination,
  recordVaccinationReaction,
  vaccinators,
  type VaccinationInput,
} from "@/features/vaccination/server";
import { addDays, todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, vaccinationEvents } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Yanis", lastName: "Vaccin", firstNameAr: null, lastNameAr: null,
  sex: "male" as const, birthDate: "2025-03-02", birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function newPatient(ctx: ClinicContext, lastName: string) {
  const created = await createPatient(ctx, { ...patientInput, lastName }, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("patient fixture failed");
  return created.id;
}
async function setup(name: string) {
  const base = await makeClinic(name);
  // The owner is the clinic's practitioner: a real membership, the default vaccinator.
  const ctx: ClinicContext = { ...base, membershipId: (await getProcedureEntrySupport(base)).providers[0]!.id };
  return { ctx, patientId: await newPatient(ctx, "Vaccin"), today: todayInZone(ctx.organization.timezone) };
}
const asStaff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" as const });
const actions = (ctx: ClinicContext, patientId: string) => withDbContext({ organizationId: ctx.organizationId, actorType: "system" }, (tx) =>
  tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents)
    .where(and(eq(auditEvents.patientId, patientId), eq(auditEvents.organizationId, ctx.organizationId))));

const dose = (overrides: Partial<VaccinationInput> = {}): VaccinationInput => ({
  vaccineCode: "hepatitis_b", vaccineName: null, product: "Engerix B10", doseNumber: 1, booster: false, givenOn: null,
  origin: "this_clinic", administeredById: null, place: null, source: null, lot: "AHBVC123", expiresOn: null,
  route: "intramuscular", site: "left_thigh", nextDueOn: null, note: null, ...overrides,
});

describe("vaccination record", () => {
  it("records doses here and elsewhere, works out the next doses, and keeps every change as an event", async () => {
    const f = await setup("Cabinet Vaccins");
    const twoMonthsAgo = addDays(f.today, -60);
    // A dose copied from the booklet, given at a health centre, with a next dose the doctor set.
    const fromBooklet = await recordVaccination(f.ctx, f.patientId, dose({
      origin: "elsewhere", place: "PMI de Blida", source: "document", givenOn: addDays(f.today, -120), nextDueOn: twoMonthsAgo,
      administeredById: f.ctx.membershipId, // ignored for a dose given elsewhere
    }));
    // The second dose was given here two months ago: it answers the first dose's next date.
    const second = await recordVaccination(f.ctx, f.patientId, dose({ doseNumber: 2, givenOn: twoMonthsAgo, nextDueOn: addDays(f.today, 10), expiresOn: addDays(f.today, 200) }));
    // An oral vaccine: no injection site is kept.
    const oral = await recordVaccination(f.ctx, f.patientId, dose({ vaccineCode: "rotavirus", product: null, lot: null, doseNumber: 1, givenOn: twoMonthsAgo, route: "oral", site: "left_thigh", nextDueOn: addDays(f.today, -5) }));
    // A vaccine outside the list, named by the doctor.
    const other = await recordVaccination(f.ctx, f.patientId, dose({ vaccineCode: "other", vaccineName: "Fièvre Q", product: null, doseNumber: null, givenOn: f.today, route: null, site: null }));

    let record = await getVaccinations(f.ctx, f.patientId);
    // Newest first; on the same day, the last one recorded first.
    expect(record.doses.map((d) => d.vaccinationId)).toEqual([other, oral, second, fromBooklet]);
    const booklet = record.doses.find((d) => d.vaccinationId === fromBooklet)!;
    expect(booklet).toMatchObject({ origin: "elsewhere", administeredById: null, vaccinator: null, place: "PMI de Blida", source: "document" });
    expect(record.doses.find((d) => d.vaccinationId === second)).toMatchObject({ origin: "this_clinic", administeredById: f.ctx.membershipId });
    expect(record.doses.find((d) => d.vaccinationId === second)!.vaccinator).toBeTruthy();
    expect(record.doses.find((d) => d.vaccinationId === oral)).toMatchObject({ route: "oral", site: null });
    expect(record.doses.find((d) => d.vaccinationId === other)).toMatchObject({ vaccineCode: "other", vaccineName: "Fièvre Q", key: "other:fievre q" });
    // Hepatitis B: only dose 2's date counts; the rotavirus dose is late.
    expect(record.pending.map((p) => [p.vaccinationId, p.state])).toEqual([[oral, "late"], [second, "due_soon"]]);

    // Correction: a new event, the reaction already noted is kept; then a reaction, then an error.
    await recordVaccinationReaction(f.ctx, second, "Fièvre à 38,5 °C le soir, paracétamol");
    await correctVaccination(f.ctx, second, dose({ doseNumber: 2, givenOn: twoMonthsAgo, lot: "AHBVC124", nextDueOn: addDays(f.today, 120), origin: "elsewhere" }));
    record = await getVaccinations(f.ctx, f.patientId);
    const corrected = record.doses.find((d) => d.vaccinationId === second)!;
    expect(corrected).toMatchObject({ lot: "AHBVC124", origin: "this_clinic", reaction: "Fièvre à 38,5 °C le soir, paracétamol", corrected: true });
    expect(record.pending.find((p) => p.vaccinationId === second)!.state).toBe("planned");
    await markVaccinationInError(f.ctx, other, "Saisi sur le mauvais dossier");
    record = await getVaccinations(f.ctx, f.patientId);
    expect(record.doses.map((d) => d.vaccinationId)).not.toContain(other);
    await expect(correctVaccination(f.ctx, other, dose())).rejects.toMatchObject({ code: "recordClosed" });
    await expect(recordVaccinationReaction(f.ctx, second, "  ")).rejects.toMatchObject({ code: "reactionRequired" });
    await expect(markVaccinationInError(f.ctx, second, "")).rejects.toMatchObject({ code: "reasonRequired" });

    const events = await withDbContext(asStaff(f.ctx), (tx) => tx.select().from(vaccinationEvents).where(eq(vaccinationEvents.vaccinationId, second)));
    expect(events.map((e) => e.eventKind).sort()).toEqual(["corrected", "reaction", "recorded"]);

    // Append-only and checked by the database.
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.update(vaccinationEvents).set({ lot: "X" }).where(eq(vaccinationEvents.vaccinationId, second))), /permission denied/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.delete(vaccinationEvents).where(eq(vaccinationEvents.vaccinationId, second))), /permission denied/);
    const base = { organizationId: f.ctx.organizationId, patientId: f.patientId, vaccinationId: randomUUID(), eventKind: "recorded" as const, status: "given" as const, vaccineCode: "tetanus" as const, givenOn: f.today, createdByUserId: f.ctx.userId };
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(vaccinationEvents).values({ ...base, origin: "this_clinic" })), /vaccination_events_origin_ck/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(vaccinationEvents).values({ ...base, origin: "elsewhere", source: "patient", nextDueOn: f.today })), /vaccination_events_next_ck/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(vaccinationEvents).values({ ...base, origin: "elsewhere", source: "patient", vaccineCode: "other" })), /vaccination_events_name_ck/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(vaccinationEvents).values({ ...base, origin: "elsewhere", source: "patient", eventKind: "reaction" })), /vaccination_events_reaction_ck/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(vaccinationEvents).values({ ...base, origin: "elsewhere", source: "patient", route: "oral", site: "left_thigh" })), /vaccination_events_site_ck/);

    const logged = (await actions(f.ctx, f.patientId)).map((a) => a.action);
    expect(logged.filter((a) => a.startsWith("vaccination."))).toEqual(expect.arrayContaining([
      "vaccination.recorded", "vaccination.corrected", "vaccination.reaction_recorded", "vaccination.entered_in_error",
    ]));
    // No clinical text in the audit metadata.
    const metadata = JSON.stringify((await actions(f.ctx, f.patientId)).filter((a) => a.action.startsWith("vaccination.")).map((a) => a.metadata));
    expect(metadata).not.toMatch(/Fièvre|AHBVC|Blida|paracétamol/);

    const card = await getVaccinationCard(f.ctx, f.patientId);
    expect(card!.doses).toHaveLength(3);
    expect(card!.patient.lastName).toBe("Vaccin");
  });

  it("checks each dose before saving", async () => {
    const f = await setup("Cabinet Vaccins Règles");
    await expect(recordVaccination(f.ctx, f.patientId, dose({ givenOn: addDays(f.today, 1) }))).rejects.toMatchObject({ code: "futureDate" });
    await expect(recordVaccination(f.ctx, f.patientId, dose({ givenOn: f.today, nextDueOn: f.today }))).rejects.toMatchObject({ code: "nextBeforeGiven" });
    await expect(recordVaccination(f.ctx, f.patientId, dose({ vaccineCode: "other", vaccineName: " " }))).rejects.toMatchObject({ code: "vaccineNameRequired" });
    await expect(recordVaccination(f.ctx, f.patientId, dose({ vaccineCode: "smallpox" }))).rejects.toMatchObject({ code: "vaccineRequired" });
    await expect(recordVaccination(f.ctx, f.patientId, dose({ givenOn: f.today, doseNumber: 0 }))).rejects.toMatchObject({ code: "doseNumber" });
    await expect(recordVaccination(f.ctx, f.patientId, dose({ givenOn: "2026-02-30" }))).rejects.toMatchObject({ code: "invalidDate" });
    await expect(recordVaccination(f.ctx, f.patientId, dose())).rejects.toMatchObject({ code: "givenOnRequired" });
    await expect(recordVaccination(f.ctx, f.patientId, dose({ givenOn: f.today, origin: "elsewhere", source: null }))).rejects.toMatchObject({ code: "source" });
    await expect(recordVaccination(f.ctx, f.patientId, dose({ givenOn: f.today, administeredById: "not-an-id" }))).rejects.toMatchObject({ code: "vaccinatorUnavailable" });
    await expect(recordVaccination(f.ctx, f.patientId, dose({ givenOn: f.today, administeredById: randomUUID() }))).rejects.toMatchObject({ code: "vaccinatorUnavailable" });
    await expect(recordVaccination(f.ctx, "../x", dose({ givenOn: f.today }))).rejects.toMatchObject({ code: "patientUnavailable" });
    // The current member comes first in the vaccinator list and is the default.
    const members = await vaccinators(f.ctx);
    expect(members[0]!.id).toBe(f.ctx.membershipId);
    const id = await recordVaccination(f.ctx, f.patientId, dose({ givenOn: f.today }));
    expect((await getVaccinations(f.ctx, f.patientId)).doses.find((d) => d.vaccinationId === id)!.administeredById).toBe(f.ctx.membershipId);

    // Reading needs clinical.read; writing needs clinical.write.
    const reception = contextFor(f.ctx, "receptionist");
    await expect(getVaccinations(reception, f.patientId)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getVaccinationCard(reception, f.patientId)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordVaccination(reception, f.patientId, dose({ givenOn: f.today }))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordVaccination(contextFor(f.ctx, "accountant"), f.patientId, dose({ givenOn: f.today }))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("offers next doses as follow-ups without naming the vaccine", async () => {
    const f = await setup("Cabinet Vaccins Relances");
    const soon = await newPatient(f.ctx, "Bientot");
    const late = await newPatient(f.ctx, "Retard");
    const tooLate = await newPatient(f.ctx, "Oublie");
    const answered = await newPatient(f.ctx, "Fait");
    const far = await newPatient(f.ctx, "Loin");
    await recordVaccination(f.ctx, soon, dose({ givenOn: addDays(f.today, -30), nextDueOn: addDays(f.today, 5) }));
    await recordVaccination(f.ctx, late, dose({ givenOn: addDays(f.today, -60), nextDueOn: addDays(f.today, -20) }));
    await recordVaccination(f.ctx, tooLate, dose({ givenOn: addDays(f.today, -200), nextDueOn: addDays(f.today, -100) }));
    await recordVaccination(f.ctx, answered, dose({ givenOn: addDays(f.today, -60), nextDueOn: addDays(f.today, -2) }));
    await recordVaccination(f.ctx, answered, dose({ doseNumber: 2, givenOn: addDays(f.today, -1) }));
    await recordVaccination(f.ctx, far, dose({ givenOn: addDays(f.today, -1), nextDueOn: addDays(f.today, 40) }));

    const reception = contextFor(f.ctx, "receptionist");
    let lists = await getFollowUps(reception, { today: f.today, reminderDate: addDays(f.today, 1) });
    expect(lists.vaccinations.map((r) => r.patientId)).toEqual([late, soon]);
    expect(lists.vaccinations[0]).toMatchObject({ dueDate: addDays(f.today, -20), daysLate: 20 });
    expect(lists.vaccinations[1]).toMatchObject({ dueDate: addDays(f.today, 5), daysLate: 0 });
    // Only the date travels to the reminder list.
    expect(JSON.stringify(lists.vaccinations)).not.toMatch(/hepatitis|Engerix|AHBVC/);

    await logPatientContact(reception, { patientId: soon, reason: "vaccination_due", channel: "phone", outcome: "reached", appointmentId: null, treatmentPlanId: null, visitDate: null, installmentId: null, note: null });
    lists = await getFollowUps(reception, { today: f.today, reminderDate: addDays(f.today, 1) });
    expect(lists.vaccinations.map((r) => r.patientId)).toEqual([late]);
  });

  it("keeps vaccinations inside their clinic", async () => {
    const first = await setup("Cabinet Vaccins Un");
    const second = await setup("Cabinet Vaccins Deux");
    const id = await recordVaccination(first.ctx, first.patientId, dose({ givenOn: first.today }));
    await expect(getVaccinations(second.ctx, first.patientId)).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(recordVaccination(second.ctx, first.patientId, dose({ givenOn: second.today }))).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(correctVaccination(second.ctx, id, dose({ givenOn: second.today }))).rejects.toMatchObject({ code: "recordUnavailable" });
    await expect(recordVaccinationReaction(second.ctx, id, "Rougeur")).rejects.toMatchObject({ code: "recordUnavailable" });
    expect(await getVaccinationCard(second.ctx, first.patientId)).toBeNull();
    // The other clinic's member cannot be named as vaccinator, and the database refuses foreign rows.
    await expect(recordVaccination(second.ctx, second.patientId, dose({ givenOn: second.today, administeredById: first.ctx.membershipId }))).rejects.toMatchObject({ code: "vaccinatorUnavailable" });
    const base = { vaccinationId: randomUUID(), eventKind: "recorded" as const, status: "given" as const, vaccineCode: "tetanus" as const, givenOn: second.today, origin: "this_clinic" as const };
    await expectDbError(withDbContext(asStaff(second.ctx), (tx) => tx.insert(vaccinationEvents).values({
      ...base, organizationId: second.ctx.organizationId, patientId: first.patientId, administeredById: second.ctx.membershipId, createdByUserId: second.ctx.userId,
    })), /vaccination patient does not belong to organization/);
    await expectDbError(withDbContext(asStaff(second.ctx), (tx) => tx.insert(vaccinationEvents).values({
      ...base, organizationId: second.ctx.organizationId, patientId: second.patientId, administeredById: first.ctx.membershipId, createdByUserId: second.ctx.userId,
    })), /vaccinator does not belong to organization/);
    const [original] = await withDbContext(asStaff(first.ctx), (tx) => tx.select().from(vaccinationEvents).where(eq(vaccinationEvents.vaccinationId, id)));
    await expectDbError(withDbContext(asStaff(second.ctx), (tx) => tx.insert(vaccinationEvents).values({
      ...base, vaccinationId: id, supersedesId: original!.id, eventKind: "corrected", organizationId: second.ctx.organizationId, patientId: second.patientId,
      administeredById: second.ctx.membershipId, createdByUserId: second.ctx.userId,
    })), /superseded vaccination does not match|violates row-level security|foreign key/);
    // Row-level security hides the first clinic's doses from the second.
    const visible = await withDbContext(asStaff(second.ctx), (tx) => tx.select({ id: vaccinationEvents.id }).from(vaccinationEvents).where(eq(vaccinationEvents.vaccinationId, id)));
    expect(visible).toEqual([]);
  });
});
