import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getAgendaSetup } from "@/features/agenda/server";
import { createNote, getNote, listAllNoteTemplates, listNoteTemplates, saveNoteTemplate, type NoteTemplateInput } from "@/features/notes/server";
import { createPatient } from "@/features/patients/server";
import type { PracticeSpecialty } from "@/lib/practice-specialties";
import { todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, noteTemplates } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { addSpecialtyDefaults, registerClinic } from "@/server/services/onboarding";
import { contextFor } from "../support/factories";

const patientInput = {
  firstName: "Rania", lastName: "Modèle", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string, specialties: PracticeSpecialty[]) {
  const { userId, organizationId } = await registerClinic({
    clinicName: name, kind: "solo", ownerFullName: "Dr Test", email: `owner-${randomUUID()}@example.test`,
    password: "correct-horse-battery", ownerIsDentist: true, locale: "fr", practiceSpecialties: specialties,
  });
  const base = contextFor({ userId, organizationId, name }, "owner");
  const inClinic = (active: PracticeSpecialty, c: ClinicContext = base): ClinicContext => ({
    ...c, practiceSpecialties: specialties, activeSpecialty: active, organization: { ...c.organization, practiceSpecialties: specialties },
  });
  const providerId = (await getAgendaSetup(inClinic(specialties[0]!))).providers[0]!.id;
  const ctx: ClinicContext = { ...inClinic(specialties[0]!), membershipId: providerId };
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) => withDbContext({ organizationId, userId, actorType: "staff" }, fn);
  return { ctx, inClinic, providerId, asStaff, today: todayInZone(ctx.organization.timezone) };
}

const input = (over: Partial<NoteTemplateInput> = {}): NoteTemplateInput => ({
  name: "Vertiges", kind: "consultation", specialty: "general_medicine",
  body: { chiefComplaint: "Vertiges depuis :", observations: "Examen neurologique :\nManœuvre de Dix-Hallpike :", assessment: "", plan: "" },
  isActive: true, ...over,
});

