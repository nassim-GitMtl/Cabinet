import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createAppointment, getAgendaSetup } from "@/features/agenda/server";
import { recordVital } from "@/features/clinical-core/server";
import { createPatient, addPatientAlert } from "@/features/patients/server";
import {
  cancelPrescription,
  getPrescriptionForPrint,
  getPrescriptionSupport,
  issuePrescription,
  listFavourites,
  listPatientPrescriptions,
  saveFavourite,
  setFavouriteActive,
  verifyPrescription,
} from "@/features/prescriptions/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, encounters, prescriptionEvents, prescriptionItems, prescriptions, prescriptionTemplates } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Karim", lastName: "Ordo", firstNameAr: "كريم", lastNameAr: "أوردو",
  sex: "male" as const, birthDate: "1985-03-02", birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string, patient: Partial<typeof patientInput> = {}) {
  const base = await makeClinic(name);
  const created = await createPatient(base, { ...patientInput, ...patient }, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("patient fixture failed");
  const support = await getProcedureEntrySupport(base);
  // The owner is the clinic's practitioner: prescriptions are issued in the name of the signed-in membership.
  const ctx: ClinicContext = { ...base, membershipId: support.providers[0]!.id };
  return { ctx, patientId: created.id, today: todayInZone(ctx.organization.timezone) };
}

const asStaff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" as const });

const amoxicillin = { label: "Amoxicilline 1 g, comprimé", dose: "1 comprimé", frequencyCount: 2, frequencyUnit: "day", timing: "after_meal", durationValue: 7, durationUnit: "days", quantity: "1 boîte" };
const medicines = (extra: Partial<Parameters<typeof issuePrescription>[2]> = {}) => ({
  kind: "medication" as const,
  language: "fr" as const,
  lines: [amoxicillin, { label: "Paracétamol 1 g", frequencyUnit: "hours", frequencyCount: 6, asNeeded: true }],
  notes: "Boire beaucoup d’eau.",
  ...extra,
});

describe("prescriptions", () => {
  it("issues numbered, frozen prescriptions and checks them publicly without patient data", async () => {
    const f = await setup("Cabinet ordonnances");
    const year = f.today.slice(0, 4);
    const first = await issuePrescription(f.ctx, f.patientId, medicines());
    const second = await issuePrescription(f.ctx, f.patientId, { kind: "laboratory", language: "ar", lines: [{ label: "FNS", dose: "ignored" }, { label: "Glycémie à jeun" }] });
    expect(first.number).toBe(`RX-${year}-00001`);
    expect(second.number).toBe(`RX-${year}-00002`);

    const { doctor } = await getPrescriptionSupport(f.ctx, f.patientId);
    const list = await listPatientPrescriptions(f.ctx, f.patientId);
    const row = list.find((item) => item.id === first.id)!;
    expect(row).toMatchObject({ kind: "medication", language: "fr", doctor, authoredByMe: true, cancelled: false, notes: "Boire beaucoup d’eau.", warnings: [] });
    expect(row.items.map((item) => item.text)).toEqual([
      "Amoxicilline 1 g, comprimé\n1 comprimé, 2 fois par jour, après les repas, pendant 7 jours\nQuantité : 1 boîte",
      "Paracétamol 1 g\ntoutes les 6 heures, si besoin",
    ]);
    // A lab request keeps only the test names; the patient's Arabic name is printed on an Arabic prescription.
    const lab = await getPrescriptionForPrint(f.ctx, second.id);
    expect(lab!.items.map((item) => [item.label, item.dose, item.text])).toEqual([["FNS", null, "FNS"], ["Glycémie à jeun", null, "Glycémie à jeun"]]);
    expect(lab!.prescription.patient).toMatchObject({ name: "أوردو كريم", weightKg: null });
    expect(lab!.prescription.doctor.specialty).toBe("طب الأسنان");

    const [stored] = await withDbContext(asStaff(f.ctx), (tx) => tx.select().from(prescriptions).where(eq(prescriptions.id, first.id)));
    expect(stored!.patient).toMatchObject({ name: "ORDO Karim", age: expect.any(Number) });
    const check = await verifyPrescription(stored!.verificationToken);
    expect(check).toEqual({ clinicName: "Cabinet ordonnances", kind: "medication", number: first.number, issuedOn: f.today, doctor, cancelled: false });
    expect(JSON.stringify(check)).not.toMatch(/Karim|Ordo|Amoxicilline/);
    expect(await verifyPrescription("x".repeat(43))).toBeNull();
    expect(await verifyPrescription("short")).toBeNull();

    // Issued prescriptions and their lines are never rewritten or removed, and no line is added afterwards.
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.update(prescriptions).set({ notes: "Réécrit" }).where(eq(prescriptions.id, first.id))), /permission denied/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.delete(prescriptions).where(eq(prescriptions.id, first.id))), /permission denied/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.update(prescriptionItems).set({ text: "x" }).where(eq(prescriptionItems.prescriptionId, first.id))), /permission denied/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(prescriptionItems).values({
      organizationId: f.ctx.organizationId, prescriptionId: first.id, position: 3, label: "Ajout", text: "Ajout",
    })), /written with its prescription/);

    const issued = await withDbContext(asStaff(f.ctx), (tx) => tx.select().from(auditEvents).where(and(eq(auditEvents.action, "prescription.issued"), eq(auditEvents.entityId, first.id))));
    expect(issued[0]?.metadata).toEqual({ kind: "medication", number: first.number, lines: 2, warnings: [], renews: null });
    await expect(issuePrescription(f.ctx, f.patientId, { kind: "medication", language: "fr", lines: [] })).rejects.toMatchObject({ code: "linesRequired" });
  });

  it("keeps the notices seen when prescribing for a child with an allergy", async () => {
    const childBirth = `${Number(todayInZone("Africa/Algiers").slice(0, 4)) - 6}-01-15`;
    const f = await setup("Cabinet pédiatrie", { firstName: "Lina", sex: undefined, birthDate: childBirth });
    await addPatientAlert(f.ctx, f.patientId, { kind: "allergy", severity: "critical", label: "Pénicilline", details: "Urticaire" });
    const support = await getPrescriptionSupport(f.ctx, f.patientId);
    expect(support).toMatchObject({ doctor: expect.any(String), allergies: ["Pénicilline — Urticaire"], weighedOn: null, context: { age: expect.any(Number), weightKg: null, pregnancy: false } });

    const withoutWeight = await issuePrescription(f.ctx, f.patientId, medicines({ lines: [{ label: "Pénicilline V sirop" }] }));
    await recordVital(f.ctx, f.patientId, { kind: "weight", value: 21.5, secondaryValue: null, unit: "kg", method: null, observedAt: new Date(), providerId: f.ctx.membershipId });
    const withWeight = await issuePrescription(f.ctx, f.patientId, medicines({ lines: [{ label: "Paracétamol 250 mg sachet" }] }));

    const list = await listPatientPrescriptions(f.ctx, f.patientId);
    expect(list.find((row) => row.id === withoutWeight.id)!.warnings.map((w) => w.code)).toEqual(["allergy", "child", "noWeight"]);
    expect(list.find((row) => row.id === withWeight.id)!.warnings.map((w) => w.code)).toEqual(["child"]);
    const printed = await getPrescriptionForPrint(f.ctx, withWeight.id);
    expect(printed!.prescription.patient).toMatchObject({ weightKg: 21.5, weighedOn: f.today });
  });

  it("cancels and renews, keeping both in the register", async () => {
    const f = await setup("Cabinet renouvellement");
    const original = await issuePrescription(f.ctx, f.patientId, medicines());
    const renewal = await issuePrescription(f.ctx, f.patientId, medicines({ renewsId: original.id }));
    const list = await listPatientPrescriptions(f.ctx, f.patientId);
    expect(list.find((row) => row.id === renewal.id)).toMatchObject({ renewsNumber: original.number });
    expect((await getPrescriptionForPrint(f.ctx, renewal.id))!.renewsNumber).toBe(original.number);

    await expect(cancelPrescription(f.ctx, original.id, " ")).rejects.toMatchObject({ code: "reasonRequired" });
    await cancelPrescription(f.ctx, original.id, "Erreur de posologie");
    await expect(cancelPrescription(f.ctx, original.id, "Encore")).rejects.toMatchObject({ code: "alreadyCancelled" });
    expect((await listPatientPrescriptions(f.ctx, f.patientId)).find((row) => row.id === original.id)).toMatchObject({ cancelled: true, cancelReason: "Erreur de posologie" });
    const [stored] = await withDbContext(asStaff(f.ctx), (tx) => tx.select().from(prescriptions).where(eq(prescriptions.id, original.id)));
    expect(await verifyPrescription(stored!.verificationToken)).toMatchObject({ cancelled: true });
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.delete(prescriptionEvents).where(eq(prescriptionEvents.prescriptionId, original.id))), /permission denied/);

    // A colleague may not cancel someone else's prescription without the owner's rights.
    const colleague = { ...contextFor(f.ctx, "practitioner"), membershipId: f.ctx.membershipId, userId: crypto.randomUUID() };
    await expect(cancelPrescription(colleague, renewal.id, "Pas la mienne")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("keeps each practitioner's favourites, updates them by name and switches them off", async () => {
    const f = await setup("Cabinet favoris");
    const id = await saveFavourite(f.ctx, null, { name: "Angine de l’adulte", kind: "medication", lines: [amoxicillin], notes: null, isActive: true });
    const again = await saveFavourite(f.ctx, null, { name: "Angine de l’adulte", kind: "medication", lines: [amoxicillin, { label: "Paracétamol 1 g" }], notes: "Repos", isActive: true });
    expect(again).toBe(id);
    expect(await listFavourites(f.ctx)).toEqual([expect.objectContaining({ id, notes: "Repos", lines: [expect.objectContaining({ label: amoxicillin.label, frequencyCount: 2 }), expect.objectContaining({ label: "Paracétamol 1 g" })] })]);

    await setFavouriteActive(f.ctx, id, false);
    expect(await listFavourites(f.ctx)).toEqual([]);
    expect((await getPrescriptionSupport(f.ctx, f.patientId)).favourites).toEqual([]);
    expect(await listFavourites(f.ctx, { includeInactive: true })).toEqual([expect.objectContaining({ id, isActive: false })]);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.delete(prescriptionTemplates).where(eq(prescriptionTemplates.id, id))), /permission denied/);

    // Another member's favourites are not theirs to see or change.
    const other = { ...f.ctx, membershipId: contextFor(f.ctx, "owner").membershipId };
    await expect(setFavouriteActive(other, id, true)).rejects.toMatchObject({ code: "favouriteUnavailable" });
    await expect(listFavourites(other, { includeInactive: true })).resolves.toEqual([]);
    const audits = await withDbContext(asStaff(f.ctx), (tx) => tx.select().from(auditEvents).where(eq(auditEvents.entityId, id)));
    expect(audits.map((event) => event.action).sort()).toEqual(["prescription_template.created", "prescription_template.updated", "prescription_template.updated"]);
  });

  it("joins a prescription written during a visit to that appointment's encounter", async () => {
    const f = await setup("Cabinet ordonnance en consultation");
    const agenda = await getAgendaSetup(f.ctx);
    const appointmentId = await createAppointment(f.ctx, {
      patientId: f.patientId, providerId: agenda.providers[0]!.id, chairId: agenda.chairs[0]!.id, appointmentTypeId: agenda.types[0]!.id,
      date: f.today, time: "10:00", durationMin: 30, notes: null, outsideHoursOverride: true,
    });
    const issued = await issuePrescription(f.ctx, f.patientId, medicines({ appointmentId }));
    const system = { organizationId: f.ctx.organizationId, actorType: "system" as const };
    const [visit] = await withDbContext(system, (tx) => tx.select().from(encounters).where(eq(encounters.appointmentId, appointmentId)));
    const [row] = await withDbContext(system, (tx) => tx.select().from(prescriptions).where(eq(prescriptions.id, issued.id)));
    expect(row!.encounterId).toBe(visit!.id);
    const stranger = await createPatient(f.ctx, { ...patientInput, firstName: "Yacine" }, { confirmNotDuplicate: true });
    if (stranger.status !== "created") throw new Error("patient fixture failed");
    await expect(issuePrescription(f.ctx, stranger.id, medicines({ appointmentId }))).rejects.toMatchObject({ code: "appointmentUnavailable" });
    await expect(issuePrescription(f.ctx, stranger.id, medicines({ renewsId: issued.id }))).rejects.toMatchObject({ code: "prescriptionUnavailable" });
  });

  it("refuses non-practitioners, roles without signing rights and other clinics", async () => {
    const first = await setup("Cabinet ordonnances A");
    const second = await setup("Cabinet ordonnances B");
    // contextFor gives a membership that is not one of the clinic's practitioners.
    await expect(issuePrescription(contextFor(first.ctx, "owner"), first.patientId, medicines())).rejects.toMatchObject({ code: "notPractitioner" });
    await expect(issuePrescription({ ...contextFor(first.ctx, "clinical_assistant"), membershipId: first.ctx.membershipId }, first.patientId, medicines())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPatientPrescriptions(contextFor(first.ctx, "accountant"), first.patientId)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(saveFavourite(contextFor(first.ctx, "owner"), null, { name: "x", kind: "medication", lines: [amoxicillin], isActive: true })).rejects.toMatchObject({ code: "notPractitioner" });

    const issued = await issuePrescription(first.ctx, first.patientId, medicines());
    await expect(issuePrescription(second.ctx, first.patientId, medicines())).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(listPatientPrescriptions(second.ctx, first.patientId)).resolves.toEqual([]);
    await expect(getPrescriptionForPrint(second.ctx, issued.id)).resolves.toBeNull();
    await expect(cancelPrescription(second.ctx, issued.id, "Intrusion")).rejects.toMatchObject({ code: "prescriptionUnavailable" });
    await expectDbError(withDbContext(asStaff(second.ctx), (tx) => tx.insert(prescriptions).values({
      organizationId: first.ctx.organizationId, patientId: first.patientId, providerId: first.ctx.membershipId, kind: "medication", language: "fr",
      sequence: 99, number: "RX-x-99", patient: { name: "x", age: null, weightKg: null, weighedOn: null }, doctor: { name: "x", title: null, specialty: null },
      issuedOn: first.today, verificationToken: "y".repeat(43), createdByUserId: second.ctx.userId,
    })), /row-level security|prescription/);
    // A clinic's prescription cannot point at another clinic's patient, doctor or prescription.
    await expectDbError(withDbContext(asStaff(second.ctx), (tx) => tx.insert(prescriptions).values({
      organizationId: second.ctx.organizationId, patientId: second.patientId, providerId: second.ctx.membershipId, kind: "medication", language: "fr",
      sequence: 99, number: "RX-x-99", patient: { name: "x", age: null, weightKg: null, weighedOn: null }, doctor: { name: "x", title: null, specialty: null },
      issuedOn: second.today, renewsId: issued.id, verificationToken: "z".repeat(43), createdByUserId: second.ctx.userId,
    })), /renewed prescription does not match/);
  });
});
