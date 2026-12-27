import "server-only";

import { and, asc, desc, eq, gte, isNull, lt, ne, sql } from "drizzle-orm";
import { addDays, zonedToUtc } from "@/lib/dates";
import { activeAllergiesFor } from "@/features/medical-record/server";
import { audit } from "@/server/audit";
import { can, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import {
  appointments,
  appointmentTypes,
  clinicalFiles,
  clinicalNotes,
  encounters,
  inventoryItems,
  memberships,
  patientAlerts,
  patients,
  performedProcedures,
  procedureConsumptions,
  services,
  treatmentPlanConversions,
  treatmentPlanItems,
  treatmentPlans,
  treatmentPlanVersions,
  users,
} from "@/server/db/schema";

/**
 * One read model for a chairside visit. It only assembles existing source
 * records: clinicians still approve notes, procedures, traceability and
 * outbound messages in their dedicated workflows.
 */
export async function getVisitCockpit(ctx: ClinicContext, patientId: string, serviceDate: string) {
  requirePermission(ctx, "patient.read");
  requirePermission(ctx, "clinical.read");

  return tenantTx(ctx, async (tx) => {
    const [patient] = await tx
      .select({
        id: patients.id,
        patientNumber: patients.patientNumber,
        firstName: patients.firstName,
        lastName: patients.lastName,
        firstNameAr: patients.firstNameAr,
        lastNameAr: patients.lastNameAr,
        birthDate: patients.birthDate,
        preferredLocale: patients.preferredLocale,
        status: patients.status,
      })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);
    if (!patient) return null;

    const alerts = await tx
      .select({
        id: patientAlerts.id,
        kind: patientAlerts.kind,
        severity: patientAlerts.severity,
        label: patientAlerts.label,
        details: patientAlerts.details,
      })
      .from(patientAlerts)
      .where(and(eq(patientAlerts.patientId, patientId), isNull(patientAlerts.resolvedAt)))
      .orderBy(desc(patientAlerts.severity), desc(patientAlerts.createdAt));
    const allergies = await activeAllergiesFor(tx, patientId);

    const start = zonedToUtc(serviceDate, "00:00", ctx.organization.timezone);
    const end = zonedToUtc(addDays(serviceDate, 1), "00:00", ctx.organization.timezone);
    const appointmentRows = can(ctx, "appointment.read")
      ? await tx
          .select({
            id: appointments.id,
            startsAt: appointments.startsAt,
            endsAt: appointments.endsAt,
            confirmationStatus: appointments.confirmationStatus,
            visitStatus: appointments.visitStatus,
            providerName: memberships.displayName,
            providerTitle: memberships.title,
            typeName: appointmentTypes.name,
          })
          .from(appointments)
          .innerJoin(memberships, eq(memberships.id, appointments.providerId))
          .leftJoin(appointmentTypes, eq(appointmentTypes.id, appointments.appointmentTypeId))
          .where(
            and(
              eq(appointments.patientId, patientId),
              ne(appointments.schedulingStatus, "cancelled"),
              gte(appointments.startsAt, start),
              lt(appointments.startsAt, end),
            ),
          )
          .orderBy(asc(appointments.startsAt))
      : [];

    const plannedItems = can(ctx, "treatment_plan.read")
      ? await tx
          .select({
            id: treatmentPlanItems.id,
            planId: treatmentPlans.id,
            title: treatmentPlanVersions.title,
            serviceSnapshot: treatmentPlanItems.serviceSnapshot,
            toothNumber: treatmentPlanItems.toothNumber,
            surfaces: treatmentPlanItems.surfaces,
            arch: treatmentPlanItems.arch,
            quadrant: treatmentPlanItems.quadrant,
            quantity: treatmentPlanItems.quantity,
          })
          .from(treatmentPlanItems)
          .innerJoin(treatmentPlanVersions, eq(treatmentPlanVersions.id, treatmentPlanItems.versionId))
          .innerJoin(
            treatmentPlans,
            and(
              eq(treatmentPlans.id, treatmentPlanVersions.planId),
              eq(treatmentPlans.currentVersion, treatmentPlanVersions.versionNumber),
            ),
          )
          .leftJoin(treatmentPlanConversions, eq(treatmentPlanConversions.itemId, treatmentPlanItems.id))
          .where(
            and(
              eq(treatmentPlans.patientId, patientId),
              eq(treatmentPlans.status, "accepted"),
              isNull(treatmentPlanConversions.id),
            ),
          )
          .orderBy(desc(treatmentPlans.updatedAt), asc(treatmentPlanItems.sortOrder))
      : [];

    const notes = await tx
      .select({
        id: clinicalNotes.id,
        kind: clinicalNotes.kind,
        status: clinicalNotes.status,
        serviceDate: clinicalNotes.serviceDate,
        currentVersion: clinicalNotes.currentVersion,
        providerName: memberships.displayName,
        providerTitle: memberships.title,
        updatedAt: clinicalNotes.updatedAt,
        createdAt: clinicalNotes.createdAt,
        encounterId: clinicalNotes.encounterId,
      })
      .from(clinicalNotes)
      .innerJoin(memberships, eq(memberships.id, clinicalNotes.providerId))
      .where(
        and(
          eq(clinicalNotes.patientId, patientId),
          eq(clinicalNotes.serviceDate, serviceDate),
          ne(clinicalNotes.status, "discarded"),
        ),
      )
      .orderBy(desc(clinicalNotes.updatedAt));

    const procedures = await tx
      .select({
        id: performedProcedures.id,
        serviceId: performedProcedures.serviceId,
        categoryId: services.categoryId,
        serviceSnapshot: performedProcedures.serviceSnapshot,
        toothNumber: performedProcedures.toothNumber,
        surfaces: performedProcedures.surfaces,
        arch: performedProcedures.arch,
        quadrant: performedProcedures.quadrant,
        quantity: performedProcedures.quantity,
        providerName: memberships.displayName,
        providerTitle: memberships.title,
      })
      .from(performedProcedures)
      .innerJoin(services, eq(services.id, performedProcedures.serviceId))
      .innerJoin(memberships, eq(memberships.id, performedProcedures.performingProviderId))
      .where(
        and(
          eq(performedProcedures.patientId, patientId),
          eq(performedProcedures.serviceDate, serviceDate),
          eq(performedProcedures.status, "completed"),
        ),
      )
      .orderBy(desc(performedProcedures.createdAt));

    const pendingConsumptions = can(ctx, "inventory.manage") || can(ctx, "clinical.write")
      ? await tx
          .select({
            id: procedureConsumptions.id,
            performedProcedureId: procedureConsumptions.performedProcedureId,
            itemName: inventoryItems.name,
            itemUnit: inventoryItems.unit,
            quantity: procedureConsumptions.quantity,
            note: procedureConsumptions.note,
            serviceSnapshot: performedProcedures.serviceSnapshot,
          })
          .from(procedureConsumptions)
          .innerJoin(performedProcedures, eq(performedProcedures.id, procedureConsumptions.performedProcedureId))
          .innerJoin(inventoryItems, eq(inventoryItems.id, procedureConsumptions.itemId))
          .where(
            and(
              eq(performedProcedures.patientId, patientId),
              eq(procedureConsumptions.status, "pending"),
            ),
          )
          .orderBy(asc(procedureConsumptions.createdAt))
      : [];

    const [fileSummary] = can(ctx, "clinical.images.read")
      ? await tx
          .select({
            count: sql<number>`count(*)::int`,
            latestClinicalDate: sql<string | null>`max(${clinicalFiles.clinicalDate})`,
          })
          .from(clinicalFiles)
          .where(eq(clinicalFiles.patientId, patientId))
      : [];

    const activeAppointment =
      appointmentRows.find((row) => row.visitStatus === "in_treatment") ??
      appointmentRows.find((row) => row.visitStatus === "waiting" || row.visitStatus === "arrived") ??
      appointmentRows.find((row) => row.visitStatus !== "completed") ??
      appointmentRows[0] ??
      null;

    // The visit's encounter (opened by its first clinical record), with who closed it.
    const [encounter] = activeAppointment
      ? await tx
          .select({ id: encounters.id, status: encounters.status, completedAt: encounters.completedAt, closedBy: users.fullName })
          .from(encounters)
          .leftJoin(users, eq(users.id, encounters.closedByUserId))
          .where(and(eq(encounters.appointmentId, activeAppointment.id), eq(encounters.patientId, patientId)))
          .limit(1)
      : [];
    const closedAt = encounter?.status === "completed" && encounter.closedBy ? encounter.completedAt : null;

    return {
      patient,
      alerts,
      encounter: encounter ? { id: encounter.id, closed: closedAt !== null, closedAt, closedBy: encounter.closedBy } : null,
      allergies,
      appointment: activeAppointment,
      plannedItems,
      // A note of a closed visit written after its closing is an addendum.
      notes: notes.map((note) => ({ ...note, addendum: closedAt !== null && note.encounterId === encounter?.id && note.createdAt > closedAt })),
      procedures,
      pendingConsumptions,
      fileSummary: fileSummary ?? null,
    };
  });
}

