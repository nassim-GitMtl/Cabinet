import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  activeAllergiesFor,
  addMedicationFromPrescription,
  changeAllergyStatus,
  changeMedicationStatus,
  correctAllergy,
  correctCoverage,
  correctHistory,
  correctMedication,
  endCoverage,
  getMedicalRecord,
  listCoverages,
  recordAllergy,
  recordCoverage,
  recordHistory,
  recordMedication,
  removeHistory,
  saveProfileSection,
  type AllergyInput,
  type CoverageInput,
} from "@/features/medical-record/server";
import { createPatient } from "@/features/patients/server";
import { cancelPrescription, getPrescriptionSupport, issuePrescription } from "@/features/prescriptions/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { addDays, todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import {
  auditEvents,
  patientAllergyEvents,
  patientCoverageEvents,
  patientHistoryEvents,
  patientMedicationEvents,
  patientProfileEvents,
  prescriptionItems,
  prescriptions,
} from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Nadia", lastName: "Dossier", firstNameAr: null, lastNameAr: null,
  sex: "female" as const, birthDate: "1980-05-14", birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string, patient: Partial<typeof patientInput> = {}) {
  const base = await makeClinic(name);
  const created = await createPatient(base, { ...patientInput, ...patient }, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("patient fixture failed");
  const support = await getProcedureEntrySupport(base);
  // The owner is the clinic's practitioner (prescriptions are issued in the signed-in membership's name).
  const ctx: ClinicContext = { ...base, membershipId: support.providers[0]!.id };
  return { ctx, patientId: created.id, today: todayInZone(ctx.organization.timezone) };
}
const asStaff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" as const });
const actions = (ctx: ClinicContext, patientId: string) => withDbContext({ organizationId: ctx.organizationId, actorType: "system" }, (tx) =>
  tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents)
    .where(and(eq(auditEvents.patientId, patientId), eq(auditEvents.organizationId, ctx.organizationId))));

const penicillin: AllergyInput = {
  allergyType: "allergy", category: "medication", substance: "Pénicilline", reaction: "Urticaire généralisée",
  severity: "severe", certainty: "confirmed", source: "patient", onsetDate: "2015-06-01", note: null,
};

