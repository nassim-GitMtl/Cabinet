import "server-only";

import { and, asc, eq, isNotNull, lte, sql } from "drizzle-orm";
import { listAppointments } from "@/features/agenda/server";
import type { VisitStatus } from "@/features/agenda/server";
import { isLate } from "@/features/agenda/status";
import { countResultsToReviewIn } from "@/features/diagnostics/server";
import { countVaccinationReminders } from "@/features/follow-ups/server";
import { MEDICAL_DOCUMENT_KINDS, type MedicalDocumentKind } from "@/features/medical-documents/model";
import { countNotesToCosignIn } from "@/features/notes/server";
import { patientDisplayName } from "@/features/patients/display";
import { addDays, currentTimeInZone, timeInZone, zonedToUtc } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { can, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import { clinicalNotes, encounters, memberships, patients } from "@/server/db/schema";
import type { LocalizedText } from "@/server/db/schema/_shared";
import { requireSpecialtyPermission } from "@/specialties/access";
import { generalMedicineManifest } from "../manifest";
import { listDueInr } from "./follow-up";
import { listDueChecks } from "./monitoring";

/** Rows listed per block; the total is still counted. */
export const DASHBOARD_ROWS = 8;
/** Diagnoses are counted over this many days, today included. */
export const DIAGNOSIS_DAYS = 90;
const TOP_DIAGNOSES = 5;

export type DashboardAppointment = {
  id: string;
  patientId: string;
  patientName: string;
  time: string;
  visitStatus: VisitStatus;
  confirmationStatus: "pending" | "confirmed" | "declined" | "reschedule_requested";
  /** Not arrived after the booked time (same rule as Reception). */
  late: boolean;
  typeName: LocalizedText | null;
  /** Shown when the dashboard covers every practitioner. */
  providerName: string | null;
};
export type OpenVisit = {
  encounterId: string;
  appointmentId: string;
  patientId: string;
  patientName: string;
  serviceDate: string;
  /** Notes of the visit still in draft or waiting for a co-signature: the visit cannot close before they are signed. */
  unsignedNotes: number;
};
export type DraftNote = { id: string; patientId: string; patientName: string; serviceDate: string; kind: string };
export type PracticeDashboard = {
  /** True when the dashboard is this practitioner's own; false for a member who is not a practitioner (whole clinic). */
  mine: boolean;
  today: { appointments: DashboardAppointment[]; completed: number } | null;
  openVisits: { rows: OpenVisit[]; total: number } | null;
  drafts: { rows: DraftNote[]; total: number } | null;
  resultsToReview: number | null;
  notesToCosign: number | null;
  followUps: { late: number; soon: number; truncated: boolean };
  vaccinationReminders: number | null;
  /** Documents issued since the first of the month and not cancelled, by kind (most issued first). */
  documents: { kind: MedicalDocumentKind; count: number }[];
  /** Visit diagnoses (primary or secondary) recorded over the last DIAGNOSIS_DAYS days, grouped by code or by label. */
  diagnoses: { label: string; code: string | null; count: number }[];
};

const readAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, generalMedicineManifest.key, generalMedicineManifest.permissions.read);
  requirePermission(ctx, "clinical.read");
  requirePermission(ctx, "patient.read");
};

const total = sql<number>`(count(*) over ())::int`;

/**
 * The general practitioner's day (docs/MEDICAL-CATALOG.md §2): today's patients, what waits for a signature, the
 * worklists that need a look, and the month's documents and frequent diagnoses. A practitioner sees their own; a member
 * who is not a practitioner (an assistant, a manager) sees the whole clinic. Each block follows its own permission.
 */