describe("note templates", () => {
  it("offers each specialty its own templates and lets the clinic write, edit and switch them off", async () => {
    const f = await setup("Cabinet Modèles A", ["dentistry", "general_medicine"]);
    const dentistry = { ...f.inClinic("dentistry"), membershipId: f.providerId };
    const medicine = { ...f.inClinic("general_medicine"), membershipId: f.providerId };
    const names = async (ctx: ClinicContext) => (await listNoteTemplates(ctx)).map((row) => row.name);
    expect(await names(dentistry)).toEqual(expect.arrayContaining(["Extraction", "Contrôle", "SOAP"]));
    expect(await names(dentistry)).not.toContain("Fièvre");
    expect(await names(medicine)).toEqual(expect.arrayContaining(["Fièvre", "Mal de gorge", "Contrôle", "SOAP"]));
    expect(await names(medicine)).not.toContain("Extraction");

    const id = await saveNoteTemplate(medicine, null, input());
    const [audit] = await f.asStaff((tx) => tx.select().from(auditEvents).where(and(eq(auditEvents.action, "note_template.created"), eq(auditEvents.entityId, id))));
    expect(audit!.metadata).toEqual({ kind: "consultation", specialty: "general_medicine", isActive: true });

    // A note started from it copies the headings; trailing blank lines are dropped when saving the template.
    const created = await createPatient(medicine, patientInput, { confirmNotDuplicate: true });
    if (created.status !== "created") throw new Error("patient fixture failed");
    const noteId = await createNote(medicine, created.id, { kind: "consultation", serviceDate: f.today, providerId: f.providerId, templateId: id });
    expect((await getNote(medicine, noteId))!.note).toMatchObject({ templateName: "Vertiges", draftBody: { chiefComplaint: "Vertiges depuis :", performedWork: "" } });

    // Edited, then switched off: no longer offered, and refused if picked from a page opened before.
    await saveNoteTemplate(medicine, id, input({ name: "Vertiges et malaises", body: { observations: "Examen neurologique :\n\n" }, specialty: null }));
    expect((await listAllNoteTemplates(medicine)).find((row) => row.id === id)).toMatchObject({
      name: "Vertiges et malaises", specialty: null, body: { chiefComplaint: "", observations: "Examen neurologique :", plan: "" },
    });
    expect(await names(dentistry)).toContain("Vertiges et malaises");
    await saveNoteTemplate(medicine, id, input({ name: "Vertiges et malaises", specialty: null, isActive: false }));
    expect(await names(dentistry)).not.toContain("Vertiges et malaises");
    expect((await listAllNoteTemplates(medicine)).at(-1)).toMatchObject({ id, isActive: false });
    await expect(createNote(medicine, created.id, { kind: "consultation", serviceDate: f.today, providerId: f.providerId, templateId: id }))
      .rejects.toMatchObject({ code: "templateUnavailable" });
    // Templates are switched off, never deleted.
    await expect(f.asStaff((tx) => tx.delete(noteTemplates).where(eq(noteTemplates.id, id)))).rejects.toThrow();

    await expect(saveNoteTemplate(medicine, null, input({ name: "Fièvre" }))).rejects.toMatchObject({ code: "templateDuplicate" });
    await expect(saveNoteTemplate(medicine, null, input({ name: "  " }))).rejects.toMatchObject({ code: "templateName" });
    await expect(saveNoteTemplate(medicine, null, input({ name: "Ophtalmo", specialty: "ophthalmology" }))).rejects.toMatchObject({ code: "templateSpecialty" });
    await expect(saveNoteTemplate(medicine, null, input({ name: "Long", body: { plan: "x".repeat(4001) } }))).rejects.toMatchObject({ code: "templateTooLong" });
    await expect(saveNoteTemplate(medicine, "not-an-id", input())).rejects.toMatchObject({ code: "templateUnavailable" });
  });

  it("is managed by practitioners only and stays inside its clinic", async () => {
    const f = await setup("Cabinet Modèles B", ["general_medicine"]);
    const assistant = { ...f.inClinic("general_medicine", contextFor(f.ctx, "clinical_assistant")), membershipId: f.providerId };
    expect((await listNoteTemplates(assistant)).length).toBeGreaterThan(0);
    await expect(saveNoteTemplate(assistant, null, input())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listAllNoteTemplates(assistant)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listNoteTemplates(f.inClinic("general_medicine", contextFor(f.ctx, "receptionist")))).rejects.toBeInstanceOf(ForbiddenError);

    const id = await saveNoteTemplate(f.ctx, null, input());
    const other = await setup("Cabinet Modèles C", ["general_medicine"]);
    expect((await listAllNoteTemplates(other.ctx)).some((row) => row.id === id)).toBe(false);
    await expect(saveNoteTemplate(other.ctx, id, input())).rejects.toMatchObject({ code: "templateUnavailable" });
    // A template of another clinic is never copied into a note.
    const created = await createPatient(other.ctx, patientInput, { confirmNotDuplicate: true });
    if (created.status !== "created") throw new Error("patient fixture failed");
    await expect(createNote(other.ctx, created.id, { kind: "consultation", serviceDate: other.today, providerId: other.providerId, templateId: id }))
      .rejects.toMatchObject({ code: "templateUnavailable" });
  });

  it("adds the general practitioner's templates when a dental clinic takes up general medicine", async () => {
    const f = await setup("Cabinet Modèles D", ["dentistry"]);
    expect((await listAllNoteTemplates(f.ctx)).some((row) => row.specialty === "general_medicine")).toBe(false);
    await withDbContext({ organizationId: f.ctx.organizationId, actorType: "system" }, (tx) =>
      addSpecialtyDefaults(tx, f.ctx.organizationId, f.ctx.userId, ["dentistry", "general_medicine"]));
    const rows = await listAllNoteTemplates(f.ctx);
    expect(rows.filter((row) => row.specialty === "general_medicine")).toHaveLength(15);
    expect(rows.find((row) => row.name === "Extraction")?.specialty).toBe("dentistry");
  });
});
