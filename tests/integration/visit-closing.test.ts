import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { acceptStaffInvitation } from "@/features/access/invitation";
import { createStaffInvitation } from "@/features/access/server";
import { createAppointment, getAgendaSetup } from "@/features/agenda/server";
import { createNote, getNote, listNotesToCosign, saveDraft, signNote, submitForReview } from "@/features/notes/server";
import { getOperationalNotifications } from "@/features/notifications/server";
import { createPatient } from "@/features/patients/server";
import { closeVisit, getVisitCockpit } from "@/features/visit-cockpit/server";
import { todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, encounters, memberships, roles } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Lina", lastName: "Clôture", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

/** A clinic with its owner (a signer) and an assistant who writes notes but cannot sign, one patient booked today. */
async function setup(name: string) {
  const base = await makeClinic(name);
  const agenda = await getAgendaSetup(base);
  const owner: ClinicContext = { ...base, membershipId: agenda.providers[0]!.id };
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: base.organizationId, userId: base.userId, actorType: "staff" }, fn);
  const [assistantRole] = await asStaff((tx) => tx.select({ id: roles.id }).from(roles).where(eq(roles.key, "assistant")));
  const invite = await createStaffInvitation(owner, {
    email: `assistant-${randomUUID()}@example.test`, fullName: "Samia Assistante", roleId: assistantRole!.id,
    title: null, isProvider: false, practiceSpecialties: ["dentistry"],
  });
  const accepted = await acceptStaffInvitation(invite.token, "assistant-password-123");
  const [row] = await asStaff((tx) => tx.select({ id: memberships.id }).from(memberships).where(eq(memberships.userId, accepted.userId)));
  const assistant: ClinicContext = { ...contextFor({ userId: accepted.userId, organizationId: base.organizationId }, "assistant"), membershipId: row!.id };

  const created = await createPatient(owner, patientInput, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("patient fixture failed");
  const today = todayInZone(base.organization.timezone);
  const appointmentId = await createAppointment(owner, {
    patientId: created.id, providerId: owner.membershipId, chairId: agenda.chairs[0]!.id, appointmentTypeId: agenda.types[0]!.id,
    date: today, time: "23:00", durationMin: 30, notes: null, outsideHoursOverride: true,
  });
  return { owner, assistant, asStaff, patientId: created.id, appointmentId, today };
}

