import "server-only";

import { addMonths } from "@/lib/dates";
import { desc, eq, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import { tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import { medicationReviews, memberships, patients, screeningRecords } from "@/server/db/schema";
import type { ScreeningCode } from "../codes";
import { checkState, type CheckState } from "../monitoring";
import { lastScreenings, POLYPHARMACY_THRESHOLD, SCREENING_PAST_YEARS } from "../prevention";
import type { MedicationReviewInput, ScreeningRecordInput } from "../schemas/follow-up";
import { activeProvider, checkPastDate, decideAccess, FollowUpError, readAccess, recordAccess, staff } from "./follow-up";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHOWN = 10;
/** How far ahead a next medication review may be set. */
const NEXT_REVIEW_MONTHS = 24;

async function requirePatient(tx: Tx, patientId: string) {
  if (!UUID.test(patientId)) throw new FollowUpError("patientUnavailable");
  const [patient] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.id, patientId)).limit(1);
  if (!patient) throw new FollowUpError("patientUnavailable");
}

/**
 * Treatments current in the patient's list (the clinical core's current treatments): the latest event of each medicine,
 * when it is active. Must run inside the caller's tenant transaction.
 */
export async function currentMedicineCount(tx: Tx, patientId: string) {
  const [row] = await tx.execute<{ count: number }>(sql`
    select count(*)::int as count from (
      select distinct on (medication_id) status from patient_medication_events
       where patient_id = ${patientId}
       order by medication_id, recorded_at desc, created_at desc, id desc
    ) latest where status = 'active'`);
  return Number(row?.count ?? 0);
}

/** Records a screening the patient had, as dated and reported. Assistants record it too. */
export async function addScreeningRecord(ctx: ClinicContext, patientId: string, input: ScreeningRecordInput, today: string) {
  recordAccess(ctx);
  if (input.doneOn > today) throw new FollowUpError("futureDate", "doneOn");
  if (input.doneOn < addMonths(today, -12 * SCREENING_PAST_YEARS)) throw new FollowUpError("dateOutOfRange", "doneOn");
  return tenantTx(ctx, async (tx) => {
    await requirePatient(tx, patientId);
    await activeProvider(tx, input.providerId);
    const [record] = await tx.insert(screeningRecords).values({
      organizationId: ctx.organizationId,
      patientId,
      code: input.code,
      customLabel: input.customLabel,
      doneOn: input.doneOn,
      approximate: input.approximate,
      result: input.result,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: screeningRecords.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.screening_recorded", entityType: "screening_record", entityId: record!.id, patientId,
    });
    return record!.id;
  });
}

export async function markScreeningRecordInError(ctx: ClinicContext, recordId: string, reason: string) {
  recordAccess(ctx);
  if (!UUID.test(recordId)) throw new FollowUpError("entryUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [record] = await tx.select({ patientId: screeningRecords.patientId, enteredInError: screeningRecords.enteredInError })
      .from(screeningRecords).where(eq(screeningRecords.id, recordId)).limit(1).for("update");
    if (!record || record.enteredInError) throw new FollowUpError("entryUnavailable");
    await tx.update(screeningRecords).set({ enteredInError: true, errorReason: reason }).where(eq(screeningRecords.id, recordId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.screening_entered_in_error", entityType: "screening_record", entityId: recordId,
      patientId: record.patientId,
    });
    return record.patientId;
  });
}

/** Records a review of the current treatments: the count is taken from the list at that moment. */
export async function addMedicationReview(ctx: ClinicContext, patientId: string, input: MedicationReviewInput, today: string) {
  decideAccess(ctx);
  checkPastDate(input.reviewedOn, today, "reviewedOn");
  if (input.nextReviewOn && input.nextReviewOn > addMonths(input.reviewedOn, NEXT_REVIEW_MONTHS)) {
    throw new FollowUpError("dateOutOfRange", "nextReviewOn");
  }
  return tenantTx(ctx, async (tx) => {
    await requirePatient(tx, patientId);
    await activeProvider(tx, input.providerId);
    const [review] = await tx.insert(medicationReviews).values({
      organizationId: ctx.organizationId,
      patientId,
      reviewedOn: input.reviewedOn,
      medicineCount: await currentMedicineCount(tx, patientId),
      changes: input.changes,
      nextReviewOn: input.nextReviewOn,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: medicationReviews.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.medication_review_recorded", entityType: "medication_review", entityId: review!.id, patientId,
    });
    return review!.id;
  });
}