export class VisitClosingError extends Error {
  constructor(public readonly code: "attestationRequired" | "nothingToClose" | "alreadyClosed" | "notesUnsigned") {
    super(code);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Closes a visit: the practitioner attests that its record is complete. Every note of the visit must be signed (or
 * discarded) first; a note written by a member who cannot sign waits for a co-signature. A closed visit never
 * reopens: what is added later shows as an addendum.
 */
export async function closeVisit(ctx: ClinicContext, patientId: string, appointmentId: string, attested: boolean) {
  requirePermission(ctx, "clinical.sign");
  if (!attested) throw new VisitClosingError("attestationRequired");
  if (!UUID.test(patientId) || !UUID.test(appointmentId)) throw new VisitClosingError("nothingToClose");
  return tenantTx(ctx, async (tx) => {
    // Same lock as the encounter's opening, so a record cannot slip in while the visit closes.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`encounter:${ctx.organizationId}:${appointmentId}`}, 0))`);
    const [encounter] = await tx.select().from(encounters)
      .where(and(eq(encounters.appointmentId, appointmentId), eq(encounters.patientId, patientId))).limit(1).for("update");
    if (!encounter) throw new VisitClosingError("nothingToClose");
    if (encounter.closedByUserId) throw new VisitClosingError("alreadyClosed");
    if (encounter.status !== "open") throw new VisitClosingError("nothingToClose");
    const [unsigned] = await tx.select({ count: sql<number>`count(*)::int` }).from(clinicalNotes)
      .where(and(eq(clinicalNotes.encounterId, encounter.id), sql`${clinicalNotes.status} in ('draft', 'in_review')`));
    if (Number(unsigned?.count ?? 0) > 0) throw new VisitClosingError("notesUnsigned");
    await tx.update(encounters).set({ status: "completed", completedAt: new Date(), closedByUserId: ctx.userId }).where(eq(encounters.id, encounter.id));
    await audit(tx, {
      organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
      action: "encounter.closed", entityType: "encounter", entityId: encounter.id, patientId, metadata: { appointmentId },
    });
    return encounter.id;
  });
}
