import "server-only";

import { and, eq, ne, sql } from "drizzle-orm";
import { todayInZone } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import { appointments, encounters } from "@/server/db/schema";

/**
 * The encounter of a visit: one per appointment, opened by the first clinical record taken during that visit
 * (vital, problem, note) and reused by the next ones. Returns null when the appointment is not this patient's
 * or was cancelled; callers turn that into their own error. Must run inside the caller's tenant transaction.
 */
export async function visitEncounterFor(tx: Tx, ctx: ClinicContext, appointmentId: string, patientId: string): Promise<string | null> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`encounter:${ctx.organizationId}:${appointmentId}`}, 0))`);
  const [existing] = await tx.select({ id: encounters.id, patientId: encounters.patientId }).from(encounters)
    .where(eq(encounters.appointmentId, appointmentId)).limit(1);
  if (existing) return existing.patientId === patientId ? existing.id : null;

  const [appointment] = await tx.select({ branchId: appointments.branchId, providerId: appointments.providerId, startsAt: appointments.startsAt })
    .from(appointments)
    .where(and(eq(appointments.id, appointmentId), eq(appointments.patientId, patientId), ne(appointments.schedulingStatus, "cancelled")))
    .limit(1);
  if (!appointment) return null;

  const [encounter] = await tx.insert(encounters).values({
    organizationId: ctx.organizationId,
    patientId,
    appointmentId,
    branchId: appointment.branchId,
    primaryProviderId: appointment.providerId,
    serviceDate: todayInZone(ctx.organization.timezone, appointment.startsAt),
    status: "open",
    createdByUserId: ctx.userId,
  }).returning({ id: encounters.id });
  await audit(tx, {
    organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
    action: "encounter.opened", entityType: "encounter", entityId: encounter!.id, patientId, metadata: { appointmentId },
  });
  return encounter!.id;
}