export async function markMedicationReviewInError(ctx: ClinicContext, reviewId: string, reason: string) {
  decideAccess(ctx);
  if (!UUID.test(reviewId)) throw new FollowUpError("entryUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [review] = await tx.select({ patientId: medicationReviews.patientId, enteredInError: medicationReviews.enteredInError })
      .from(medicationReviews).where(eq(medicationReviews.id, reviewId)).limit(1).for("update");
    if (!review || review.enteredInError) throw new FollowUpError("entryUnavailable");
    await tx.update(medicationReviews).set({ enteredInError: true, errorReason: reason }).where(eq(medicationReviews.id, reviewId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.medication_review_entered_in_error", entityType: "medication_review", entityId: reviewId,
      patientId: review.patientId,
    });
    return review.patientId;
  });
}

export type ScreeningRecordView = {
  id: string;
  code: ScreeningCode;
  customLabel: string | null;
  doneOn: string;
  approximate: boolean;
  result: string | null;
  providerName: string;
  providerTitle: string | null;
  enteredInError: boolean;
  errorReason: string | null;
};

export type MedicationReviewView = {
  id: string;
  reviewedOn: string;
  medicineCount: number;
  changes: string | null;
  nextReviewOn: string | null;
  providerName: string;
  providerTitle: string | null;
  enteredInError: boolean;
  errorReason: string | null;
};

export type PatientPrevention = {
  /** One line per test with its last valid record, most recent first. */
  screenings: Array<{ key: string; last: ScreeningRecordView; count: number }>;
  /** Every record, newest first (the first SHOWN), and how many there are. */
  records: ScreeningRecordView[];
  recordCount: number;
  medicines: { count: number; polypharmacy: boolean };
  reviews: {
    entries: MedicationReviewView[];
    entryCount: number;
    /** The latest valid review: its next date is the one in force. */
    last: MedicationReviewView | null;
    nextState: CheckState | null;
  };
};

/** The patient's last screenings, current medicine count and medication reviews. */
export async function getPrevention(ctx: ClinicContext, patientId: string, today: string): Promise<PatientPrevention> {
  readAccess(ctx);
  const empty: PatientPrevention = {
    screenings: [], records: [], recordCount: 0, medicines: { count: 0, polypharmacy: false },
    reviews: { entries: [], entryCount: 0, last: null, nextState: null },
  };
  if (!UUID.test(patientId)) return empty;
  return tenantTx(ctx, async (tx) => {
    const [patient] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!patient) return empty;
    const [recordRows, reviewRows, count] = await Promise.all([
      tx.select({ row: screeningRecords, providerName: memberships.displayName, providerTitle: memberships.title })
        .from(screeningRecords).innerJoin(memberships, eq(memberships.id, screeningRecords.providerId))
        .where(eq(screeningRecords.patientId, patientId))
        .orderBy(desc(screeningRecords.doneOn), desc(screeningRecords.createdAt)),
      tx.select({ row: medicationReviews, providerName: memberships.displayName, providerTitle: memberships.title })
        .from(medicationReviews).innerJoin(memberships, eq(memberships.id, medicationReviews.providerId))
        .where(eq(medicationReviews.patientId, patientId))
        .orderBy(desc(medicationReviews.reviewedOn), desc(medicationReviews.createdAt)),
      currentMedicineCount(tx, patientId),
    ]);
    const records: ScreeningRecordView[] = recordRows.map(({ row, providerName, providerTitle }) => ({
      id: row.id, code: row.code as ScreeningCode, customLabel: row.customLabel, doneOn: row.doneOn, approximate: row.approximate,
      result: row.result, providerName, providerTitle, enteredInError: row.enteredInError, errorReason: row.errorReason,
    }));
    const reviews: MedicationReviewView[] = reviewRows.map(({ row, providerName, providerTitle }) => ({
      id: row.id, reviewedOn: row.reviewedOn, medicineCount: row.medicineCount, changes: row.changes, nextReviewOn: row.nextReviewOn,
      providerName, providerTitle, enteredInError: row.enteredInError, errorReason: row.errorReason,
    }));
    const last = reviews.find((review) => !review.enteredInError) ?? null;
    return {
      screenings: lastScreenings(records).sort((a, b) => b.last.doneOn.localeCompare(a.last.doneOn)),
      records: records.slice(0, SHOWN),
      recordCount: records.length,
      medicines: { count, polypharmacy: count >= POLYPHARMACY_THRESHOLD },
      reviews: {
        entries: reviews.slice(0, SHOWN),
        entryCount: reviews.length,
        last,
        nextState: last?.nextReviewOn ? checkState(last.nextReviewOn, today) : null,
      },
    };
  });
}