describe("structured medical record", () => {
  it("records, corrects, switches off and marks allergies as errors through append-only events", async () => {
    const f = await setup("Cabinet allergies");
    await saveProfileSection(f.ctx, f.patientId, "allergyStatement", { noKnownAllergies: true });
    expect((await getMedicalRecord(f.ctx, f.patientId)).profile.noKnownAllergies).toBe(true);

    const allergyId = await recordAllergy(f.ctx, f.patientId, penicillin);
    let record = await getMedicalRecord(f.ctx, f.patientId);
    // Recording an allergy withdraws "no known allergies".
    expect(record.profile.noKnownAllergies).toBe(false);
    expect(record.allergies).toHaveLength(1);
    expect(record.allergies[0]).toMatchObject({ substance: "Pénicilline", status: "active", severity: "severe", eventKind: "recorded" });
    await expect(saveProfileSection(f.ctx, f.patientId, "allergyStatement", { noKnownAllergies: true })).rejects.toMatchObject({ code: "activeAllergies" });

    await correctAllergy(f.ctx, allergyId, { ...penicillin, reaction: "Œdème de Quincke", severity: "life_threatening" });
    record = await getMedicalRecord(f.ctx, f.patientId);
    expect(record.allergies[0]).toMatchObject({ reaction: "Œdème de Quincke", severity: "life_threatening", eventKind: "corrected" });

    await expect(changeAllergyStatus(f.ctx, allergyId, "inactive", " ")).rejects.toMatchObject({ code: "reasonRequired" });
    await changeAllergyStatus(f.ctx, allergyId, "inactive", "Désensibilisation réussie");
    await expect(changeAllergyStatus(f.ctx, allergyId, "inactive", "encore")).rejects.toMatchObject({ code: "sameState" });
    record = await getMedicalRecord(f.ctx, f.patientId);
    expect(record.allergies[0]).toMatchObject({ status: "inactive", statusReason: "Désensibilisation réussie" });
    await changeAllergyStatus(f.ctx, allergyId, "active", null);

    const lactose = await recordAllergy(f.ctx, f.patientId, { ...penicillin, allergyType: "intolerance", category: "food", substance: "Lactose", reaction: null, severity: "mild", certainty: "suspected" });
    await changeAllergyStatus(f.ctx, lactose, "entered_in_error", "Autre patient");
    await expect(correctAllergy(f.ctx, lactose, penicillin)).rejects.toMatchObject({ code: "recordClosed" });
    record = await getMedicalRecord(f.ctx, f.patientId);
    expect(record.allergies.map((a) => a.substance)).toEqual(["Pénicilline"]);
    const active = await withDbContext(asStaff(f.ctx), (tx) => activeAllergiesFor(tx, f.patientId));
    expect(active).toEqual([expect.objectContaining({ id: allergyId, substance: "Pénicilline", severity: "life_threatening" })]);

    await expect(recordAllergy(f.ctx, f.patientId, { ...penicillin, substance: "  " })).rejects.toMatchObject({ code: "substanceRequired" });
    await expect(recordAllergy(f.ctx, f.patientId, { ...penicillin, onsetDate: addDays(f.today, 2) })).rejects.toMatchObject({ code: "futureDate" });

    const audited = (await actions(f.ctx, f.patientId)).map((a) => a.action);
    expect(audited).toEqual(expect.arrayContaining([
      "allergy.recorded", "allergy.corrected", "allergy.inactivated", "allergy.reactivated", "allergy.entered_in_error", "medical_profile.updated",
    ]));
    // No clinical content in the audit.
    expect(JSON.stringify(await actions(f.ctx, f.patientId))).not.toContain("Pénicilline");

    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.update(patientAllergyEvents).set({ substance: "Réécrit" }).where(eq(patientAllergyEvents.allergyId, allergyId))), /permission denied/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.delete(patientAllergyEvents).where(eq(patientAllergyEvents.allergyId, allergyId))), /permission denied/);
    // A switched-off allergy needs its reason, also in the database.
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(patientAllergyEvents).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, allergyId: crypto.randomUUID(), eventKind: "recorded", status: "inactive",
      allergyType: "allergy", category: "food", substance: "Arachide", severity: "unknown", certainty: "suspected", source: "patient", createdByUserId: f.ctx.userId,
    })), /patient_allergy_events_reason_ck/);
  });

  it("feeds structured allergies into prescription notices", async () => {
    const f = await setup("Cabinet allergie ordonnance");
    await recordAllergy(f.ctx, f.patientId, { ...penicillin, substance: "Amoxicilline", reaction: "Éruption" });
    const support = await getPrescriptionSupport(f.ctx, f.patientId);
    expect(support.allergies).toEqual(["Amoxicilline — Éruption"]);
    const issued = await issuePrescription(f.ctx, f.patientId, { kind: "medication", language: "fr", lines: [{ label: "Amoxicilline 1 g, comprimé" }] });
    const [row] = await withDbContext(asStaff(f.ctx), (tx) => tx.select({ warnings: prescriptions.warnings }).from(prescriptions).where(eq(prescriptions.id, issued.id)));
    expect(row!.warnings).toEqual(expect.arrayContaining([{ code: "allergy", value: "Amoxicilline 1 g, comprimé" }]));
  });

  it("keeps medical, surgical, family and implant history with corrections and removal", async () => {
    const f = await setup("Cabinet antécédents");
    const surgery = await recordHistory(f.ctx, f.patientId, { category: "surgical", label: "Appendicectomie", relative: null, occurredYear: 2010, occurredOn: null, details: "CHU Mustapha", source: "patient" });
    await recordHistory(f.ctx, f.patientId, { category: "family", label: "Diabète de type 2", relative: "mother", occurredYear: null, occurredOn: null, details: null, source: "patient" });
    await recordHistory(f.ctx, f.patientId, { category: "implant", label: "Prothèse totale de hanche", relative: null, occurredYear: null, occurredOn: "2021-03-04", details: "Marque X, lot 123", source: "document" });
    await expect(recordHistory(f.ctx, f.patientId, { category: "family", label: "HTA", relative: null, occurredYear: null, occurredOn: null, details: null, source: "patient" })).rejects.toMatchObject({ code: "relativeRequired" });
    await expect(recordHistory(f.ctx, f.patientId, { category: "surgical", label: "Futur", relative: null, occurredYear: Number(f.today.slice(0, 4)) + 1, occurredOn: null, details: null, source: "patient" })).rejects.toMatchObject({ code: "year" });

    await correctHistory(f.ctx, surgery, { category: "surgical", label: "Appendicectomie", relative: null, occurredYear: 2011, occurredOn: null, details: "CHU Mustapha", source: "document" });
    await expect(correctHistory(f.ctx, surgery, { category: "medical", label: "Appendicite", relative: null, occurredYear: null, occurredOn: null, details: null, source: "patient" })).rejects.toMatchObject({ code: "historyCategory" });
    let record = await getMedicalRecord(f.ctx, f.patientId);
    expect(record.history).toHaveLength(3);
    expect(record.history.find((h) => h.historyId === surgery)).toMatchObject({ occurredYear: 2011, source: "document", eventKind: "corrected" });
    expect(record.history.find((h) => h.category === "family")).toMatchObject({ relative: "mother" });
    expect(record.history.find((h) => h.category === "implant")).toMatchObject({ occurredOn: "2021-03-04", occurredYear: null });

    await removeHistory(f.ctx, surgery, "Saisi sur le mauvais dossier");
    await expect(removeHistory(f.ctx, surgery, "encore")).rejects.toMatchObject({ code: "recordClosed" });
    record = await getMedicalRecord(f.ctx, f.patientId);
    expect(record.history.map((h) => h.category).sort()).toEqual(["family", "implant"]);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.update(patientHistoryEvents).set({ label: "x" }).where(eq(patientHistoryEvents.historyId, surgery))), /permission denied/);
    // A family history needs its relative in the database too.
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(patientHistoryEvents).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, historyId: crypto.randomUUID(), eventKind: "recorded", isCurrent: true,
      category: "family", label: "Cancer", source: "patient", createdByUserId: f.ctx.userId,
    })), /patient_history_events_relative_ck/);
  });

  it("saves the profile section by section and checks lifestyle and obstetric values", async () => {
    const f = await setup("Cabinet profil");
    await saveProfileSection(f.ctx, f.patientId, "blood", { bloodGroup: "O", rhFactor: "negative" });
    await saveProfileSection(f.ctx, f.patientId, "lifestyle", { tobaccoStatus: "former", tobaccoPackYears: 12.5, tobaccoQuitYear: 2019, smokelessStatus: "never", alcoholStatus: "never", physicalActivity: "Marche 30 min/j", diet: null, sleep: null });
    await saveProfileSection(f.ctx, f.patientId, "obstetric", { gravidity: 3, parity: 2, caesareans: 1, pregnancyLosses: 1, livingChildren: 2, obstetricNote: null });
    await saveProfileSection(f.ctx, f.patientId, "social", { livesAlone: true, caregiver: "Sa fille", socialNote: null });
    await saveProfileSection(f.ctx, f.patientId, "occupation", { occupation: "Enseignante", exposures: "Poussière de craie" });
    // Saving the same values again writes nothing.
    await saveProfileSection(f.ctx, f.patientId, "blood", { bloodGroup: "O", rhFactor: "negative" });

    const record = await getMedicalRecord(f.ctx, f.patientId);
    expect(record.profile).toMatchObject({
      bloodGroup: "O", rhFactor: "negative", tobaccoStatus: "former", tobaccoPackYears: 12.5, tobaccoQuitYear: 2019,
      gravidity: 3, parity: 2, caesareans: 1, livesAlone: true, caregiver: "Sa fille", occupation: "Enseignante",
    });
    const events = await withDbContext(asStaff(f.ctx), (tx) => tx.select({ section: patientProfileEvents.section, supersedesId: patientProfileEvents.supersedesId }).from(patientProfileEvents).where(eq(patientProfileEvents.patientId, f.patientId)));
    expect(events).toHaveLength(5);
    expect(events.filter((e) => e.supersedesId === null)).toHaveLength(1);

    await expect(saveProfileSection(f.ctx, f.patientId, "lifestyle", { tobaccoStatus: "never", tobaccoPackYears: null, tobaccoQuitYear: 2019 })).resolves.toBeTruthy();
    expect((await getMedicalRecord(f.ctx, f.patientId)).profile).toMatchObject({ tobaccoStatus: "never", tobaccoPackYears: null, tobaccoQuitYear: null });
    await expect(saveProfileSection(f.ctx, f.patientId, "obstetric", { gravidity: 1, parity: 2 })).rejects.toMatchObject({ code: "obstetricTotals" });
    await expect(saveProfileSection(f.ctx, f.patientId, "obstetric", { gravidity: 2, parity: 1, caesareans: 2 })).rejects.toMatchObject({ code: "obstetricTotals" });
    await expect(saveProfileSection(f.ctx, f.patientId, "obstetric", { gravidity: 2.5 })).rejects.toMatchObject({ code: "obstetricCount" });

    const male = await createPatient(f.ctx, { ...patientInput, firstName: "Omar", sex: "male" }, { confirmNotDuplicate: true });
    if (male.status !== "created") throw new Error("patient fixture failed");
    await expect(saveProfileSection(f.ctx, male.id, "obstetric", { gravidity: 1 })).rejects.toMatchObject({ code: "obstetricSex" });
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.delete(patientProfileEvents).where(eq(patientProfileEvents.patientId, f.patientId))), /permission denied/);
    // One profile series per patient.
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(patientProfileEvents).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, section: "blood", createdByUserId: f.ctx.userId,
    })), /patient_profile_events_one_root_uq/);
  });

  it("builds current treatments from this clinic's prescriptions and other doctors", async () => {
    const f = await setup("Cabinet traitements");
    const issued = await issuePrescription(f.ctx, f.patientId, { kind: "medication", language: "fr", lines: [{ label: "Metformine 850 mg", dose: "1 comprimé", frequencyCount: 2, frequencyUnit: "day" }, { label: "Paracétamol 1 g" }] });
    const lab = await issuePrescription(f.ctx, f.patientId, { kind: "laboratory", language: "fr", lines: [{ label: "HbA1c" }] });
    let record = await getMedicalRecord(f.ctx, f.patientId);
    expect(record.suggestions.map((s) => s.label)).toEqual(["Metformine 850 mg", "Paracétamol 1 g"]);

    const metformin = record.suggestions[0]!;
    const medicationId = await addMedicationFromPrescription(f.ctx, f.patientId, metformin.id);
    await expect(addMedicationFromPrescription(f.ctx, f.patientId, metformin.id)).rejects.toMatchObject({ code: "alreadyListed" });
    const [labLine] = await withDbContext(asStaff(f.ctx), (tx) => tx.select({ id: prescriptionItems.id }).from(prescriptionItems).where(eq(prescriptionItems.prescriptionId, lab.id)));
    await expect(addMedicationFromPrescription(f.ctx, f.patientId, labLine!.id)).rejects.toMatchObject({ code: "prescriptionLineUnavailable" });

    const external = await recordMedication(f.ctx, f.patientId, { name: "Amlodipine 5 mg", dosage: "1 cp le matin", indication: "HTA", origin: "other_doctor", prescriber: "Dr Cardio", startDate: "2024-01-10", note: null });
    await recordMedication(f.ctx, f.patientId, { name: "Vitamine C", dosage: null, indication: null, origin: "self_medication", prescriber: "ignored", startDate: null, note: null });
    record = await getMedicalRecord(f.ctx, f.patientId);
    expect(record.suggestions.map((s) => s.label)).toEqual(["Paracétamol 1 g"]);
    expect(record.medications).toHaveLength(3);
    expect(record.medications.find((m) => m.medicationId === medicationId)).toMatchObject({ origin: "this_clinic", prescriber: "Dr Test", startDate: f.today, status: "active" });
    expect(record.medications.find((m) => m.name === "Vitamine C")).toMatchObject({ prescriber: null });

    await correctMedication(f.ctx, external, { name: "Amlodipine 10 mg", dosage: "1 cp le matin", indication: "HTA", prescriber: "Dr Cardio", startDate: "2024-01-10", note: null });
    await expect(changeMedicationStatus(f.ctx, external, { status: "stopped", stopDate: null })).rejects.toMatchObject({ code: "stopDateRequired" });
    await expect(changeMedicationStatus(f.ctx, external, { status: "stopped", stopDate: "2023-12-01" })).rejects.toMatchObject({ code: "stopBeforeStart" });
    await changeMedicationStatus(f.ctx, external, { status: "stopped", stopDate: f.today, reason: "Œdèmes" });
    record = await getMedicalRecord(f.ctx, f.patientId);
    expect(record.medications.find((m) => m.medicationId === external)).toMatchObject({ name: "Amlodipine 10 mg", status: "stopped", stopDate: f.today, eventKind: "stopped" });
    await changeMedicationStatus(f.ctx, external, { status: "active" });
    expect((await getMedicalRecord(f.ctx, f.patientId)).medications.find((m) => m.medicationId === external)).toMatchObject({ status: "active", stopDate: null, eventKind: "resumed" });
    await changeMedicationStatus(f.ctx, medicationId, { status: "entered_in_error", reason: "Pas pris" });
    expect((await getMedicalRecord(f.ctx, f.patientId)).medications.map((m) => m.medicationId)).not.toContain(medicationId);

    // A cancelled prescription offers nothing.
    await cancelPrescription(f.ctx, issued.id, "Erreur");
    expect((await getMedicalRecord(f.ctx, f.patientId)).suggestions).toEqual([]);

    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.update(patientMedicationEvents).set({ name: "x" }).where(eq(patientMedicationEvents.medicationId, external))), /permission denied/);
    // Another patient's prescription line is refused by the database.
    const other = await createPatient(f.ctx, { ...patientInput, firstName: "Sami" }, { confirmNotDuplicate: true });
    if (other.status !== "created") throw new Error("patient fixture failed");
    await expect(addMedicationFromPrescription(f.ctx, other.id, record.suggestions[0]?.id ?? metformin.id)).rejects.toMatchObject({ code: "prescriptionLineUnavailable" });
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(patientMedicationEvents).values({
      organizationId: f.ctx.organizationId, patientId: other.id, medicationId: crypto.randomUUID(), eventKind: "recorded", status: "active",
      name: "Metformine", origin: "this_clinic", prescriptionItemId: metformin.id, createdByUserId: f.ctx.userId,
    })), /prescription line does not match the patient/);
  });

  it("records insurance cover as administrative data reception can manage", async () => {
    const f = await setup("Cabinet couverture");
    const reception = contextFor(f.ctx, "receptionist");
    const cnas: CoverageInput = {
      payer: "cnas", payerName: "ignored", insuredNumber: "1234 5678 9012", chifaCardNumber: "0012345678", holder: "beneficiary",
      insuredName: "Ali Dossier", beneficiaryRelation: "spouse", fullCoverage: true, fullCoverageUntil: "2027-06-30", validUntil: null, note: null,
    };
    const coverageId = await recordCoverage(reception, f.patientId, cnas);
    await recordCoverage(reception, f.patientId, { ...cnas, payer: "company", payerName: "Sonatrach", holder: "self", insuredName: "x", beneficiaryRelation: "child", fullCoverage: false, fullCoverageUntil: "2027-01-01" });
    let list = await listCoverages(reception, f.patientId);
    expect(list.active).toHaveLength(2);
    expect(list.active.find((c) => c.coverageId === coverageId)).toMatchObject({ payer: "cnas", payerName: null, insuredName: "Ali Dossier", fullCoverageUntil: "2027-06-30" });
    expect(list.active.find((c) => c.payer === "company")).toMatchObject({ payerName: "Sonatrach", insuredName: null, beneficiaryRelation: null, fullCoverageUntil: null });

    await expect(recordCoverage(reception, f.patientId, { ...cnas, payer: "private_insurer", payerName: " " })).rejects.toMatchObject({ code: "payerNameRequired" });
    await expect(recordCoverage(reception, f.patientId, { ...cnas, insuredName: null })).rejects.toMatchObject({ code: "insuredNameRequired" });
    await expect(recordCoverage(reception, f.patientId, { ...cnas, chifaCardNumber: "<script>" })).rejects.toMatchObject({ code: "chifaNumber" });

    await correctCoverage(reception, coverageId, { ...cnas, fullCoverageUntil: "2028-06-30" });
    await expect(endCoverage(reception, coverageId, "")).rejects.toMatchObject({ code: "reasonRequired" });
    await endCoverage(reception, coverageId, "Droits expirés");
    await expect(correctCoverage(reception, coverageId, cnas)).rejects.toMatchObject({ code: "recordClosed" });
    list = await listCoverages(reception, f.patientId);
    expect(list.active).toHaveLength(1);
    expect(list.ended[0]).toMatchObject({ coverageId, fullCoverageUntil: "2028-06-30", statusReason: "Droits expirés" });
    expect((await actions(f.ctx, f.patientId)).filter((a) => a.action.startsWith("coverage.")).map((a) => a.action).sort())
      .toEqual(["coverage.corrected", "coverage.ended", "coverage.recorded", "coverage.recorded"]);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.update(patientCoverageEvents).set({ insuredNumber: "1" }).where(eq(patientCoverageEvents.coverageId, coverageId))), /permission denied/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.insert(patientCoverageEvents).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, coverageId: crypto.randomUUID(), eventKind: "recorded", isActive: true,
      payer: "private_insurer", holder: "self", createdByUserId: f.ctx.userId,
    })), /patient_coverage_events_payer_name_ck/);
  });

  it("enforces permissions, other clinics and row-level security", async () => {
    const first = await setup("Cabinet dossier A");
    const second = await setup("Cabinet dossier B");
    const allergyId = await recordAllergy(first.ctx, first.patientId, penicillin);
    const coverageId = await recordCoverage(first.ctx, first.patientId, {
      payer: "casnos", payerName: null, insuredNumber: null, chifaCardNumber: null, holder: "self", insuredName: null, beneficiaryRelation: null,
      fullCoverage: false, fullCoverageUntil: null, validUntil: null, note: null,
    });

    // Reception manages cover but reads no clinical record; the accountant sees neither.
    const reception = contextFor(first.ctx, "receptionist");
    await expect(getMedicalRecord(reception, first.patientId)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordAllergy(reception, first.patientId, penicillin)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(saveProfileSection(reception, first.patientId, "blood", { bloodGroup: "A" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordMedication(reception, first.patientId, { name: "x", dosage: null, indication: null, origin: "self_medication", prescriber: null, startDate: null, note: null })).rejects.toBeInstanceOf(ForbiddenError);
    // The accountant reads the cover (billing) but neither records it nor reads the clinical record.
    const accountant = contextFor(first.ctx, "accountant");
    await expect(listCoverages(accountant, first.patientId)).resolves.toMatchObject({ active: [expect.objectContaining({ coverageId })] });
    await expect(getMedicalRecord(accountant, first.patientId)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(recordCoverage(accountant, first.patientId, { payer: "cnas", payerName: null, insuredNumber: null, chifaCardNumber: null, holder: "self", insuredName: null, beneficiaryRelation: null, fullCoverage: false, fullCoverageUntil: null, validUntil: null, note: null })).rejects.toBeInstanceOf(ForbiddenError);
    // A clinical assistant may record the record.
    await expect(recordHistory(contextFor(first.ctx, "clinical_assistant"), first.patientId, { category: "medical", label: "Asthme", relative: null, occurredYear: null, occurredOn: null, details: null, source: "patient" })).resolves.toBeTruthy();

    // Another clinic sees nothing and cannot write into this clinic's series.
    await expect(getMedicalRecord(second.ctx, first.patientId)).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(recordAllergy(second.ctx, first.patientId, penicillin)).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(correctAllergy(second.ctx, allergyId, penicillin)).rejects.toMatchObject({ code: "recordUnavailable" });
    await expect(endCoverage(second.ctx, coverageId, "x")).rejects.toMatchObject({ code: "recordUnavailable" });
    expect(await listCoverages(second.ctx, first.patientId)).toEqual({ active: [], ended: [] });
    await expectDbError(withDbContext(asStaff(second.ctx), (tx) => tx.insert(patientAllergyEvents).values({
      organizationId: first.ctx.organizationId, patientId: first.patientId, allergyId: crypto.randomUUID(), eventKind: "recorded", status: "active",
      allergyType: "allergy", category: "food", substance: "Arachide", severity: "unknown", certainty: "suspected", source: "patient", createdByUserId: second.ctx.userId,
    })), /row-level security|medical record patient does not belong/);
    // A series cannot be continued on another patient.
    const [root] = await withDbContext(asStaff(first.ctx), (tx) => tx.select().from(patientAllergyEvents).where(eq(patientAllergyEvents.allergyId, allergyId)));
    const other = await createPatient(first.ctx, { ...patientInput, firstName: "Lina" }, { confirmNotDuplicate: true });
    if (other.status !== "created") throw new Error("patient fixture failed");
    await expectDbError(withDbContext(asStaff(first.ctx), (tx) => tx.insert(patientAllergyEvents).values({
      organizationId: root!.organizationId, patientId: other.id, allergyId, supersedesId: root!.id, eventKind: "corrected", status: "active",
      allergyType: root!.allergyType, category: root!.category, substance: root!.substance, severity: root!.severity, certainty: root!.certainty,
      source: root!.source, createdByUserId: first.ctx.userId,
    })), /superseded medical record does not match/);
  });
});
