import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createAppointment, getAgendaSetup } from "@/features/agenda/server";
import {
  builtinTemplate,
  cancelDocument,
  issueDocument,
  issuingDoctor,
  listPatientDocuments,
  listTemplates,
  saveTemplate,
  verifyMedicalDocument,
} from "@/features/medical-documents/server";
import { createPatient } from "@/features/patients/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { addDays, formatDateOnly, todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, encounters, medicalDocumentEvents, medicalDocuments, medicalDocumentTemplates } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Amina", lastName: "Certif", firstNameAr: "أمينة", lastNameAr: "سرتيف",
  sex: undefined, birthDate: "1990-05-14", birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string) {
  const base = await makeClinic(name);
  const created = await createPatient(base, patientInput, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("patient fixture failed");
  const support = await getProcedureEntrySupport(base);
  // The owner is the clinic's practitioner: documents are issued in the name of the signed-in membership.
  const ctx: ClinicContext = { ...base, membershipId: support.providers[0]!.id };
  return { ctx, patientId: created.id, today: todayInZone(ctx.organization.timezone) };
}

const sickLeave = (today: string, extra: Partial<Parameters<typeof issueDocument>[2]> = {}) => {
  const text = builtinTemplate("sick_leave", "fr");
  return { kind: "sick_leave" as const, language: "fr" as const, templateId: "builtin:sick_leave", title: text.title, body: text.body, fields: { startDate: today, days: "3" }, ...extra };
};

const asStaff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" as const });

describe("certificates and letters", () => {
  it("issues numbered, frozen documents and checks them publicly without patient data", async () => {
    const f = await setup("Cabinet certificats");
    const year = f.today.slice(0, 4);
    const first = await issueDocument(f.ctx, f.patientId, sickLeave(f.today));
    const second = await issueDocument(f.ctx, f.patientId, sickLeave(f.today, { fields: { startDate: f.today, days: "1" } }));
    expect(first.number).toBe(`${year}-00001`);
    expect(second.number).toBe(`${year}-00002`);

    const doctor = await issuingDoctor(f.ctx);
    const [row] = (await listPatientDocuments(f.ctx, f.patientId)).filter((doc) => doc.id === first.id);
    expect(row).toMatchObject({ status: "valid", kind: "sick_leave", doctor, authoredByMe: true, fields: { startDate: f.today, days: 3, endDate: addDays(f.today, 2) } });
    expect(row!.body).toContain(`CERTIF Amina, né(e) le 14/05/1990`);
    expect(row!.body).toContain(`du ${formatDateOnly(f.today)} au ${formatDateOnly(addDays(f.today, 2))} inclus`);
    expect(row!.body).toContain(`${doctor}, certifie`);
    expect(row!.body).not.toMatch(/\[[a-zA-Z]+\]/);

    const [stored] = await withDbContext(asStaff(f.ctx), (tx) => tx.select().from(medicalDocuments).where(eq(medicalDocuments.id, first.id)));
    const check = await verifyMedicalDocument(stored!.verificationToken);
    expect(check).toEqual({ clinicName: "Cabinet certificats", kind: "sick_leave", number: first.number, issuedOn: f.today, doctor, status: "valid", replacedByNumber: null });
    expect(JSON.stringify(check)).not.toMatch(/Amina|Certif|1990/);
    expect(await verifyMedicalDocument("x".repeat(43))).toBeNull();
    expect(await verifyMedicalDocument("short")).toBeNull();

    // Issued documents are never rewritten or removed, not even by their author.
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.update(medicalDocuments).set({ body: "Réécrit" }).where(eq(medicalDocuments.id, first.id))), /permission denied/);
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.delete(medicalDocuments).where(eq(medicalDocuments.id, first.id))), /permission denied/);
    const issued = await withDbContext(asStaff(f.ctx), (tx) => tx.select().from(auditEvents).where(and(eq(auditEvents.action, "medical_document.issued"), eq(auditEvents.entityId, first.id))));
    expect(issued[0]?.metadata).toEqual({ kind: "sick_leave", number: first.number });
  });

  it("cancels or replaces a document, keeping both in the register", async () => {
    const f = await setup("Cabinet remplacement");
    const original = await issueDocument(f.ctx, f.patientId, sickLeave(f.today));
    await expect(issueDocument(f.ctx, f.patientId, sickLeave(f.today, { replacesId: original.id }))).rejects.toMatchObject({ code: "reasonRequired" });
    const replacement = await issueDocument(f.ctx, f.patientId, sickLeave(f.today, { fields: { startDate: f.today, days: "5" }, replacesId: original.id, replaceReason: "Durée corrigée" }));

    let docs = await listPatientDocuments(f.ctx, f.patientId);
    expect(docs.find((doc) => doc.id === original.id)).toMatchObject({ status: "replaced", replacedByNumber: replacement.number });
    expect(docs.find((doc) => doc.id === replacement.id)).toMatchObject({ status: "valid", replacesNumber: original.number });
    await expect(issueDocument(f.ctx, f.patientId, sickLeave(f.today, { replacesId: original.id, replaceReason: "Encore" }))).rejects.toMatchObject({ code: "alreadyCancelled" });
    await expect(cancelDocument(f.ctx, original.id, "Encore")).rejects.toMatchObject({ code: "alreadyCancelled" });

    await expect(cancelDocument(f.ctx, replacement.id, " ")).rejects.toMatchObject({ code: "reasonRequired" });
    await cancelDocument(f.ctx, replacement.id, "Remis par erreur");
    docs = await listPatientDocuments(f.ctx, f.patientId);
    expect(docs.find((doc) => doc.id === replacement.id)).toMatchObject({ status: "cancelled", cancelReason: "Remis par erreur" });

    const tokens = await withDbContext(asStaff(f.ctx), (tx) => tx.select({ id: medicalDocuments.id, token: medicalDocuments.verificationToken }).from(medicalDocuments));
    const tokenOf = (id: string) => tokens.find((row) => row.id === id)!.token;
    expect(await verifyMedicalDocument(tokenOf(original.id))).toMatchObject({ status: "replaced", replacedByNumber: replacement.number });
    expect(await verifyMedicalDocument(tokenOf(replacement.id))).toMatchObject({ status: "cancelled", replacedByNumber: null });

    const cancellations = await withDbContext(asStaff(f.ctx), (tx) => tx.select().from(auditEvents).where(eq(auditEvents.action, "medical_document.cancelled")));
    expect(cancellations.map((event) => event.entityId).sort()).toEqual([original.id, replacement.id].sort());
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.delete(medicalDocumentEvents).where(eq(medicalDocumentEvents.documentId, original.id))), /permission denied/);

    // A colleague may not withdraw someone else's document without the owner's rights.
    const colleague = { ...contextFor(f.ctx, "practitioner"), membershipId: f.ctx.membershipId, userId: crypto.randomUUID() };
    const other = await issueDocument(f.ctx, f.patientId, sickLeave(f.today));
    await expect(cancelDocument(colleague, other.id, "Pas le mien")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("uses clinic templates, refuses duplicates and never deletes them", async () => {
    const f = await setup("Cabinet modèles");
    const templateId = await saveTemplate(f.ctx, null, { kind: "attendance", language: "ar", name: "Présence courte", title: "شهادة حضور", body: "حضر(ت) [patient] على الساعة [time]، بتاريخ [date].", isActive: true });
    await expect(saveTemplate(f.ctx, null, { kind: "attendance", language: "ar", name: "Présence courte", title: "x", body: "y", isActive: true })).rejects.toMatchObject({ code: "duplicateName" });

    const issued = await issueDocument(f.ctx, f.patientId, { kind: "attendance", language: "ar", templateId, title: "شهادة حضور", body: "حضر(ت) [patient] على الساعة [time]، بتاريخ [date].", fields: { time: "09:30" } });
    const [doc] = await withDbContext(asStaff(f.ctx), (tx) => tx.select().from(medicalDocuments).where(eq(medicalDocuments.id, issued.id)));
    expect(doc).toMatchObject({ templateId, templateName: "Présence courte", language: "ar", body: `حضر(ت) سرتيف أمينة على الساعة 09:30، بتاريخ ${formatDateOnly(f.today)}.` });
    await expect(issueDocument(f.ctx, f.patientId, { ...sickLeave(f.today), templateId })).rejects.toMatchObject({ code: "templateUnavailable" });

    await saveTemplate(f.ctx, templateId, { kind: "attendance", language: "ar", name: "Présence courte", title: "شهادة حضور", body: "نص جديد", isActive: false });
    expect((await listTemplates(f.ctx)).some((template) => template.id === templateId)).toBe(false);
    expect((await listTemplates(f.ctx, { includeInactive: true })).find((template) => template.id === templateId)).toMatchObject({ isActive: false, body: "نص جديد" });
    // The issued document keeps the text it was issued with.
    expect((await listPatientDocuments(f.ctx, f.patientId))[0]!.body).toContain("09:30");
    await expectDbError(withDbContext(asStaff(f.ctx), (tx) => tx.delete(medicalDocumentTemplates).where(eq(medicalDocumentTemplates.id, templateId))), /permission denied/);
  });

  it("joins a document issued during a visit to that appointment's encounter", async () => {
    const f = await setup("Cabinet certificat en consultation");
    const agenda = await getAgendaSetup(f.ctx);
    const appointmentId = await createAppointment(f.ctx, {
      patientId: f.patientId, providerId: agenda.providers[0]!.id, chairId: agenda.chairs[0]!.id, appointmentTypeId: agenda.types[0]!.id,
      date: f.today, time: "10:00", durationMin: 30, notes: null, outsideHoursOverride: true,
    });
    const issued = await issueDocument(f.ctx, f.patientId, sickLeave(f.today, { appointmentId }));
    const system = { organizationId: f.ctx.organizationId, actorType: "system" as const };
    const [visit] = await withDbContext(system, (tx) => tx.select().from(encounters).where(eq(encounters.appointmentId, appointmentId)));
    const [doc] = await withDbContext(system, (tx) => tx.select().from(medicalDocuments).where(eq(medicalDocuments.id, issued.id)));
    expect(doc!.encounterId).toBe(visit!.id);

    const stranger = await createPatient(f.ctx, { ...patientInput, firstName: "Yacine" }, { confirmNotDuplicate: true });
    if (stranger.status !== "created") throw new Error("patient fixture failed");
    await expect(issueDocument(f.ctx, stranger.id, sickLeave(f.today, { appointmentId }))).rejects.toMatchObject({ code: "appointmentUnavailable" });
  });

  it("refuses non-practitioners, roles without signing rights and other clinics", async () => {
    const first = await setup("Cabinet certificats A");
    const second = await setup("Cabinet certificats B");
    // contextFor gives a membership that is not one of the clinic's practitioners.
    await expect(issueDocument(contextFor(first.ctx, "owner"), first.patientId, sickLeave(first.today))).rejects.toMatchObject({ code: "notPractitioner" });
    await expect(issueDocument({ ...contextFor(first.ctx, "clinical_assistant"), membershipId: first.ctx.membershipId }, first.patientId, sickLeave(first.today))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPatientDocuments(contextFor(first.ctx, "accountant"), first.patientId)).rejects.toBeInstanceOf(ForbiddenError);

    const issued = await issueDocument(first.ctx, first.patientId, sickLeave(first.today));
    await expect(issueDocument(second.ctx, first.patientId, sickLeave(second.today))).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(listPatientDocuments(second.ctx, first.patientId)).resolves.toEqual([]);
    await expect(cancelDocument(second.ctx, issued.id, "Intrusion")).rejects.toMatchObject({ code: "documentUnavailable" });
    await expectDbError(withDbContext(asStaff(second.ctx), (tx) => tx.insert(medicalDocuments).values({
      organizationId: first.ctx.organizationId, patientId: first.patientId, providerId: first.ctx.membershipId, kind: "other", language: "fr",
      templateName: "x", sequence: 99, number: "x-99", title: "x", body: "x", doctor: { name: "x", title: null }, issuedOn: first.today,
      verificationToken: "y".repeat(43), createdByUserId: second.ctx.userId,
    })), /row-level security|medical document/);
  });
});
