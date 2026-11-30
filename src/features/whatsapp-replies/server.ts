import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import { requireModule, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import { appointments, organizations, outboundMessages, patients, whatsappReplies, whatsappStaffMessages } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { sendWhatsAppText, whatsAppConfig, type SendResult, type WhatsAppConfig, type WhatsAppReplyEvent } from "@/server/whatsapp";
import { recordFreedWaitlistSlot } from "@/features/waitlist/slots";

export class WhatsAppReplyError extends Error {
  constructor(public readonly code: "notConfigured" | "expired" | "alreadyHandled" | "manualOnly" | "unavailable" | "sendFailed") {
    super(code);
  }
}

type TextSender = (config: WhatsAppConfig, input: { toE164: string; body: string }) => Promise<SendResult>;

export async function applyWhatsAppReplies(events: WhatsAppReplyEvent[]) {
  let matched = 0;
  for (const event of events) {
    const [target] = await withDbContext({ actorType: "system" }, (tx) => tx.execute<{
      organization_id: string; outbound_message_id: string; patient_id: string; appointment_id: string | null; data_home: "cloud" | "clinic";
    }>(sql`select * from app_private.whatsapp_reply_target(${event.outboundId}::uuid, ${event.contextId}, ${event.fromE164})`));
    if (!target) continue;
    const inserted = await withDbContext({ organizationId: target.organization_id, actorType: "system" }, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${event.providerMessageId}))`);
      if ((await tx.select({ id: whatsappReplies.id }).from(whatsappReplies).where(eq(whatsappReplies.providerMessageId, event.providerMessageId))).length) return false;
      const [appointment] = target.appointment_id ? await tx.select().from(appointments).where(eq(appointments.id, target.appointment_id)).for("update") : [];
      let outcome: "applied" | "already" | "not_applicable" | "manual" | "none" = target.data_home === "clinic" ? "manual" : "none";
      if (target.data_home === "cloud") {
        if (event.kind === "stop") {
          await tx.update(patients).set({ communicationPrefs: sql`${patients.communicationPrefs} || '{"transactionalAllowed":false}'::jsonb`, updatedAt: new Date() }).where(eq(patients.id, target.patient_id));
          outcome = "applied";
        } else if (!appointment) outcome = "not_applicable";
        else if (event.kind === "confirm") {
          if (appointment.confirmationStatus === "confirmed") outcome = "already";
          else if (appointment.schedulingStatus !== "booked" || appointment.visitStatus !== "not_arrived" || appointment.startsAt <= new Date()) outcome = "not_applicable";
          else { await tx.update(appointments).set({ confirmationStatus: "confirmed", updatedAt: new Date(), version: sql`${appointments.version} + 1` }).where(eq(appointments.id, appointment.id)); outcome = "applied"; }
        } else if (event.kind === "cancel") {
          if (appointment.schedulingStatus === "cancelled") outcome = "already";
          else if (appointment.schedulingStatus !== "booked" || appointment.visitStatus !== "not_arrived" || appointment.startsAt <= new Date()) outcome = "not_applicable";
          else {
            await recordFreedWaitlistSlot(tx, appointment, "whatsapp_cancel", null);
            await tx.update(appointments).set({ schedulingStatus: "cancelled", confirmationStatus: "declined", cancellationReason: "WhatsApp", cancelledAt: new Date(), updatedAt: new Date(), version: sql`${appointments.version} + 1` }).where(eq(appointments.id, appointment.id));
            outcome = "applied";
          }
        } else if (event.kind === "change") {
          if (appointment.confirmationStatus === "reschedule_requested") outcome = "already";
          else if (appointment.schedulingStatus !== "booked" || appointment.visitStatus !== "not_arrived" || appointment.startsAt <= new Date()) outcome = "not_applicable";
          else { await tx.update(appointments).set({ confirmationStatus: "reschedule_requested", updatedAt: new Date(), version: sql`${appointments.version} + 1` }).where(eq(appointments.id, appointment.id)); outcome = "applied"; }
        }
      }
      const automatic = target.data_home === "cloud" && ["confirm", "cancel", "stop"].includes(event.kind);
      const [reply] = await tx.insert(whatsappReplies).values({
        organizationId: target.organization_id, patientId: target.patient_id, appointmentId: target.appointment_id,
        outboundMessageId: target.outbound_message_id, providerMessageId: event.providerMessageId, kind: event.kind,
        outcome, body: event.body, receivedAt: event.receivedAt, handledAt: automatic ? new Date() : null,
      }).returning({ id: whatsappReplies.id });
      await audit(tx, { organizationId: target.organization_id, actorType: "patient", action: `whatsapp.reply.${event.kind}`,
        entityType: "whatsapp_reply", entityId: reply!.id, patientId: target.patient_id,
        metadata: { appointmentId: target.appointment_id, outcome } });
      return true;
    });
    if (inserted) matched += 1;
  }
  return matched;
}

export async function listWhatsAppReplies(ctx: ClinicContext, openOnly = true) {
  requireModule(ctx, "whatsapp_reminders");
  requirePermission(ctx, "patient.followup");
  return tenantTx(ctx, (tx) => tx.select({ reply: whatsappReplies, firstName: patients.firstName, lastName: patients.lastName, startsAt: appointments.startsAt, toE164: outboundMessages.toE164, dataHome: organizations.dataHome })
    .from(whatsappReplies).innerJoin(patients, eq(patients.id, whatsappReplies.patientId))
    .leftJoin(appointments, eq(appointments.id, whatsappReplies.appointmentId))
    .leftJoin(outboundMessages, eq(outboundMessages.id, whatsappReplies.outboundMessageId))
    .innerJoin(organizations, eq(organizations.id, whatsappReplies.organizationId))
    .where(openOnly ? isNull(whatsappReplies.handledAt) : undefined).orderBy(desc(whatsappReplies.receivedAt)).limit(200));
}

/** Answers an inbound message in Meta's 24-hour customer-service window, then closes that inbox item. */
export async function sendStaffWhatsAppReply(
  ctx: ClinicContext,
  input: { replyId: string; body: string },
  opts: { now?: Date; config?: WhatsAppConfig | null; send?: TextSender } = {},
) {
  requireModule(ctx, "whatsapp_reminders");
  requirePermission(ctx, "patient.followup");
  const body = input.body.trim();
  if (!/^[0-9a-f-]{36}$/i.test(input.replyId) || !body || body.length > 2000) throw new WhatsAppReplyError("unavailable");
  const config = opts.config === undefined ? whatsAppConfig() : opts.config;
  if (!config) throw new WhatsAppReplyError("notConfigured");
  const now = opts.now ?? new Date();
  const queued = await tenantTx(ctx, async (tx) => {
    const [reply] = await tx.select().from(whatsappReplies).where(eq(whatsappReplies.id, input.replyId)).for("update");
    if (!reply?.outboundMessageId) throw new WhatsAppReplyError("unavailable");
    const [[messageTarget], [organization]] = await Promise.all([
      tx.select({ toE164: outboundMessages.toE164 }).from(outboundMessages).where(eq(outboundMessages.id, reply.outboundMessageId)).limit(1),
      tx.select({ dataHome: organizations.dataHome }).from(organizations).where(eq(organizations.id, ctx.organizationId)).limit(1),
    ]);
    if (!messageTarget?.toE164 || !organization) throw new WhatsAppReplyError("unavailable");
    if (organization.dataHome !== "cloud") throw new WhatsAppReplyError("manualOnly");
    if (reply.handledAt) throw new WhatsAppReplyError("alreadyHandled");
    if (reply.receivedAt.getTime() + 24 * 3_600_000 <= now.getTime()) throw new WhatsAppReplyError("expired");
    const [message] = await tx.insert(whatsappStaffMessages).values({
      organizationId: ctx.organizationId,
      inboundReplyId: reply.id,
      patientId: reply.patientId,
      sentByUserId: ctx.userId,
      toE164: messageTarget.toE164,
      body,
    }).returning({ id: whatsappStaffMessages.id, patientId: whatsappStaffMessages.patientId, toE164: whatsappStaffMessages.toE164 });
    await audit(tx, { organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
      action: "whatsapp.staff_reply.queued", entityType: "whatsapp_staff_message", entityId: message!.id,
      patientId: message!.patientId, metadata: { inboundReplyId: reply.id } });
    return message!;
  }).catch((error: unknown) => {
    if (error instanceof WhatsAppReplyError) throw error;
    if (String(error).includes("whatsapp_staff_messages_active_reply_uq")) throw new WhatsAppReplyError("alreadyHandled");
    throw error;
  });

  const result = await (opts.send ?? sendWhatsAppText)(config, { toE164: queued.toE164, body });
  await tenantTx(ctx, async (tx) => {
    if (result.ok) {
      await tx.update(whatsappStaffMessages).set({ status: "sent", providerMessageId: result.providerMessageId, sentAt: now })
        .where(and(eq(whatsappStaffMessages.id, queued.id), eq(whatsappStaffMessages.status, "queued")));
      await tx.update(whatsappReplies).set({ handledAt: now, handledByUserId: ctx.userId })
        .where(and(eq(whatsappReplies.id, input.replyId), isNull(whatsappReplies.handledAt)));
      await audit(tx, { organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
        action: "whatsapp.staff_reply.sent", entityType: "whatsapp_staff_message", entityId: queued.id,
        patientId: queued.patientId, metadata: { inboundReplyId: input.replyId } });
      await audit(tx, { organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
        action: "whatsapp.reply.handled", entityType: "whatsapp_reply", entityId: input.replyId, patientId: queued.patientId });
    } else {
      await tx.update(whatsappStaffMessages).set({ status: "failed", errorCode: result.code, errorTitle: result.title })
        .where(and(eq(whatsappStaffMessages.id, queued.id), eq(whatsappStaffMessages.status, "queued")));
      await audit(tx, { organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
        action: "whatsapp.staff_reply.failed", entityType: "whatsapp_staff_message", entityId: queued.id,
        patientId: queued.patientId, metadata: { inboundReplyId: input.replyId, code: result.code } });
    }
  });
  if (!result.ok) throw new WhatsAppReplyError("sendFailed");
  return { id: queued.id, providerMessageId: result.providerMessageId };
}

export async function markWhatsAppReplyHandled(ctx: ClinicContext, id: string) {
  requireModule(ctx, "whatsapp_reminders");
  requirePermission(ctx, "patient.followup");
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx.update(whatsappReplies).set({ handledAt: new Date(), handledByUserId: ctx.userId })
      .where(and(eq(whatsappReplies.id, id), isNull(whatsappReplies.handledAt))).returning({ patientId: whatsappReplies.patientId });
    if (!row) return false;
    await audit(tx, { organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId, action: "whatsapp.reply.handled",
      entityType: "whatsapp_reply", entityId: id, patientId: row.patientId });
    return true;
  });
}
