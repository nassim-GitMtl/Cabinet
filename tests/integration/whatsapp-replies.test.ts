import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createPatient } from "@/features/patients/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { applyWhatsAppReplies, listWhatsAppReplies, markWhatsAppReplyHandled } from "@/features/whatsapp-replies/server";
import { ForbiddenError } from "@/server/auth/context";
import { appointments, organizations, outboundMessages, patients, whatsappReplies } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import type { WhatsAppReplyEvent } from "@/server/whatsapp";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Nadia", lastName: "Réponse", firstNameAr: null, lastNameAr: null, sex: undefined,
  birthDate: null, birthDatePrecision: "exact" as const, phone: "0661000099", phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string, dataHome: "cloud" | "clinic" = "cloud") {
  const ctx = await makeClinic(name);
  const asSystem = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: ctx.organizationId, actorType: "system" }, fn);
  const created = await createPatient(ctx, patientInput, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("patient fixture failed");
  const support = await getProcedureEntrySupport(ctx);
  const startsAt = new Date(Date.now() + 86_400_000);
  const [appointment] = await asSystem((tx) => tx.insert(appointments).values({
    organizationId: ctx.organizationId,
    branchId: support.branches[0]!.id,
    patientId: created.id,
    providerId: support.providers[0]!.id,
    startsAt,
    endsAt: new Date(startsAt.getTime() + 1_800_000),
    createdByUserId: ctx.userId,
  }).returning());
  const [outbound] = await asSystem((tx) => tx.insert(outboundMessages).values({
    organizationId: ctx.organizationId,
    patientId: created.id,
    appointmentId: appointment!.id,
    appointmentStartsAt: startsAt,
    kind: "appointment_reminder",
    channel: "whatsapp",
    toE164: "+213661000099",
    locale: "fr",
    templateName: "rappel_rendez_vous",
    params: { firstName: "Nadia", clinic: name, date: "demain", time: "10:00", clinicPhone: "0550000000" },
    status: "sent",
    providerMessageId: `wamid.out.${randomUUID()}`,
    attempts: 1,
    sentAt: new Date(),
  }).returning());
  await asSystem((tx) => tx.update(organizations).set({ dataHome }).where(eq(organizations.id, ctx.organizationId)));
  const event = (kind: WhatsAppReplyEvent["kind"], providerMessageId = `wamid.in.${randomUUID()}`, body: string | null = null): WhatsAppReplyEvent => ({
    providerMessageId,
    fromE164: "+213661000099",
    kind,
    outboundId: outbound!.id,
    contextId: outbound!.providerMessageId,
    body,
    receivedAt: new Date(),
  });
  return { ctx, asSystem, patientId: created.id, appointmentId: appointment!.id, event };
}

describe("two-way WhatsApp replies", () => {
  it("applies safe patient actions once and leaves change/text replies in the staff inbox", async () => {
    const f = await setup("Réponses WhatsApp");
    const confirmation = f.event("confirm", "wamid.patient.confirm");
    expect(await applyWhatsAppReplies([confirmation])).toBe(1);
    expect(await applyWhatsAppReplies([confirmation])).toBe(0);
    let [appointment] = await f.asSystem((tx) => tx.select().from(appointments).where(eq(appointments.id, f.appointmentId)));
    expect(appointment).toMatchObject({ confirmationStatus: "confirmed", schedulingStatus: "booked" });

    expect(await applyWhatsAppReplies([f.event("change")])).toBe(1);
    let open = await listWhatsAppReplies(f.ctx);
    expect(open).toHaveLength(1);
    expect(open[0]!.reply).toMatchObject({ kind: "change", outcome: "applied", handledAt: null });
    expect(await markWhatsAppReplyHandled(f.ctx, open[0]!.reply.id)).toBe(true);
    expect(await markWhatsAppReplyHandled(f.ctx, open[0]!.reply.id)).toBe(false);

    expect(await applyWhatsAppReplies([f.event("stop")])).toBe(1);
    const [patient] = await f.asSystem((tx) => tx.select().from(patients).where(eq(patients.id, f.patientId)));
    expect(patient!.communicationPrefs).toMatchObject({ transactionalAllowed: false });

    expect(await applyWhatsAppReplies([f.event("cancel")])).toBe(1);
    [appointment] = await f.asSystem((tx) => tx.select().from(appointments).where(eq(appointments.id, f.appointmentId)));
    expect(appointment).toMatchObject({ schedulingStatus: "cancelled", confirmationStatus: "declined", cancellationReason: "WhatsApp" });

    expect(await applyWhatsAppReplies([f.event("text", undefined, "Je préfère vendredi")])).toBe(1);
    open = await listWhatsAppReplies(f.ctx);
    expect(open).toHaveLength(1);
    expect(open[0]!.reply).toMatchObject({ kind: "text", body: "Je préfère vendredi", outcome: "none" });

    const accountant = contextFor(f.ctx, "accountant");
    await expect(listWhatsAppReplies(accountant)).rejects.toBeInstanceOf(ForbiddenError);
    const other = await makeClinic("Autre cabinet");
    const invisible = await withDbContext({ organizationId: other.organizationId, actorType: "staff", userId: other.userId }, (tx) => tx.select().from(whatsappReplies));
    expect(invisible).toEqual([]);

    await expectDbError(f.asSystem((tx) => tx.update(whatsappReplies).set({ body: "modifié" }).where(eq(whatsappReplies.id, open[0]!.reply.id))), /marked handled once/);
    await expectDbError(f.asSystem((tx) => tx.delete(whatsappReplies).where(eq(whatsappReplies.id, open[0]!.reply.id))), /permission denied/);
  });

  it("never mutates the cloud copy of a clinic-homed cabinet", async () => {
    const f = await setup("Réponses hors ligne", "clinic");
    expect(await applyWhatsAppReplies([f.event("confirm")])).toBe(1);
    const [appointment] = await f.asSystem((tx) => tx.select().from(appointments).where(eq(appointments.id, f.appointmentId)));
    expect(appointment!.confirmationStatus).toBe("pending");
    const open = await listWhatsAppReplies(f.ctx);
    expect(open).toHaveLength(1);
    expect(open[0]!.reply).toMatchObject({ kind: "confirm", outcome: "manual", handledAt: null });
  });

  it("does not match a reply sent from another phone", async () => {
    const f = await setup("Réponse inconnue");
    expect(await applyWhatsAppReplies([{ ...f.event("confirm"), fromE164: "+213661999999" }])).toBe(0);
    expect(await listWhatsAppReplies(f.ctx)).toEqual([]);
  });
});