describe("visit closing and co-signature", () => {
  it("co-signs an assistant's note, then closes the visit for good; later notes are addenda", async () => {
    const f = await setup("Cabinet clôture A");
    // Nothing recorded yet: there is no visit to close.
    await expect(closeVisit(f.owner, f.patientId, f.appointmentId, true)).rejects.toMatchObject({ code: "nothingToClose" });

    const noteId = await createNote(f.assistant, f.patientId, { kind: "progress", serviceDate: f.today, providerId: f.owner.membershipId, templateId: null, appointmentId: f.appointmentId });
    await saveDraft(f.assistant, noteId, { observations: "Détartrage, saignement modéré" }, 1);
    await submitForReview(f.assistant, noteId);

    // The note waits for the responsible practitioner, in their list and their notifications.
    expect((await listNotesToCosign(f.owner, "mine")).map((n) => n.id)).toEqual([noteId]);
    expect((await listNotesToCosign(f.owner, "mine"))[0]).toMatchObject({ authorName: "Samia Assistante", patientId: f.patientId });
    expect((await getOperationalNotifications(f.owner)).find((n) => n.kind === "notesToCosign")).toMatchObject({ count: 1 });

    // Closing is a signer's attestation, and waits for every note of the visit.
    await expect(closeVisit(f.assistant, f.patientId, f.appointmentId, true)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(closeVisit(f.owner, f.patientId, f.appointmentId, false)).rejects.toMatchObject({ code: "attestationRequired" });
    await expect(closeVisit(f.owner, f.patientId, f.appointmentId, true)).rejects.toMatchObject({ code: "notesUnsigned" });
    let cockpit = await getVisitCockpit(f.owner, f.patientId, f.today);
    expect(cockpit?.encounter).toMatchObject({ closed: false, closedAt: null });

    const note = (await getNote(f.owner, noteId))!;
    await signNote(f.owner, noteId, note.note.version, true);
    const signed = (await getNote(f.owner, noteId))!;
    expect(signed.versions[0]!.v.signedByUserId).toBe(f.owner.userId);
    expect(signed.note.authorUserId).toBe(f.assistant.userId);
    expect(await listNotesToCosign(f.owner, "all")).toEqual([]);

    const encounterId = await closeVisit(f.owner, f.patientId, f.appointmentId, true);
    await expect(closeVisit(f.owner, f.patientId, f.appointmentId, true)).rejects.toMatchObject({ code: "alreadyClosed" });
    cockpit = await getVisitCockpit(f.owner, f.patientId, f.today);
    expect(cockpit?.encounter).toMatchObject({ id: encounterId, closed: true, closedBy: "Dr Test" });
    expect(cockpit?.notes.find((n) => n.id === noteId)?.addendum).toBe(false);

    // A note written afterwards joins the same visit, shown as an addendum; the visit stays closed.
    const later = await createNote(f.owner, f.patientId, { kind: "other", serviceDate: f.today, providerId: f.owner.membershipId, templateId: null, appointmentId: f.appointmentId });
    cockpit = await getVisitCockpit(f.owner, f.patientId, f.today);
    expect(cockpit?.notes.find((n) => n.id === later)).toMatchObject({ addendum: true, encounterId });
    expect(cockpit?.encounter?.closed).toBe(true);

    const audits = await f.asStaff(async (tx) => ({
      closed: await tx.select({ metadata: auditEvents.metadata }).from(auditEvents).where(and(eq(auditEvents.action, "encounter.closed"), eq(auditEvents.entityId, encounterId))),
      signed: await tx.select({ metadata: auditEvents.metadata }).from(auditEvents).where(and(eq(auditEvents.action, "clinical_note.signed"), eq(auditEvents.entityId, noteId))),
    }));
    expect(audits.closed).toEqual([{ metadata: { appointmentId: f.appointmentId } }]);
    expect(audits.signed).toEqual([{ metadata: { cosignature: true } }]);
  });

  it("never reopens a closed visit, even through the database", async () => {
    const f = await setup("Cabinet clôture B");
    const noteId = await createNote(f.owner, f.patientId, { kind: "progress", serviceDate: f.today, providerId: f.owner.membershipId, templateId: null, appointmentId: f.appointmentId });
    await saveDraft(f.owner, noteId, { observations: "Contrôle" }, 1);
    const note = (await getNote(f.owner, noteId))!;
    await signNote(f.owner, noteId, note.note.version, true);
    expect((await f.asStaff((tx) => tx.select({ metadata: auditEvents.metadata }).from(auditEvents)
      .where(and(eq(auditEvents.action, "clinical_note.signed"), eq(auditEvents.entityId, noteId)))))[0]!.metadata).toEqual({});
    const encounterId = await closeVisit(f.owner, f.patientId, f.appointmentId, true);

    await expectDbError(f.asStaff((tx) => tx.update(encounters).set({ status: "open" }).where(eq(encounters.id, encounterId))), /closed visit cannot reopen/);
    await expectDbError(f.asStaff((tx) => tx.update(encounters).set({ closedByUserId: null }).where(eq(encounters.id, encounterId))), /closed visit cannot reopen/);
    await expectDbError(f.asStaff((tx) => tx.update(encounters).set({ completedAt: new Date(0) }).where(eq(encounters.id, encounterId))), /closed visit cannot reopen/);
  });

  it("refuses a closer from outside the clinic and keeps each clinic's visits apart", async () => {
    const f = await setup("Cabinet clôture C");
    const other = await setup("Cabinet clôture D");
    await createNote(f.owner, f.patientId, { kind: "other", serviceDate: f.today, providerId: f.owner.membershipId, templateId: null, appointmentId: f.appointmentId });
    const [encounter] = await f.asStaff((tx) => tx.select({ id: encounters.id }).from(encounters).where(eq(encounters.appointmentId, f.appointmentId)));

    // Another clinic sees neither the visit nor its notes to co-sign.
    await expect(closeVisit(other.owner, f.patientId, f.appointmentId, true)).rejects.toMatchObject({ code: "nothingToClose" });
    expect(await listNotesToCosign(other.owner, "all")).toEqual([]);
    expect(await other.asStaff((tx) => tx.select().from(encounters).where(eq(encounters.id, encounter!.id)))).toEqual([]);

    // The database refuses a closer who is not a member of the clinic.
    await expectDbError(
      f.asStaff((tx) => tx.update(encounters).set({ status: "completed", completedAt: new Date(), closedByUserId: other.owner.userId }).where(eq(encounters.id, encounter!.id))),
      /visit closer does not belong to organization/,
    );
    // And a closed visit needs an appointment and a completion time.
    await expectDbError(
      f.asStaff((tx) => tx.update(encounters).set({ closedByUserId: f.owner.userId }).where(eq(encounters.id, encounter!.id))),
      /encounters_closed_ck/,
    );
  });
});
