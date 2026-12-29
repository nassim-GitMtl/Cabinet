import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { visitEncounterFor } from "@/features/clinical-core/visit-encounter";
import { ageOn } from "@/lib/dates";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import { memberships, patients, soreThroatScores } from "@/server/db/schema";
import { requireSpecialtyPermission } from "@/specialties/access";
import type { SoreThroatAgeBand } from "../codes";
import { generalMedicineManifest } from "../manifest";
import { mcIsaacAgeBand, mcIsaacTotal, type McIsaacSigns } from "../scores";
import type { SoreThroatScoreInput } from "../schemas/scores";
import { FollowUpError } from "./follow-up";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SCORES_SHOWN = 10;

const { key, permissions } = generalMedicineManifest;
const readAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, key, permissions.read);
  requirePermission(ctx, "clinical.read");
};
/** A score is part of the examination: whoever records the examination records it. */
const recordAccess = (ctx: ClinicContext) => {
  requireSpecialtyPermission(ctx, key, permissions.record);
  requirePermission(ctx, "clinical.write");
};
const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });

/**
 * The age band an exact birth date gives on `today`, or null when the file has no exact birth date (the clinician then
 * chooses the band). `underThree` is true when the birth date shows the score does not apply.
 */
export type SoreThroatAge = { band: SoreThroatAgeBand | null; fromBirthDate: boolean; underThree: boolean };

function ageFromFile(patient: { birthDate: string | null; birthDatePrecision: string | null }, today: string): SoreThroatAge {
  const exact = patient.birthDate && (patient.birthDatePrecision === "exact" || patient.birthDatePrecision === null);
  const age = exact ? ageOn(patient.birthDate!, today) : null;
  if (age === null) return { band: null, fromBirthDate: false, underThree: false };
  const band = mcIsaacAgeBand(age);
  return { band, fromBirthDate: true, underThree: band === null };
}

/** Records a McIsaac score taken today, with the visit's encounter when it is taken during a visit. */
export async function addSoreThroatScore(ctx: ClinicContext, patientId: string, input: SoreThroatScoreInput, today: string) {
  recordAccess(ctx);
  if (!UUID.test(patientId)) throw new FollowUpError("patientUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [patient] = await tx.select({ id: patients.id, birthDate: patients.birthDate, birthDatePrecision: patients.birthDatePrecision })
      .from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!patient) throw new FollowUpError("patientUnavailable");
    const [provider] = await tx.select({ id: memberships.id }).from(memberships)
      .where(and(eq(memberships.id, input.providerId), eq(memberships.isProvider, true), eq(memberships.status, "active"))).limit(1);
    if (!provider) throw new FollowUpError("providerUnavailable");
    const age = ageFromFile(patient, today);
    if (age.underThree) throw new FollowUpError("scoreNotApplicable");
    const band = age.band ?? input.ageBand;
    if (!band) throw new FollowUpError("ageBandRequired", "ageBand");
    const encounterId = input.appointmentId ? await visitEncounterFor(tx, ctx, input.appointmentId, patientId) : null;
    if (input.appointmentId && !encounterId) throw new FollowUpError("appointmentUnavailable");
    const signs: McIsaacSigns = { fever: input.fever, noCough: input.noCough, tenderNodes: input.tenderNodes, tonsils: input.tonsils };
    const [score] = await tx.insert(soreThroatScores).values({
      organizationId: ctx.organizationId,
      patientId,
      encounterId,
      scoredOn: today,
      ...signs,
      ageBand: band,
      ageFromBirthDate: age.fromBirthDate,
      total: mcIsaacTotal(signs, band),
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: soreThroatScores.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.sore_throat_scored", entityType: "sore_throat_score", entityId: score!.id, patientId,
      metadata: { duringVisit: Boolean(encounterId) },
    });
    return score!.id;
  });
}

export async function markSoreThroatScoreInError(ctx: ClinicContext, scoreId: string, reason: string) {
  recordAccess(ctx);
  if (!UUID.test(scoreId)) throw new FollowUpError("entryUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [score] = await tx.select({ patientId: soreThroatScores.patientId, enteredInError: soreThroatScores.enteredInError })
      .from(soreThroatScores).where(eq(soreThroatScores.id, scoreId)).limit(1).for("update");
    if (!score || score.enteredInError) throw new FollowUpError("entryUnavailable");
    await tx.update(soreThroatScores).set({ enteredInError: true, errorReason: reason }).where(eq(soreThroatScores.id, scoreId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.sore_throat_score_entered_in_error", entityType: "sore_throat_score", entityId: scoreId,
      patientId: score.patientId,
    });
    return score.patientId;
  });
}

export type SoreThroatScoreView = McIsaacSigns & {
  id: string;
  scoredOn: string;
  encounterId: string | null;
  ageBand: SoreThroatAgeBand;
  ageFromBirthDate: boolean;
  total: number;
  providerName: string;
  providerTitle: string | null;
  enteredInError: boolean;
  errorReason: string | null;
};

export type PatientSoreThroatScores = { scores: SoreThroatScoreView[]; count: number; age: SoreThroatAge };

/** The patient's McIsaac scores, newest first, and the age band the next one would use. */
export async function getSoreThroatScores(ctx: ClinicContext, patientId: string, today: string): Promise<PatientSoreThroatScores> {
  readAccess(ctx);
  const none = { scores: [], count: 0, age: { band: null, fromBirthDate: false, underThree: false } };
  if (!UUID.test(patientId)) return none;
  return tenantTx(ctx, async (tx) => {
    const [patient] = await tx.select({ birthDate: patients.birthDate, birthDatePrecision: patients.birthDatePrecision })
      .from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!patient) return none;
    const rows = await tx
      .select({ score: soreThroatScores, providerName: memberships.displayName, providerTitle: memberships.title })
      .from(soreThroatScores)
      .innerJoin(memberships, eq(memberships.id, soreThroatScores.providerId))
      .where(eq(soreThroatScores.patientId, patientId))
      .orderBy(desc(soreThroatScores.scoredOn), desc(soreThroatScores.createdAt));
    const scores = rows.map(({ score, providerName, providerTitle }) => ({
      id: score.id, scoredOn: score.scoredOn, encounterId: score.encounterId, fever: score.fever, noCough: score.noCough,
      tenderNodes: score.tenderNodes, tonsils: score.tonsils, ageBand: score.ageBand as SoreThroatAgeBand,
      ageFromBirthDate: score.ageFromBirthDate, total: score.total, providerName, providerTitle,
      enteredInError: score.enteredInError, errorReason: score.errorReason,
    }));
    return { scores: scores.slice(0, SCORES_SHOWN), count: scores.length, age: ageFromFile(patient, today) };
  });
}
