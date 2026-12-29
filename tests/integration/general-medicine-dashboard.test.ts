import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { acceptStaffInvitation } from "@/features/access/invitation";
import { createStaffInvitation } from "@/features/access/server";
import { createAppointment, getAgendaSetup } from "@/features/agenda/server";
import { getClinicalCore, recordProblem, recordVital, startChronicCare } from "@/features/clinical-core/server";
import { recordResult } from "@/features/diagnostics/server";
import { countVaccinationReminders, getFollowUps } from "@/features/follow-ups/server";
import { builtinTemplate, issueDocument } from "@/features/medical-documents/server";
import { createNote, getNote, saveDraft, signNote, submitForReview } from "@/features/notes/server";
import { createPatient } from "@/features/patients/server";
import { recordVaccination } from "@/features/vaccination/server";
import { closeVisit } from "@/features/visit-cockpit/server";
import { addDays, todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { encounters, memberships, roles } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { registerClinic } from "@/server/services/onboarding";
import { getPracticeDashboard } from "@/specialties/general_medicine/server/dashboard";
import { addInrEntry } from "@/specialties/general_medicine/server/follow-up";
import { contextFor } from "../support/factories";

const patientInput = {
  firstName: "Karim", lastName: "Journée", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

const medical = (ctx: ClinicContext): ClinicContext => ({
  ...ctx, practiceSpecialties: ["general_medicine"], activeSpecialty: "general_medicine",
  organization: { ...ctx.organization, practiceSpecialties: ["general_medicine"] },
});

/** A general practice: its owner (a practitioner), a medical assistant who is not a practitioner, two patients booked today. */
async function setup(name: string) {
  const { userId, organizationId } = await registerClinic({
    clinicName: name, kind: "solo", ownerFullName: "Dr Test", email: `owner-${randomUUID()}@example.test`,
    password: "correct-horse-battery", ownerIsDentist: true, locale: "fr", practiceSpecialties: ["general_medicine"],
  });
  const base = medical(contextFor({ userId, organizationId, name }, "owner"));
  const agenda = await getAgendaSetup(base);
  const ctx: ClinicContext = { ...base, membershipId: agenda.providers[0]!.id };
  const providerId = ctx.membershipId;
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId, userId, actorType: "staff" }, fn);
  const today = todayInZone(ctx.organization.timezone);
  const newPatient = async (lastName: string) => {
    const created = await createPatient(ctx, { ...patientInput, lastName }, { confirmNotDuplicate: true });
    if (created.status !== "created") throw new Error("patient fixture failed");
    return created.id;
  };
  const book = (patientId: string, time: string) => createAppointment(ctx, {
    patientId, providerId, chairId: agenda.chairs[0]!.id, appointmentTypeId: agenda.types[0]!.id,
    date: today, time, durationMin: 30, notes: null, outsideHoursOverride: true,
  });
  return { ctx, providerId, asStaff, today, newPatient, book };
}

async function assistantOf(f: Awaited<ReturnType<typeof setup>>) {
  const [role] = await f.asStaff((tx) => tx.select({ id: roles.id }).from(roles).where(eq(roles.key, "clinical_assistant")));
  const invite = await createStaffInvitation(f.ctx, {
    email: `assistant-${randomUUID()}@example.test`, fullName: "Samia Assistante", roleId: role!.id,
    title: null, isProvider: false, practiceSpecialties: ["general_medicine"],
  });
  const accepted = await acceptStaffInvitation(invite.token, "assistant-password-123");
  const [row] = await f.asStaff((tx) => tx.select({ id: memberships.id }).from(memberships).where(eq(memberships.userId, accepted.userId)));
  return { ...medical(contextFor({ userId: accepted.userId, organizationId: f.ctx.organizationId }, "clinical_assistant")), membershipId: row!.id };
}

const sickLeave = (today: string, extra: Partial<Parameters<typeof issueDocument>[2]> = {}) => {
  const text = builtinTemplate("sick_leave", "fr");
  return { kind: "sick_leave" as const, language: "fr" as const, templateId: "builtin:sick_leave", title: text.title, body: text.body, fields: { startDate: today, days: "3" }, ...extra };
};

