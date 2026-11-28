import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import { requireModule, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import { appointments, patients, whatsappReplies } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import type { WhatsAppReplyEvent } from "@/server/whatsapp";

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
          else { await tx.update(appointments).set({ schedulingStatus: "cancelled", confirmationStatus: "declined", cancellationReason: "WhatsApp", cancelledAt: new Date(), updatedAt: new Date(), version: sql`${appointments.version} + 1` }).where(eq(appointments.id, appointment.id)); outcome = "applied"; }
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
  return tenantTx(ctx, (tx) => tx.select({ reply: whatsappReplies, firstName: patients.firstName, lastName: patients.lastName, startsAt: appointments.startsAt })
    .from(whatsappReplies).innerJoin(patients, eq(patients.id, whatsappReplies.patientId))
    .leftJoin(appointments, eq(appointments.id, whatsappReplies.appointmentId))
    .where(openOnly ? isNull(whatsappReplies.handledAt) : undefined).orderBy(desc(whatsappReplies.receivedAt)).limit(200));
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
