import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createPatient } from "@/features/patients/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { applyWhatsAppReplies, listWhatsAppReplies, markWhatsAppReplyHandled, sendStaffWhatsAppReply, WhatsAppReplyError } from "@/features/whatsapp-replies/server";
import { ForbiddenError } from "@/server/auth/context";
import { appointments, organizations, outboundMessages, patients, whatsappReplies, whatsappStaffMessages } from "@/server/db/schema";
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
  const config = { token: "test", phoneNumberId: "123456", version: "v26.0", template: "test", languages: ["fr"] };

  it("applies safe patient actions once and leaves change/text replies in the staff inbox", async () => {
    const f = await setup("Réponses WhatsApp");
    const confirmation = f.event("confirm", `wamid.patient.confirm.${randomUUID()}`);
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

  it("lets staff answer once inside the 24-hour window and closes the inbox item", async () => {
    const f = await setup("Réponse du personnel");
    expect(await applyWhatsAppReplies([f.event("text", `wamid.staff.reply.${randomUUID()}`, "Pouvez-vous me rappeler ?")])).toBe(1);
    const [open] = await listWhatsAppReplies(f.ctx);
    const sent: Array<{ toE164: string; body: string }> = [];
    const providerMessageId = `wamid.staff.out.${randomUUID()}`;
    const result = await sendStaffWhatsAppReply(f.ctx, { replyId: open!.reply.id, body: "Oui, nous vous appelons à 15 h." }, {
      config,
      send: async (_config, input) => { sent.push(input); return { ok: true, providerMessageId }; },
    });
    expect(result.providerMessageId).toBe(providerMessageId);
    expect(sent).toEqual([{ toE164: "+213661000099", body: "Oui, nous vous appelons à 15 h." }]);
    expect(await listWhatsAppReplies(f.ctx)).toEqual([]);
    const [message] = await f.asSystem((tx) => tx.select().from(whatsappStaffMessages).where(eq(whatsappStaffMessages.inboundReplyId, open!.reply.id)));
    expect(message).toMatchObject({ status: "sent", providerMessageId, body: "Oui, nous vous appelons à 15 h." });
    await expect(sendStaffWhatsAppReply(f.ctx, { replyId: open!.reply.id, body: "Encore" }, { config, send: async () => ({ ok: true, providerMessageId: "other" }) }))
      .rejects.toMatchObject({ code: "alreadyHandled" });

    const other = await makeClinic("Cabinet isolé WhatsApp");
    const invisible = await withDbContext({ organizationId: other.organizationId, actorType: "staff", userId: other.userId }, (tx) => tx.select().from(whatsappStaffMessages));
    expect(invisible).toEqual([]);
    await expectDbError(f.asSystem((tx) => tx.update(whatsappStaffMessages).set({ body: "altéré" }).where(eq(whatsappStaffMessages.id, message!.id))), /content is immutable/);
    await expectDbError(f.asSystem((tx) => tx.delete(whatsappStaffMessages).where(eq(whatsappStaffMessages.id, message!.id))), /permission denied/);
  });

  it("keeps the inbox open after provider failure and refuses expired or clinic-homed replies", async () => {
    const f = await setup("Échec réponse WhatsApp");
    expect(await applyWhatsAppReplies([f.event("text", `wamid.staff.failure.${randomUUID()}`, "Bonjour")])).toBe(1);
    const [open] = await listWhatsAppReplies(f.ctx);
    await expect(sendStaffWhatsAppReply(f.ctx, { replyId: open!.reply.id, body: "Réponse" }, {
      config,
      send: async () => ({ ok: false, code: "429", title: "rate limited", retryable: true }),
    })).rejects.toMatchObject({ code: "sendFailed" });
    expect(await listWhatsAppReplies(f.ctx)).toHaveLength(1);
    const [failed] = await f.asSystem((tx) => tx.select().from(whatsappStaffMessages).where(eq(whatsappStaffMessages.inboundReplyId, open!.reply.id)));
    expect(failed).toMatchObject({ status: "failed", errorCode: "429" });

    await expect(sendStaffWhatsAppReply(f.ctx, { replyId: open!.reply.id, body: "Trop tard" }, {
      now: new Date(open!.reply.receivedAt.getTime() + 24 * 3_600_000), config,
      send: async () => ({ ok: true, providerMessageId: "never" }),
    })).rejects.toBeInstanceOf(WhatsAppReplyError);

    const clinic = await setup("Réponse locale", "clinic");
    expect(await applyWhatsAppReplies([clinic.event("text", `wamid.local.reply.${randomUUID()}`, "Bonjour")])).toBe(1);
    const [localOpen] = await listWhatsAppReplies(clinic.ctx);
    await expect(sendStaffWhatsAppReply(clinic.ctx, { replyId: localOpen!.reply.id, body: "Réponse" }, { config }))
      .rejects.toMatchObject({ code: "manualOnly" });
  });
});