describe("general medicine dashboard", () => {
  it("shows the practitioner's day, what waits for a signature, the worklists, the month's documents and frequent diagnoses", async () => {
    const f = await setup("Cabinet Journée A");
    const amina = await f.newPatient("Amina");
    const brahim = await f.newPatient("Brahim");
    const chafia = await f.newPatient("Chafia");
    const aminaVisit = await f.book(amina, "23:00");
    const brahimVisit = await f.book(brahim, "22:30");

    let dashboard = await getPracticeDashboard(f.ctx, f.today);
    expect(dashboard).toMatchObject({
      mine: true, openVisits: { rows: [], total: 0 }, drafts: { rows: [], total: 0 }, resultsToReview: 0, notesToCosign: 0,
      followUps: { late: 0, soon: 0, truncated: false }, vaccinationReminders: 0, documents: [], diagnoses: [],
    });
    expect(dashboard.today!.appointments.map((row) => [row.patientId, row.time, row.visitStatus, row.providerName])).toEqual([
      [brahim, "22:30", "not_arrived", null], [amina, "23:00", "not_arrived", null],
    ]);
    expect(dashboard.today!.completed).toBe(0);

    // Amina's visit opens with a blood pressure and a draft note; Brahim's with a diagnosis, then is moved to yesterday.
    await recordVital(f.ctx, amina, {
      kind: "blood_pressure", value: 150, secondaryValue: 95, unit: "mmHg", method: null, observedAt: new Date(), providerId: f.providerId,
      appointmentId: aminaVisit,
    });
    const draft = await createNote(f.ctx, amina, { kind: "consultation", serviceDate: f.today, providerId: f.providerId, templateId: null, appointmentId: aminaVisit });
    await saveDraft(f.ctx, draft, { observations: "Céphalées, TA élevée" }, 1);
    await recordProblem(f.ctx, brahim, {
      label: "HTA", diagnosisRole: "primary", onsetDate: null, note: null, providerId: f.providerId, codeSystem: "CIM-10", code: "I10", appointmentId: brahimVisit,
    });
    await f.asStaff((tx) => tx.update(encounters).set({ serviceDate: addDays(f.today, -1) }).where(eq(encounters.appointmentId, brahimVisit)));

    dashboard = await getPracticeDashboard(f.ctx, f.today);
    // Oldest first; Amina's cannot close while her note is a draft.
    expect(dashboard.openVisits).toMatchObject({ total: 2, rows: [
      { patientId: brahim, appointmentId: brahimVisit, serviceDate: addDays(f.today, -1), unsignedNotes: 0 },
      { patientId: amina, appointmentId: aminaVisit, serviceDate: f.today, unsignedNotes: 1 },
    ] });
    expect(dashboard.drafts).toMatchObject({ total: 1, rows: [{ id: draft, patientId: amina, kind: "consultation", serviceDate: f.today }] });

    // A visit left open yesterday closes from the dashboard (same service as the visit screen); Amina's once signed.
    await closeVisit(f.ctx, brahim, brahimVisit, true);
    const note = (await getNote(f.ctx, draft))!;
    await signNote(f.ctx, draft, note.note.version, true);
    dashboard = await getPracticeDashboard(f.ctx, f.today);
    expect(dashboard.openVisits).toMatchObject({ total: 1, rows: [{ patientId: amina, unsignedNotes: 0 }] });
    expect(dashboard.drafts).toEqual({ rows: [], total: 0 });
    await closeVisit(f.ctx, amina, aminaVisit, true);

    // A note an assistant wrote in the doctor's name, a result received without an order.
    const assistant = await assistantOf(f);
    const assistantNote = await createNote(assistant, chafia, { kind: "progress", serviceDate: f.today, providerId: f.providerId, templateId: null, appointmentId: null });
    await saveDraft(assistant, assistantNote, { observations: "Pansement refait" }, 1);
    await submitForReview(assistant, assistantNote);
    await recordResult(f.ctx, chafia, { kind: "laboratory", title: "Bilan", reportedOn: f.today, values: [{ analyteCode: "hba1c", analyte: "HbA1c", value: "7,4", unit: "%" }] });

    // INR: one late, one due within the month. A vaccine dose due in three days for a patient with nothing booked.
    for (const [patientId, nextInrOn] of [[amina, addDays(f.today, -3)], [chafia, addDays(f.today, 10)]] as const) {
      await startChronicCare(f.ctx, patientId, { program: "anticoagulation", customLabel: null, nextReviewDate: null, goals: null, plan: null, providerId: f.providerId });
      const carePlanId = (await getClinicalCore(f.ctx, patientId)).currentCarePlans[0]!.event.carePlanId;
      await addInrEntry(f.ctx, patientId, {
        carePlanId, measuredOn: addDays(f.today, -20), inr: 2.2, dose: null, nextInrOn, providerId: f.providerId,
      }, f.today);
    }
    await recordVaccination(f.ctx, chafia, {
      vaccineCode: "hepatitis_b", vaccineName: null, product: "Engerix B10", doseNumber: 1, booster: false, givenOn: addDays(f.today, -30),
      origin: "this_clinic", administeredById: f.providerId, place: null, source: null, lot: "AHBVC123", expiresOn: null,
      route: "intramuscular", site: "left_thigh", nextDueOn: addDays(f.today, 3), note: null,
    });

    // Documents of the month: a replaced certificate counts once, the cancelled original not at all.
    await issueDocument(f.ctx, chafia, sickLeave(f.today));
    const original = await issueDocument(f.ctx, amina, sickLeave(f.today));
    await issueDocument(f.ctx, amina, sickLeave(f.today, { fields: { startDate: f.today, days: "5" }, replacesId: original.id, replaceReason: "Durée corrigée" }));
    await issueDocument(f.ctx, brahim, { ...sickLeave(f.today), kind: "attendance", templateId: "builtin:attendance", ...builtinTemplate("attendance", "fr"), fields: { time: "09:30" } });

    // Diagnoses: grouped by code whatever the wording, else by label; chronic problems are not visit diagnoses.
    await recordProblem(f.ctx, amina, { label: "Hypertension artérielle", diagnosisRole: "primary", onsetDate: null, note: null, providerId: f.providerId, codeSystem: "cim-10", code: "I10" });
    await recordProblem(f.ctx, chafia, { label: "Rhinopharyngite", diagnosisRole: "secondary", onsetDate: null, note: null, providerId: f.providerId });
    await recordProblem(f.ctx, chafia, { label: "Diabète de type 2", diagnosisRole: "problem", onsetDate: null, note: null, providerId: f.providerId });

    dashboard = await getPracticeDashboard(f.ctx, f.today);
    expect(dashboard).toMatchObject({
      openVisits: { total: 0 }, resultsToReview: 1, notesToCosign: 1, followUps: { late: 1, soon: 1, truncated: false }, vaccinationReminders: 1,
      documents: [{ kind: "sick_leave", count: 2 }, { kind: "attendance", count: 1 }],
      diagnoses: [{ label: "HTA", code: "I10", count: 2 }, { label: "Rhinopharyngite", code: null, count: 1 }],
    });
    // The vaccine figure is what the follow-up list's vaccination tab shows.
    const followUps = await getFollowUps(f.ctx, { today: f.today, reminderDate: addDays(f.today, 1) });
    expect(followUps.vaccinations.map((row) => row.patientId)).toEqual([chafia]);
    expect(await countVaccinationReminders(f.ctx, f.today)).toBe(1);

    // A member who is not a practitioner sees the whole clinic, without what only a signer handles.
    const clinic = await getPracticeDashboard(assistant, f.today);
    expect(clinic).toMatchObject({
      mine: false, openVisits: null, resultsToReview: null, notesToCosign: null, drafts: { total: 0 },
      followUps: { late: 1, soon: 1 }, documents: [{ kind: "sick_leave", count: 2 }, { kind: "attendance", count: 1 }],
    });
    expect(clinic.today!.appointments.map((row) => row.providerName)).toEqual(["Dr Test", "Dr Test"]);
    expect(clinic.today!.completed).toBe(0);
  });

  it("follows the module, the roles and the clinic", async () => {
    const f = await setup("Cabinet Journée B");
    const patientId = await f.newPatient("Amina");
    await issueDocument(f.ctx, patientId, sickLeave(f.today));
    await recordProblem(f.ctx, patientId, { label: "Angine", diagnosisRole: "primary", onsetDate: null, note: null, providerId: f.providerId });

    await expect(getPracticeDashboard(medical(contextFor(f.ctx, "receptionist")), f.today)).rejects.toBeInstanceOf(ForbiddenError);
    const dentalOnly = { ...f.ctx, practiceSpecialties: ["dentistry" as const], organization: { ...f.ctx.organization, practiceSpecialties: ["dentistry" as const] } };
    await expect(getPracticeDashboard(dentalOnly, f.today)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(countVaccinationReminders(contextFor(f.ctx, "accountant"), f.today)).rejects.toBeInstanceOf(ForbiddenError);

    const other = await setup("Cabinet Journée C");
    expect(await getPracticeDashboard(other.ctx, other.today)).toMatchObject({
      today: { appointments: [], completed: 0 }, openVisits: { total: 0 }, drafts: { total: 0 }, documents: [], diagnoses: [],
      followUps: { late: 0, soon: 0 }, vaccinationReminders: 0,
    });
    expect((await getPracticeDashboard(f.ctx, f.today)).diagnoses).toEqual([{ label: "Angine", code: null, count: 1 }]);
  });
});
