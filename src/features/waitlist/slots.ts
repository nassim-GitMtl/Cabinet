import { and, eq } from "drizzle-orm";
import type { InferSelectModel } from "drizzle-orm";
import type { Tx } from "@/server/db/client";
import { appointments, waitlistSlots } from "@/server/db/schema";

type Appointment = InferSelectModel<typeof appointments>;

/**
 * Records capacity released by an appointment change in the same transaction.
 * Past capacity is intentionally ignored: it can no longer be offered safely.
 */
export async function recordFreedWaitlistSlot(
  tx: Tx,
  appointment: Appointment,
  reason: "cancelled" | "no_show" | "rescheduled" | "whatsapp_cancel",
  actorUserId: string | null,
) {
  if (appointment.endsAt <= new Date()) return null;
  const [existing] = await tx
    .select({ id: waitlistSlots.id })
    .from(waitlistSlots)
    .where(and(
      eq(waitlistSlots.sourceAppointmentId, appointment.id),
      eq(waitlistSlots.startsAt, appointment.startsAt),
      eq(waitlistSlots.endsAt, appointment.endsAt),
    ))
    .limit(1);
  if (existing) return existing.id;
  const [slot] = await tx.insert(waitlistSlots).values({
    organizationId: appointment.organizationId,
    sourceAppointmentId: appointment.id,
    branchId: appointment.branchId,
    providerId: appointment.providerId,
    appointmentTypeId: appointment.appointmentTypeId,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    reason,
    createdByUserId: actorUserId,
  }).returning({ id: waitlistSlots.id });
  return slot!.id;
}
