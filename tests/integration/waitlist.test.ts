import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { cancelAppointment, createAppointment, getAgendaSetup, type AppointmentInput } from "@/features/agenda/server";
import { createPatient } from "@/features/patients/server";
import {
  acceptWaitlistOffer,
  createWaitlistEntry,
  createWaitlistOffer,
  getPublicWaitlistOffer,
  getWaitlistBoard,
  getWaitlistReport,
  WaitlistError,
} from "@/features/waitlist/server";
import { getOperationalNotifications } from "@/features/notifications/server";
import { addDays, isoWeekday, todayInZone } from "@/lib/dates";
import { ForbiddenError } from "@/server/auth/context";
import { appointments, waitlistEntries, waitlistOffers, waitlistSlots } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const blank = {
  firstNameAr: null, lastNameAr: null, sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: "+213661000001", phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const, emergencyName: null, emergencyRelationship: null,
  emergencyPhone: null, referralSource: null, referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string) {
  const ctx = await makeClinic(name);
  const makePatient = async (firstName: string) => {
    const result = await createPatient(ctx, { ...blank, firstName, lastName: "Attente" }, { confirmNotDuplicate: true });
    if (result.status !== "created") throw new Error("fixture");
    return result.id;
  };
  const agenda = await getAgendaSetup(ctx);
  let day = addDays(todayInZone(ctx.organization.timezone), 2);
  while (![7, 1, 2, 3, 4].includes(isoWeekday(day))) day = addDays(day, 1);
  const input = (patientId: string): AppointmentInput => ({
    patientId, providerId: agenda.providers[0]!.id, chairId: agenda.chairs[0]!.id, appointmentTypeId: agenda.types[0]!.id,
    date: day, time: "10:00", durationMin: 30, notes: null, outsideHoursOverride: false,
  });
  return { ctx, agenda, day, makePatient, input };
}

async function addEntry(f: Awaited<ReturnType<typeof setup>>, patientId: string, priority: "standard" | "high" = "standard") {
  return createWaitlistEntry(f.ctx, {
    patientId,
    preferredProviderId: f.agenda.providers[0]!.id,
    preferredBranchId: f.agenda.branches[0]!.id,
    appointmentTypeId: f.agenda.types[0]!.id,
    preferredWeekdays: [isoWeekday(f.day)],
    windowStart: "09:00",
    windowEnd: "12:00",
    durationMin: 30,
    priority,
    expiresOn: null,
    note: null,
  });
}

describe("cancellation waitlist", () => {
  it("matches a released slot and books it through a private expiring offer", async () => {
    const f = await setup("Cabinet Liste Attente A");
    const originalPatient = await f.makePatient("Original");
    const waitingPatient = await f.makePatient("Patiente");
    await addEntry(f, waitingPatient, "high");
    const original = await createAppointment(f.ctx, f.input(originalPatient));
    await cancelAppointment(f.ctx, original, "Indisponible", "cancelled");

    const board = await getWaitlistBoard(f.ctx);
    expect(board.slots).toHaveLength(1);
    expect(board.slots[0]!.matches.map((match) => match.entry.patientId)).toEqual([waitingPatient]);
    expect(await getOperationalNotifications(f.ctx)).toContainEqual(expect.objectContaining({ kind: "waitlistMatches", count: 1 }));

    const token = await createWaitlistOffer(f.ctx, { entryId: board.slots[0]!.matches[0]!.entry.id, slotId: board.slots[0]!.slot.id, channel: "whatsapp", expiresInHours: 4 });
    const publicInfo = await getPublicWaitlistOffer(token);
    expect(publicInfo).toMatchObject({ clinicName: "Cabinet Liste Attente A", effectiveStatus: "offered" });
    const appointmentId = await acceptWaitlistOffer(token);
    expect((await getPublicWaitlistOffer(token))?.effectiveStatus).toBe("accepted");

    const rows = await withDbContext({ organizationId: f.ctx.organizationId, actorType: "staff", userId: f.ctx.userId }, async (tx) => ({
      appointment: (await tx.select().from(appointments).where(eq(appointments.id, appointmentId)))[0],
      entry: (await tx.select().from(waitlistEntries).where(eq(waitlistEntries.patientId, waitingPatient)))[0],
      slot: (await tx.select().from(waitlistSlots).where(eq(waitlistSlots.sourceAppointmentId, original)))[0],
      offer: (await tx.select().from(waitlistOffers).where(eq(waitlistOffers.tokenHash, publicInfo!.offer.tokenHash)))[0],
    }));
    expect(rows.appointment).toMatchObject({ patientId: waitingPatient, schedulingStatus: "booked", confirmationStatus: "confirmed" });
    expect(rows.entry?.status).toBe("fulfilled");
    expect(rows.slot?.status).toBe("filled");
    expect(rows.offer?.status).toBe("accepted");
    const report = await getWaitlistReport(f.ctx, { from: todayInZone(f.ctx.organization.timezone), to: todayInZone(f.ctx.organization.timezone) });
    expect(report).toEqual({ active: 0, offers: 1, accepted: 1, refilled: 1 });
  });

  it("allows only the first of two offered patients to take the released slot", async () => {
    const f = await setup("Cabinet Liste Attente B");
    const original = await f.makePatient("Originale");
    const [first, second] = [await f.makePatient("Un"), await f.makePatient("Deux")];
    await Promise.all([addEntry(f, first), addEntry(f, second)]);
    const appointmentId = await createAppointment(f.ctx, f.input(original));
    await cancelAppointment(f.ctx, appointmentId, "Annulation", "cancelled");
    const [slot] = (await getWaitlistBoard(f.ctx)).slots;
    const tokens = await Promise.all(slot!.matches.map((match) => createWaitlistOffer(f.ctx, { entryId: match.entry.id, slotId: slot!.slot.id, channel: "sms", expiresInHours: 4 })));
    const results = await Promise.allSettled(tokens.map(acceptWaitlistOffer));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(WaitlistError);
    expect(rejected.reason.code).toBe("offerTaken");
  });

  it("enforces permission checks and rejects cross-tenant patient references", async () => {
    const a = await setup("Cabinet Liste Attente C");
    const b = await setup("Cabinet Liste Attente D");
    const patientB = await b.makePatient("Isolée");
    await expect(createWaitlistEntry(contextFor(a.ctx, "accountant"), {
      patientId: patientB, preferredProviderId: null, preferredBranchId: null, appointmentTypeId: null,
      preferredWeekdays: [], windowStart: "09:00", windowEnd: "12:00", durationMin: 30, priority: "standard", expiresOn: null, note: null,
    })).rejects.toBeInstanceOf(ForbiddenError);
    await expectDbError(withDbContext({ organizationId: a.ctx.organizationId, actorType: "staff", userId: a.ctx.userId }, (tx) => tx.insert(waitlistEntries).values({
      organizationId: a.ctx.organizationId,
      patientId: patientB,
      preferredProviderId: a.agenda.providers[0]!.id,
      preferredBranchId: a.agenda.branches[0]!.id,
      durationMin: 30,
      windowStart: "09:00",
      windowEnd: "12:00",
      createdByUserId: a.ctx.userId,
    })), /waitlist patient must belong/);
  });
});
