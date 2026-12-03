import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  AgendaError,
  assignQueueChair,
  callWaitingPatient,
  listAppointments,
  createAppointment,
  getAgendaSetup,
  getQueueSetup,
  getWaitingRoomBoard,
  setQueuePriority,
  setVisitStatus,
  transferQueueAppointment,
} from "@/features/agenda/server";
import { createChair } from "@/features/agenda/settings";
import { createPatient } from "@/features/patients/server";
import { createSite } from "@/features/sites/server";
import { addDays, todayInZone, zonedToUtc } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { appointmentQueueEvents, appointments } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Nadia", lastName: "File", firstNameAr: null, lastNameAr: null, sex: undefined,
  birthDate: null, birthDatePrecision: "exact" as const, phone: "+213550000000", phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string) {
  const owner = await makeClinic(name);
  const agenda = await getAgendaSetup(owner);
  const patient = await createPatient(owner, patientInput, { confirmNotDuplicate: true });
  if (patient.status !== "created") throw new Error("fixture");
  const date = addDays(todayInZone(owner.organization.timezone), 1);
  const appointmentId = await createAppointment(owner, {
    patientId: patient.id,
    providerId: agenda.providers[0]!.id,
    chairId: agenda.chairs[0]!.id,
    appointmentTypeId: agenda.types[0]!.id,
    date,
    time: "10:00",
    durationMin: 30,
    notes: null,
    outsideHoursOverride: true,
  });
  return { owner, agenda, patientId: patient.id, appointmentId };
}

describe("waiting-room queue", () => {
  it("tracks wait, reasoned priority, assignment, call/recall and a name-based board", async () => {
    const f = await setup("Queue Complete");
    await setVisitStatus(f.owner, f.appointmentId, "arrived");
    await setVisitStatus(f.owner, f.appointmentId, "waiting");
    const [appointment] = await withDbContext({ organizationId: f.owner.organizationId, actorType: "system" }, (tx) =>
      tx.select({ ticketDate: appointments.queueTicketDate, ticketNumber: appointments.queueTicketNumber }).from(appointments).where(eq(appointments.id, f.appointmentId)),
    );
    expect(appointment).toEqual({ ticketDate: null, ticketNumber: null });
    await setQueuePriority(f.owner, f.appointmentId, "urgent", "Mobilité réduite");
    await expect(setQueuePriority(f.owner, f.appointmentId, "standard", "x")).rejects.toMatchObject({ code: "queueReasonRequired" });

    await assignQueueChair(f.owner, f.appointmentId, f.agenda.chairs[0]!.id);
    expect(await callWaitingPatient(f.owner, f.appointmentId)).toBe("called");
    expect(await callWaitingPatient(f.owner, f.appointmentId)).toBe("recalled");

    // Regression (production, 2026-11-30): Agenda and Reception crashed once a patient had been called, because the
    // last call time came back from the database as text instead of a date.
    const tz = f.owner.organization.timezone;
    const day = addDays(todayInZone(tz), 1); // the fixture books tomorrow
    const listed = (await listAppointments(f.owner, zonedToUtc(day, "00:00", tz), zonedToUtc(addDays(day, 1), "00:00", tz)))
      .find((row) => row.id === f.appointmentId)!;
    expect(listed.lastCalledAt).toBeInstanceOf(Date);
    expect(listed.callCount).toBe(2);

    const board = await getWaitingRoomBoard(f.owner);
    expect(board.waitingPatients).toEqual([{ appointmentId: f.appointmentId, patientName: "Nadia File" }]);
    expect(board.calls[0]).toMatchObject({ appointmentId: f.appointmentId, patientName: "Nadia File", destination: f.agenda.chairs[0]!.name });
    const serialized = JSON.stringify(board);
    expect(serialized).toContain("Nadia File");
    expect(serialized).not.toContain("+213550000000");
    expect(serialized).not.toContain("Mobilité réduite");

    const events = await withDbContext({ organizationId: f.owner.organizationId, actorType: "system" }, (tx) =>
      tx.select().from(appointmentQueueEvents).where(eq(appointmentQueueEvents.appointmentId, f.appointmentId)),
    );
    expect(events.map((event) => event.kind)).toEqual(["priority_changed", "assigned", "called", "recalled"]);
    await expectDbError(
      withDbContext({ organizationId: f.owner.organizationId, userId: f.owner.userId, actorType: "staff" }, (tx) =>
        tx.update(appointmentQueueEvents).set({ reason: "rewrite" }).where(eq(appointmentQueueEvents.id, events[0]!.id)),
      ),
      /permission denied|append-only/i,
    );
  });

  it("transfers only to an accessible site with an active practitioner and site chair", async () => {
    const f = await setup("Queue Transfer");
    const siteA = (await getQueueSetup(f.owner)).sites[0]!.id;
    const siteB = await createSite(f.owner, { name: "Site B", address: null, wilaya: null, phone: null, email: null });
    const sites = [{ id: siteA, name: "Site A" }, { id: siteB, name: "Site B" }];
    const at = (siteId: string): ClinicContext => ({ ...f.owner, siteId, sites });
    await createChair(at(siteB), "Salle B1");
    const queueSetup = await getQueueSetup(at(siteA));
    const chairB = queueSetup.chairs.find((chair) => chair.branchId === siteB)!;

    await setVisitStatus(at(siteA), f.appointmentId, "arrived");
    await setVisitStatus(at(siteA), f.appointmentId, "waiting");
    await transferQueueAppointment(at(siteA), f.appointmentId, {
      branchId: siteB,
      providerId: f.agenda.providers[0]!.id,
      chairId: chairB.id,
      reason: "Répartition de charge",
    });
    expect((await getWaitingRoomBoard(at(siteA))).waitingPatients).toEqual([]);
    const boardB = await getWaitingRoomBoard(at(siteB));
    expect(boardB.waitingPatients).toEqual([{ appointmentId: f.appointmentId, patientName: "Nadia File" }]);
    await expect(transferQueueAppointment({ ...at(siteA), sites: [{ id: siteA, name: "Site A" }] }, f.appointmentId, {
      branchId: siteB,
      providerId: f.agenda.providers[0]!.id,
      chairId: chairB.id,
      reason: "Interdit",
    })).rejects.toMatchObject({ code: "queueSiteUnavailable" });
  });

  it("is permission checked and tenant isolated", async () => {
    const f = await setup("Queue Rights");
    await setVisitStatus(f.owner, f.appointmentId, "arrived");
    const accountant = contextFor(f.owner, "accountant");
    await expect(setQueuePriority(accountant, f.appointmentId, "urgent", "Test")).rejects.toBeInstanceOf(ForbiddenError);

    const other = await setup("Queue Other");
    await expect(assignQueueChair(f.owner, f.appointmentId, other.agenda.chairs[0]!.id)).rejects.toBeInstanceOf(AgendaError);
    expect((await getWaitingRoomBoard(other.owner)).waitingPatients).toEqual([]);
  });
});