export async function getPracticeDashboard(ctx: ClinicContext, today: string): Promise<PracticeDashboard> {
  readAccess(ctx);
  const tz = ctx.organization.timezone;
  const canSign = can(ctx, "clinical.sign");

  const [isProvider] = await tenantTx(ctx, (tx) =>
    tx.select({ id: memberships.id }).from(memberships)
      .where(and(eq(memberships.id, ctx.membershipId), eq(memberships.isProvider, true), eq(memberships.status, "active"))).limit(1));
  const mine = !!isProvider;
  const providerId = mine ? ctx.membershipId : null;

  const appointmentsPromise = can(ctx, "appointment.read")
    ? listAppointments(ctx, zonedToUtc(today, "00:00", tz), zonedToUtc(addDays(today, 1), "00:00", tz), { providerId })
    : Promise.resolve(null);
  const filters = { today, providerId };
  const followUpsPromise = Promise.all([listDueChecks(ctx, filters), listDueInr(ctx, filters)]);
  const vaccinationPromise = can(ctx, "patient.followup") ? countVaccinationReminders(ctx, today) : Promise.resolve(null);

  const blocksPromise = tenantTx(ctx, async (tx) => {
    const [openVisits, drafts, resultsToReview, notesToCosign, documents, diagnoses] = await Promise.all([
      // Visits opened by a clinical record and not closed yet; closing needs clinical.sign.
      canSign
        ? tx.select({
            encounterId: encounters.id, appointmentId: encounters.appointmentId, patientId: encounters.patientId,
            serviceDate: encounters.serviceDate, firstName: patients.firstName, lastName: patients.lastName,
            unsignedNotes: sql<number>`(select count(*)::int from clinical_notes n
              where n.encounter_id = ${encounters.id} and n.status in ('draft', 'in_review'))`,
            total,
          })
            .from(encounters)
            .innerJoin(patients, eq(patients.id, encounters.patientId))
            .where(and(
              eq(encounters.status, "open"), isNotNull(encounters.appointmentId), lte(encounters.serviceDate, today),
              providerId ? eq(encounters.primaryProviderId, providerId) : undefined,
            ))
            .orderBy(asc(encounters.serviceDate), asc(encounters.createdAt))
            .limit(DASHBOARD_ROWS)
        : null,
      // My own drafts, whoever the responsible practitioner is.
      can(ctx, "clinical.write")
        ? tx.select({
            id: clinicalNotes.id, patientId: clinicalNotes.patientId, serviceDate: clinicalNotes.serviceDate, kind: clinicalNotes.kind,
            firstName: patients.firstName, lastName: patients.lastName, total,
          })
            .from(clinicalNotes)
            .innerJoin(patients, eq(patients.id, clinicalNotes.patientId))
            .where(and(eq(clinicalNotes.status, "draft"), eq(clinicalNotes.authorUserId, ctx.userId)))
            .orderBy(asc(clinicalNotes.serviceDate), asc(clinicalNotes.createdAt))
            .limit(DASHBOARD_ROWS)
        : null,
      // Both counts are the practitioner's own (results they ordered, notes naming them), as in the notification badge.
      canSign && mine ? countResultsToReviewIn(tx, ctx) : null,
      canSign && mine ? countNotesToCosignIn(tx, ctx) : null,
      tx.execute<{ kind: MedicalDocumentKind; count: number }>(sql`
        select d.kind::text as kind, count(*)::int as count
          from medical_documents d
         where d.issued_on between ${`${today.slice(0, 7)}-01`}::date and ${today}::date
           and not exists (select 1 from medical_document_events e where e.document_id = d.id and e.kind = 'cancelled')
           ${providerId ? sql`and d.provider_id = ${providerId}::uuid` : sql``}
         group by d.kind
         order by count(*) desc, d.kind`),
      // The current snapshot of each diagnosis (corrections included), counted once, from its first recording.
      tx.execute<{ label: string; code: string | null; count: number }>(sql`
        with current_problems as (
          select distinct on (e.problem_id) e.problem_id, e.diagnosis_role, e.label, e.code_system, e.code, e.provider_id
            from patient_problem_events e
           order by e.problem_id, e.recorded_at desc, e.created_at desc, e.id desc
        ), first_recorded as (
          select e.problem_id, min(e.recorded_at) as recorded_at from patient_problem_events e group by e.problem_id
        )
        select mode() within group (order by c.label) as label, max(c.code) as code, count(*)::int as count
          from current_problems c
          join first_recorded f on f.problem_id = c.problem_id
         where c.diagnosis_role in ('primary', 'secondary')
           and f.recorded_at >= ${zonedToUtc(addDays(today, 1 - DIAGNOSIS_DAYS), "00:00", tz).toISOString()}::timestamptz
           ${providerId ? sql`and c.provider_id = ${providerId}::uuid` : sql``}
         group by case when nullif(trim(c.code), '') is not null
                       then 'code:' || coalesce(lower(trim(c.code_system)), '') || ':' || upper(trim(c.code))
                       else 'label:' || lower(trim(c.label)) end
         order by count(*) desc, label
         limit ${TOP_DIAGNOSES}`),
    ]);
    return { openVisits, drafts, resultsToReview, notesToCosign, documents, diagnoses };
  });

  const [appointments, [checks, inr], vaccinationReminders, blocks] = await Promise.all([
    appointmentsPromise, followUpsPromise, vaccinationPromise, blocksPromise,
  ]);
  const followUpRows = [...checks.rows, ...inr.rows];
  const nowTime = currentTimeInZone(tz);
  return {
    mine,
    today: appointments ? {
      appointments: appointments.map((row) => ({
        id: row.id, patientId: row.patientId, patientName: patientDisplayName(row), time: timeInZone(row.startsAt, tz),
        visitStatus: row.visitStatus, confirmationStatus: row.confirmationStatus,
        late: isLate({ visitStatus: row.visitStatus, startTime: timeInZone(row.startsAt, tz), date: today }, today, nowTime),
        typeName: row.typeName, providerName: mine ? null : withTitle(row.providerTitle, row.providerName),
      })),
      completed: appointments.filter((row) => row.visitStatus === "completed").length,
    } : null,
    openVisits: blocks.openVisits ? {
      rows: blocks.openVisits.map((row) => ({
        encounterId: row.encounterId, appointmentId: row.appointmentId!, patientId: row.patientId, patientName: patientDisplayName(row),
        serviceDate: row.serviceDate, unsignedNotes: Number(row.unsignedNotes),
      })),
      total: Number(blocks.openVisits[0]?.total ?? 0),
    } : null,
    drafts: blocks.drafts ? {
      rows: blocks.drafts.map((row) => ({
        id: row.id, patientId: row.patientId, patientName: patientDisplayName(row), serviceDate: row.serviceDate, kind: row.kind,
      })),
      total: Number(blocks.drafts[0]?.total ?? 0),
    } : null,
    resultsToReview: blocks.resultsToReview,
    notesToCosign: blocks.notesToCosign,
    followUps: {
      late: followUpRows.filter((row) => row.dueOn < today).length,
      soon: followUpRows.filter((row) => row.dueOn >= today).length,
      truncated: checks.truncated || inr.truncated,
    },
    vaccinationReminders,
    documents: blocks.documents
      .filter((row): row is { kind: MedicalDocumentKind; count: number } => (MEDICAL_DOCUMENT_KINDS as readonly string[]).includes(row.kind))
      .map((row) => ({ kind: row.kind, count: Number(row.count) })),
    diagnoses: blocks.diagnoses.map((row) => ({ label: row.label, code: row.code, count: Number(row.count) })),
  };
}
