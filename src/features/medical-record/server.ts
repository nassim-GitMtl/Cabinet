import "server-only";

import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import { addDays, todayInZone } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import {
  patientAllergyEvents,
  patientCoverageEvents,
  patientHistoryEvents,
  patientMedicationEvents,
  patientProfileEvents,
  patients,
  prescriptionEvents,
  prescriptionItems,
  prescriptions,
  users,
} from "@/server/db/schema";
import {
  ALLERGY_CATEGORIES,
  ALLERGY_CERTAINTIES,
  ALLERGY_SEVERITIES,
  ALLERGY_TYPES,
  BENEFICIARY_RELATIONS,
  cleanText,
  COVERAGE_HOLDERS,
  COVERAGE_PAYERS,
  EMPTY_PROFILE,
  FAMILY_RELATIVES,
  HISTORY_CATEGORIES,
  MedicalRecordError,
  MEDICATION_ORIGINS,
  NAMED_PAYERS,
  profileError,
  RECORD_SOURCES,
  SECTION_FIELDS,
  TEXT_LIMITS as L,
  type AllergyCategory,
  type AllergyCertainty,
  type AllergySeverity,
  type AllergyType,
  type BeneficiaryRelation,
  type CoverageHolder,
  type CoveragePayer,
  type FamilyRelative,
  type HistoryCategory,
  type MedicationOrigin,
  type ProfileSection,
  type ProfileValues,
  type RecordSource,
} from "./model";

export { MedicalRecordError } from "./model";

const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });
const lock = (tx: Tx, key: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
const oneOf = <T extends string>(list: readonly T[], value: string, code: string): T => {
  if (!(list as readonly string[]).includes(value)) throw new MedicalRecordError(code);
  return value as T;
};
const reasonOf = (value: string | null | undefined) => {
  const reason = cleanText(value, L.statusReason);
  if (!reason) throw new MedicalRecordError("reasonRequired");
  return reason;
};

/** An event copied as the start of the next one in its series (new id and timestamps from the database). */
function nextOf<T extends { id: string; createdAt: Date; recordedAt: Date }>(row: T): Omit<T, "id" | "createdAt" | "recordedAt"> {
  const copy: Partial<T> = { ...row };
  delete copy.id;
  delete copy.createdAt;
  delete copy.recordedAt;
  return copy as Omit<T, "id" | "createdAt" | "recordedAt">;
}

async function requirePatient(tx: Tx, patientId: string) {
  const [patient] = await tx.select({ id: patients.id, sex: patients.sex }).from(patients).where(eq(patients.id, patientId)).limit(1);
  if (!patient) throw new MedicalRecordError("patientUnavailable");
  return patient;
}

/** A date-only value from the past or today (never a future start, onset or stop). */
function pastDate(ctx: ClinicContext, value: string | null, code = "futureDate") {
  if (value === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new MedicalRecordError("invalidDate");
  if (value > todayInZone(ctx.organization.timezone)) throw new MedicalRecordError(code);
  return value;
}
const currentYear = (ctx: ClinicContext) => Number(todayInZone(ctx.organization.timezone).slice(0, 4));

// ---------------------------------------------------------------------------------------------------------------
// Allergies and intolerances
// ---------------------------------------------------------------------------------------------------------------

export type AllergyInput = {
  allergyType: AllergyType;
  category: AllergyCategory;
  substance: string;
  reaction: string | null;
  severity: AllergySeverity;
  certainty: AllergyCertainty;
  source: RecordSource;
  onsetDate: string | null;
  note: string | null;
};

function allergyValues(ctx: ClinicContext, input: AllergyInput) {
  const substance = cleanText(input.substance, L.substance);
  if (!substance) throw new MedicalRecordError("substanceRequired");
  return {
    allergyType: oneOf(ALLERGY_TYPES, input.allergyType, "allergyType"),
    category: oneOf(ALLERGY_CATEGORIES, input.category, "allergyCategory"),
    substance,
    reaction: cleanText(input.reaction, L.reaction),
    severity: oneOf(ALLERGY_SEVERITIES, input.severity, "severity"),
    certainty: oneOf(ALLERGY_CERTAINTIES, input.certainty, "certainty"),
    source: oneOf(RECORD_SOURCES, input.source, "source"),
    onsetDate: pastDate(ctx, input.onsetDate),
    note: cleanText(input.note, L.allergyNote),
  };
}

async function latestProfile(tx: Tx, patientId: string) {
  const [row] = await tx.select().from(patientProfileEvents).where(eq(patientProfileEvents.patientId, patientId))
    .orderBy(desc(patientProfileEvents.recordedAt), desc(patientProfileEvents.createdAt), desc(patientProfileEvents.id)).limit(1);
  return row ?? null;
}

const profileOf = (row: typeof patientProfileEvents.$inferSelect | null): ProfileValues => row ? {
  bloodGroup: row.bloodGroup, rhFactor: row.rhFactor, noKnownAllergies: row.noKnownAllergies,
  tobaccoStatus: row.tobaccoStatus, tobaccoPackYears: row.tobaccoPackYears === null ? null : Number(row.tobaccoPackYears),
  tobaccoQuitYear: row.tobaccoQuitYear, smokelessStatus: row.smokelessStatus, alcoholStatus: row.alcoholStatus,
  physicalActivity: row.physicalActivity, diet: row.diet, sleep: row.sleep, occupation: row.occupation, exposures: row.exposures,
  livesAlone: row.livesAlone, caregiver: row.caregiver, socialNote: row.socialNote,
  gravidity: row.gravidity, parity: row.parity, caesareans: row.caesareans, pregnancyLosses: row.pregnancyLosses,
  livingChildren: row.livingChildren, obstetricNote: row.obstetricNote,
} : { ...EMPTY_PROFILE };

async function insertProfile(tx: Tx, ctx: ClinicContext, patientId: string, previousId: string | null, section: ProfileSection, values: ProfileValues) {
  const [row] = await tx.insert(patientProfileEvents).values({
    organizationId: ctx.organizationId,
    patientId,
    supersedesId: previousId,
    section,
    ...values,
    tobaccoPackYears: values.tobaccoPackYears === null ? null : String(values.tobaccoPackYears),
    createdByUserId: ctx.userId,
  }).returning({ id: patientProfileEvents.id });
  await audit(tx, { ...staff(ctx), action: "medical_profile.updated", entityType: "patient_profile", entityId: row!.id, patientId, metadata: { section } });
  return row!.id;
}

export async function recordAllergy(ctx: ClinicContext, patientId: string, input: AllergyInput) {
  requirePermission(ctx, "clinical.write");
  const values = allergyValues(ctx, input);
  return tenantTx(ctx, async (tx) => {
    await requirePatient(tx, patientId);
    await lock(tx, `profile:${ctx.organizationId}:${patientId}`);
    const allergyId = randomUUID();
    await tx.insert(patientAllergyEvents).values({
      organizationId: ctx.organizationId, patientId, allergyId, eventKind: "recorded", status: "active", ...values, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "allergy.recorded", entityType: "patient_allergy", entityId: allergyId, patientId });
    // "No known allergies" no longer holds once one is recorded.
    const profile = await latestProfile(tx, patientId);
    if (profile?.noKnownAllergies) await insertProfile(tx, ctx, patientId, profile.id, "allergyStatement", { ...profileOf(profile), noKnownAllergies: false });
    return allergyId;
  });
}

async function latestAllergy(tx: Tx, ctx: ClinicContext, allergyId: string) {
  await lock(tx, `allergy:${ctx.organizationId}:${allergyId}`);
  const [current] = await tx.select().from(patientAllergyEvents).where(eq(patientAllergyEvents.allergyId, allergyId))
    .orderBy(desc(patientAllergyEvents.recordedAt), desc(patientAllergyEvents.createdAt), desc(patientAllergyEvents.id)).limit(1);
  if (!current) throw new MedicalRecordError("recordUnavailable");
  if (current.status === "entered_in_error") throw new MedicalRecordError("recordClosed");
  return current;
}

export async function correctAllergy(ctx: ClinicContext, allergyId: string, input: AllergyInput) {
  requirePermission(ctx, "clinical.write");
  const values = allergyValues(ctx, input);
  return tenantTx(ctx, async (tx) => {
    const current = await latestAllergy(tx, ctx, allergyId);
    await tx.insert(patientAllergyEvents).values({
      organizationId: ctx.organizationId, patientId: current.patientId, allergyId, supersedesId: current.id,
      eventKind: "corrected", status: current.status, statusReason: current.statusReason, ...values, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "allergy.corrected", entityType: "patient_allergy", entityId: allergyId, patientId: current.patientId });
    return current.patientId;
  });
}

/** Inactive: no longer present (outgrown, desensitised). Error: never true; it leaves the list and the alerts. */
export async function changeAllergyStatus(ctx: ClinicContext, allergyId: string, status: "active" | "inactive" | "entered_in_error", reason: string | null) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const current = await latestAllergy(tx, ctx, allergyId);
    if (current.status === status) throw new MedicalRecordError("sameState");
    const statusReason = status === "active" ? null : reasonOf(reason);
    const eventKind = status === "active" ? "reactivated" : status === "inactive" ? "inactivated" : "entered_in_error";
        await tx.insert(patientAllergyEvents).values({
      ...nextOf(current), supersedesId: current.id, eventKind, status, statusReason, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: `allergy.${eventKind}`, entityType: "patient_allergy", entityId: allergyId, patientId: current.patientId });
    return current.patientId;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// History (antécédents) and implants
// ---------------------------------------------------------------------------------------------------------------

export type HistoryInput = {
  category: HistoryCategory;
  label: string;
  relative: FamilyRelative | null;
  occurredYear: number | null;
  occurredOn: string | null;
  details: string | null;
  source: RecordSource;
};

function historyValues(ctx: ClinicContext, input: HistoryInput) {
  const category = oneOf(HISTORY_CATEGORIES, input.category, "historyCategory");
  const label = cleanText(input.label, L.historyLabel);
  if (!label) throw new MedicalRecordError("labelRequired");
  const relative = category === "family" ? oneOf(FAMILY_RELATIVES, input.relative ?? "", "relativeRequired") : null;
  const occurredOn = pastDate(ctx, input.occurredOn);
  let occurredYear = input.occurredYear;
  if (occurredYear !== null && (!Number.isInteger(occurredYear) || occurredYear < 1900 || occurredYear > currentYear(ctx))) throw new MedicalRecordError("year");
  // A full date already says the year.
  if (occurredOn) occurredYear = null;
  return { category, label, relative, occurredYear, occurredOn, details: cleanText(input.details, L.historyDetails), source: oneOf(RECORD_SOURCES, input.source, "source") };
}

export async function recordHistory(ctx: ClinicContext, patientId: string, input: HistoryInput) {
  requirePermission(ctx, "clinical.write");
  const values = historyValues(ctx, input);
  return tenantTx(ctx, async (tx) => {
    await requirePatient(tx, patientId);
    const historyId = randomUUID();
    await tx.insert(patientHistoryEvents).values({
      organizationId: ctx.organizationId, patientId, historyId, eventKind: "recorded", isCurrent: true, ...values, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "history.recorded", entityType: "patient_history", entityId: historyId, patientId, metadata: { category: values.category } });
    return historyId;
  });
}

async function latestHistory(tx: Tx, ctx: ClinicContext, historyId: string) {
  await lock(tx, `history:${ctx.organizationId}:${historyId}`);
  const [current] = await tx.select().from(patientHistoryEvents).where(eq(patientHistoryEvents.historyId, historyId))
    .orderBy(desc(patientHistoryEvents.recordedAt), desc(patientHistoryEvents.createdAt), desc(patientHistoryEvents.id)).limit(1);
  if (!current) throw new MedicalRecordError("recordUnavailable");
  if (!current.isCurrent) throw new MedicalRecordError("recordClosed");
  return current;
}

export async function correctHistory(ctx: ClinicContext, historyId: string, input: HistoryInput) {
  requirePermission(ctx, "clinical.write");
  const values = historyValues(ctx, input);
  return tenantTx(ctx, async (tx) => {
    const current = await latestHistory(tx, ctx, historyId);
    if (values.category !== current.category) throw new MedicalRecordError("historyCategory");
    await tx.insert(patientHistoryEvents).values({
      organizationId: ctx.organizationId, patientId: current.patientId, historyId, supersedesId: current.id,
      eventKind: "corrected", isCurrent: true, ...values, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "history.corrected", entityType: "patient_history", entityId: historyId, patientId: current.patientId, metadata: { category: values.category } });
    return current.patientId;
  });
}

export async function removeHistory(ctx: ClinicContext, historyId: string, reason: string | null) {
  requirePermission(ctx, "clinical.write");
  const statusReason = reasonOf(reason);
  return tenantTx(ctx, async (tx) => {
    const current = await latestHistory(tx, ctx, historyId);
        await tx.insert(patientHistoryEvents).values({ ...nextOf(current), supersedesId: current.id, eventKind: "removed", isCurrent: false, statusReason, createdByUserId: ctx.userId });
    await audit(tx, { ...staff(ctx), action: "history.removed", entityType: "patient_history", entityId: historyId, patientId: current.patientId, metadata: { category: current.category } });
    return current.patientId;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Profile: blood group, "no known allergies", lifestyle, occupation, social situation, obstetric summary
// ---------------------------------------------------------------------------------------------------------------

/** Saves one section; the other sections keep their current values. */
export async function saveProfileSection(ctx: ClinicContext, patientId: string, section: ProfileSection, input: Partial<ProfileValues>) {
  requirePermission(ctx, "clinical.write");
  if (!(section in SECTION_FIELDS)) throw new MedicalRecordError("section");
  return tenantTx(ctx, async (tx) => {
    const patient = await requirePatient(tx, patientId);
    await lock(tx, `profile:${ctx.organizationId}:${patientId}`);
    const previous = await latestProfile(tx, patientId);
    const next: ProfileValues = { ...profileOf(previous) };
    const limits: Partial<Record<keyof ProfileValues, number>> = {
      physicalActivity: L.shortText, diet: L.shortText, sleep: L.shortText, occupation: L.occupation, exposures: L.exposures,
      caregiver: L.caregiver, socialNote: L.longNote, obstetricNote: L.longNote,
    };
    for (const field of SECTION_FIELDS[section]) {
      const value = input[field] ?? null;
      const limit = limits[field];
      (next as Record<string, unknown>)[field] = limit !== undefined ? cleanText(value as string | null, limit) : value;
    }
    if (section === "allergyStatement") next.noKnownAllergies = input.noKnownAllergies === true;
    if (section === "lifestyle" && next.tobaccoStatus === "never") next.tobaccoPackYears = null;
    if (section === "lifestyle" && next.tobaccoStatus !== "former") next.tobaccoQuitYear = null;
    if (section === "social" && next.livesAlone !== true && next.livesAlone !== false) next.livesAlone = null;
    const error = profileError(next, patient.sex, currentYear(ctx));
    if (error) throw new MedicalRecordError(error);
    if (next.noKnownAllergies) {
      const active = await currentAllergies(tx, patientId);
      if (active.some((row) => row.status === "active")) throw new MedicalRecordError("activeAllergies");
    }
    const unchanged = previous && SECTION_FIELDS[section].every((field) => profileOf(previous)[field] === next[field]);
    if (unchanged) return previous.id;
    return insertProfile(tx, ctx, patientId, previous?.id ?? null, section, next);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Current treatments
// ---------------------------------------------------------------------------------------------------------------

export type MedicationInput = {
  name: string;
  dosage: string | null;
  indication: string | null;
  origin: Exclude<MedicationOrigin, "this_clinic"> | "this_clinic";
  prescriber: string | null;
  startDate: string | null;
  note: string | null;
};

function medicationValues(ctx: ClinicContext, input: MedicationInput) {
  const name = cleanText(input.name, L.medicationName);
  if (!name) throw new MedicalRecordError("medicationName");
  return {
    name,
    dosage: cleanText(input.dosage, L.dosage),
    indication: cleanText(input.indication, L.indication),
    origin: oneOf(MEDICATION_ORIGINS, input.origin, "origin"),
    prescriber: input.origin === "self_medication" ? null : cleanText(input.prescriber, L.prescriber),
    startDate: pastDate(ctx, input.startDate),
    note: cleanText(input.note, L.medicationNote),
  };
}

export async function recordMedication(ctx: ClinicContext, patientId: string, input: MedicationInput) {
  requirePermission(ctx, "clinical.write");
  const values = medicationValues(ctx, input);
  return tenantTx(ctx, async (tx) => {
    await requirePatient(tx, patientId);
    const medicationId = randomUUID();
    await tx.insert(patientMedicationEvents).values({
      organizationId: ctx.organizationId, patientId, medicationId, eventKind: "recorded", status: "active", ...values, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "medication.recorded", entityType: "patient_medication", entityId: medicationId, patientId, metadata: { origin: values.origin } });
    return medicationId;
  });
}

/** Takes a medicine line of one of this clinic's prescriptions (not cancelled) into the current treatments. */
export async function addMedicationFromPrescription(ctx: ClinicContext, patientId: string, prescriptionItemId: string) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    await requirePatient(tx, patientId);
    await lock(tx, `medication-item:${ctx.organizationId}:${prescriptionItemId}`);
    const [line] = await tx.select({
      id: prescriptionItems.id, label: prescriptionItems.label, text: prescriptionItems.text,
      issuedOn: prescriptions.issuedOn, doctor: prescriptions.doctor, kind: prescriptions.kind,
    }).from(prescriptionItems)
      .innerJoin(prescriptions, eq(prescriptions.id, prescriptionItems.prescriptionId))
      .where(and(
        eq(prescriptionItems.id, prescriptionItemId),
        eq(prescriptions.patientId, patientId),
        notExists(tx.select({ id: prescriptionEvents.id }).from(prescriptionEvents).where(and(eq(prescriptionEvents.prescriptionId, prescriptions.id), eq(prescriptionEvents.kind, "cancelled")))),
      )).limit(1);
    if (!line || line.kind !== "medication") throw new MedicalRecordError("prescriptionLineUnavailable");
    const [taken] = await tx.select({ id: patientMedicationEvents.id }).from(patientMedicationEvents).where(eq(patientMedicationEvents.prescriptionItemId, prescriptionItemId)).limit(1);
    if (taken) throw new MedicalRecordError("alreadyListed");
    const medicationId = randomUUID();
    const prescriber = withTitle(line.doctor.title, line.doctor.name).slice(0, L.prescriber);
    await tx.insert(patientMedicationEvents).values({
      organizationId: ctx.organizationId, patientId, medicationId, eventKind: "recorded", status: "active",
      name: line.label.slice(0, L.medicationName), dosage: line.text.slice(0, L.dosage), origin: "this_clinic",
      prescriber: prescriber || null, prescriptionItemId, startDate: line.issuedOn, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "medication.recorded", entityType: "patient_medication", entityId: medicationId, patientId, metadata: { origin: "this_clinic", prescriptionItemId } });
    return medicationId;
  });
}

async function latestMedication(tx: Tx, ctx: ClinicContext, medicationId: string) {
  await lock(tx, `medication:${ctx.organizationId}:${medicationId}`);
  const [current] = await tx.select().from(patientMedicationEvents).where(eq(patientMedicationEvents.medicationId, medicationId))
    .orderBy(desc(patientMedicationEvents.recordedAt), desc(patientMedicationEvents.createdAt), desc(patientMedicationEvents.id)).limit(1);
  if (!current) throw new MedicalRecordError("recordUnavailable");
  if (current.status === "entered_in_error") throw new MedicalRecordError("recordClosed");
  return current;
}

export async function correctMedication(ctx: ClinicContext, medicationId: string, input: Omit<MedicationInput, "origin">) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const current = await latestMedication(tx, ctx, medicationId);
    // Where it comes from does not change; a line from a prescription keeps its prescriber.
    const values = medicationValues(ctx, { ...input, origin: current.origin, prescriber: current.prescriptionItemId ? current.prescriber : input.prescriber });
    if (current.stopDate && values.startDate && values.startDate > current.stopDate) throw new MedicalRecordError("stopBeforeStart");
    await tx.insert(patientMedicationEvents).values({
      organizationId: ctx.organizationId, patientId: current.patientId, medicationId, supersedesId: current.id, eventKind: "corrected",
      status: current.status, stopDate: current.stopDate, statusReason: current.statusReason, prescriptionItemId: current.prescriptionItemId,
      ...values, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "medication.corrected", entityType: "patient_medication", entityId: medicationId, patientId: current.patientId });
    return current.patientId;
  });
}

/** Stop (with its date and reason), resume, or mark as entered in error. */
export async function changeMedicationStatus(ctx: ClinicContext, medicationId: string, input: { status: "active" | "stopped" | "entered_in_error"; stopDate?: string | null; reason?: string | null }) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const current = await latestMedication(tx, ctx, medicationId);
    if (current.status === input.status) throw new MedicalRecordError("sameState");
    let stopDate: string | null = null;
    let statusReason: string | null = null;
    if (input.status === "stopped") {
      stopDate = pastDate(ctx, input.stopDate ?? null);
      if (!stopDate) throw new MedicalRecordError("stopDateRequired");
      if (current.startDate && stopDate < current.startDate) throw new MedicalRecordError("stopBeforeStart");
      statusReason = cleanText(input.reason, L.statusReason);
    } else if (input.status === "entered_in_error") {
      statusReason = reasonOf(input.reason);
      stopDate = current.stopDate;
    }
    const eventKind = input.status === "active" ? "resumed" : input.status;
        await tx.insert(patientMedicationEvents).values({ ...nextOf(current), supersedesId: current.id, eventKind, status: input.status, stopDate, statusReason, createdByUserId: ctx.userId });
    await audit(tx, { ...staff(ctx), action: `medication.${eventKind}`, entityType: "patient_medication", entityId: medicationId, patientId: current.patientId });
    return current.patientId;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Reading the record
// ---------------------------------------------------------------------------------------------------------------

/** Latest event of each allergy series, errors left out. Runs inside the caller's transaction. */
async function currentAllergies(tx: Tx, patientId: string) {
  const rows = await tx.select({ event: patientAllergyEvents, authorName: users.fullName }).from(patientAllergyEvents)
    .innerJoin(users, eq(users.id, patientAllergyEvents.createdByUserId))
    .where(eq(patientAllergyEvents.patientId, patientId))
    .orderBy(desc(patientAllergyEvents.recordedAt), desc(patientAllergyEvents.createdAt), desc(patientAllergyEvents.id)).limit(1000);
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!latest.has(row.event.allergyId)) latest.set(row.event.allergyId, row);
  return [...latest.values()].filter((row) => row.event.status !== "entered_in_error").map((row) => ({ ...row.event, authorName: row.authorName }));
}

/**
 * Active allergies and intolerances of a patient, for the safety alerts (header, visit) and the prescription notices.
 * Must run inside the caller's tenant transaction; the caller checks its own permission.
 */
export async function activeAllergiesFor(tx: Tx, patientId: string) {
  return (await currentAllergies(tx, patientId)).filter((row) => row.status === "active")
    .map((row) => ({ id: row.allergyId, allergyType: row.allergyType, category: row.category, substance: row.substance, reaction: row.reaction, severity: row.severity, certainty: row.certainty }));
}

export async function getMedicalRecord(ctx: ClinicContext, patientId: string) {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const patient = await requirePatient(tx, patientId);
    const since = addDays(todayInZone(ctx.organization.timezone), -365);
    const [allergies, historyRows, profileRow, medicationRows, suggestions] = await Promise.all([
      currentAllergies(tx, patientId),
      tx.select({ event: patientHistoryEvents, authorName: users.fullName }).from(patientHistoryEvents)
        .innerJoin(users, eq(users.id, patientHistoryEvents.createdByUserId))
        .where(eq(patientHistoryEvents.patientId, patientId))
        .orderBy(desc(patientHistoryEvents.recordedAt), desc(patientHistoryEvents.createdAt), desc(patientHistoryEvents.id)).limit(2000),
      tx.select({ event: patientProfileEvents, authorName: users.fullName }).from(patientProfileEvents)
        .innerJoin(users, eq(users.id, patientProfileEvents.createdByUserId))
        .where(eq(patientProfileEvents.patientId, patientId))
        .orderBy(desc(patientProfileEvents.recordedAt), desc(patientProfileEvents.createdAt), desc(patientProfileEvents.id)).limit(1),
      tx.select({ event: patientMedicationEvents, authorName: users.fullName }).from(patientMedicationEvents)
        .innerJoin(users, eq(users.id, patientMedicationEvents.createdByUserId))
        .where(eq(patientMedicationEvents.patientId, patientId))
        .orderBy(desc(patientMedicationEvents.recordedAt), desc(patientMedicationEvents.createdAt), desc(patientMedicationEvents.id)).limit(2000),
      // Medicine lines of this clinic's prescriptions from the last year (not cancelled) not yet in the list.
      tx.select({ id: prescriptionItems.id, label: prescriptionItems.label, text: prescriptionItems.text, issuedOn: prescriptions.issuedOn, number: prescriptions.number, doctor: prescriptions.doctor })
        .from(prescriptionItems)
        .innerJoin(prescriptions, eq(prescriptions.id, prescriptionItems.prescriptionId))
        .where(and(
          eq(prescriptions.patientId, patientId),
          eq(prescriptions.kind, "medication"),
          gte(prescriptions.issuedOn, since),
          notExists(tx.select({ id: prescriptionEvents.id }).from(prescriptionEvents).where(and(eq(prescriptionEvents.prescriptionId, prescriptions.id), eq(prescriptionEvents.kind, "cancelled")))),
          notExists(tx.select({ id: patientMedicationEvents.id }).from(patientMedicationEvents).where(and(isNotNull(patientMedicationEvents.prescriptionItemId), eq(patientMedicationEvents.prescriptionItemId, prescriptionItems.id)))),
        ))
        .orderBy(desc(prescriptions.issuedAt), prescriptionItems.position).limit(30),
    ]);
    const latestOf = <T extends { event: { recordedAt: Date } }>(rows: T[], key: (row: T) => string) => {
      const map = new Map<string, T>();
      for (const row of rows) if (!map.has(key(row))) map.set(key(row), row);
      return [...map.values()];
    };
    const history = latestOf(historyRows, (row) => row.event.historyId).filter((row) => row.event.isCurrent).map((row) => ({ ...row.event, authorName: row.authorName }));
    const medications = latestOf(medicationRows, (row) => row.event.medicationId).filter((row) => row.event.status !== "entered_in_error").map((row) => ({ ...row.event, authorName: row.authorName }));
    const profile = profileRow[0] ?? null;
    return {
      sex: patient.sex,
      allergies,
      history,
      profile: profileOf(profile?.event ?? null),
      profileUpdated: profile ? { at: profile.event.recordedAt, by: profile.authorName } : null,
      medications,
      suggestions,
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Insurance cover (administrative: reception records it)
// ---------------------------------------------------------------------------------------------------------------

export type CoverageInput = {
  payer: CoveragePayer;
  payerName: string | null;
  insuredNumber: string | null;
  chifaCardNumber: string | null;
  holder: CoverageHolder;
  insuredName: string | null;
  beneficiaryRelation: BeneficiaryRelation | null;
  fullCoverage: boolean;
  fullCoverageUntil: string | null;
  validUntil: string | null;
  note: string | null;
};

const numberPattern = /^[0-9A-Za-z][0-9A-Za-z /.-]{0,39}$/;
function coverageNumber(value: string | null, code: string) {
  const cleaned = value?.trim().replace(/\s+/g, " ") || null;
  if (cleaned && !numberPattern.test(cleaned)) throw new MedicalRecordError(code);
  return cleaned;
}
const anyDate = (value: string | null) => {
  if (value === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new MedicalRecordError("invalidDate");
  return value;
};

function coverageValues(input: CoverageInput) {
  const payer = oneOf(COVERAGE_PAYERS, input.payer, "payer");
  const payerName = NAMED_PAYERS.includes(payer) ? cleanText(input.payerName, L.payerName) : null;
  if (NAMED_PAYERS.includes(payer) && !payerName) throw new MedicalRecordError("payerNameRequired");
  const holder = oneOf(COVERAGE_HOLDERS, input.holder, "holder");
  const insuredName = holder === "beneficiary" ? cleanText(input.insuredName, L.insuredName) : null;
  const beneficiaryRelation = holder === "beneficiary" ? oneOf(BENEFICIARY_RELATIONS, input.beneficiaryRelation ?? "", "relationRequired") : null;
  if (holder === "beneficiary" && !insuredName) throw new MedicalRecordError("insuredNameRequired");
  return {
    payer, payerName, holder, insuredName, beneficiaryRelation,
    insuredNumber: coverageNumber(input.insuredNumber, "insuredNumber"),
    chifaCardNumber: coverageNumber(input.chifaCardNumber, "chifaNumber"),
    fullCoverage: input.fullCoverage === true,
    fullCoverageUntil: input.fullCoverage ? anyDate(input.fullCoverageUntil) : null,
    validUntil: anyDate(input.validUntil),
    note: cleanText(input.note, L.coverageNote),
  };
}

export async function recordCoverage(ctx: ClinicContext, patientId: string, input: CoverageInput) {
  requirePermission(ctx, "patient.update");
  const values = coverageValues(input);
  return tenantTx(ctx, async (tx) => {
    await requirePatient(tx, patientId);
    const coverageId = randomUUID();
    await tx.insert(patientCoverageEvents).values({
      organizationId: ctx.organizationId, patientId, coverageId, eventKind: "recorded", isActive: true, ...values, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "coverage.recorded", entityType: "patient_coverage", entityId: coverageId, patientId, metadata: { payer: values.payer } });
    return coverageId;
  });
}

async function latestCoverage(tx: Tx, ctx: ClinicContext, coverageId: string) {
  await lock(tx, `coverage:${ctx.organizationId}:${coverageId}`);
  const [current] = await tx.select().from(patientCoverageEvents).where(eq(patientCoverageEvents.coverageId, coverageId))
    .orderBy(desc(patientCoverageEvents.recordedAt), desc(patientCoverageEvents.createdAt), desc(patientCoverageEvents.id)).limit(1);
  if (!current) throw new MedicalRecordError("recordUnavailable");
  if (!current.isActive) throw new MedicalRecordError("recordClosed");
  return current;
}

export async function correctCoverage(ctx: ClinicContext, coverageId: string, input: CoverageInput) {
  requirePermission(ctx, "patient.update");
  const values = coverageValues(input);
  return tenantTx(ctx, async (tx) => {
    const current = await latestCoverage(tx, ctx, coverageId);
    await tx.insert(patientCoverageEvents).values({
      organizationId: ctx.organizationId, patientId: current.patientId, coverageId, supersedesId: current.id, eventKind: "corrected", isActive: true,
      ...values, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "coverage.corrected", entityType: "patient_coverage", entityId: coverageId, patientId: current.patientId, metadata: { payer: values.payer } });
    return current.patientId;
  });
}

export async function endCoverage(ctx: ClinicContext, coverageId: string, reason: string | null) {
  requirePermission(ctx, "patient.update");
  const statusReason = reasonOf(reason);
  return tenantTx(ctx, async (tx) => {
    const current = await latestCoverage(tx, ctx, coverageId);
        await tx.insert(patientCoverageEvents).values({ ...nextOf(current), supersedesId: current.id, eventKind: "ended", isActive: false, statusReason, createdByUserId: ctx.userId });
    await audit(tx, { ...staff(ctx), action: "coverage.ended", entityType: "patient_coverage", entityId: coverageId, patientId: current.patientId });
    return current.patientId;
  });
}

export async function listCoverages(ctx: ClinicContext, patientId: string) {
  requirePermission(ctx, "patient.read");
  return tenantTx(ctx, async (tx) => {
    const rows = await tx.select({ event: patientCoverageEvents, authorName: users.fullName }).from(patientCoverageEvents)
      .innerJoin(users, eq(users.id, patientCoverageEvents.createdByUserId))
      .where(eq(patientCoverageEvents.patientId, patientId))
      .orderBy(desc(patientCoverageEvents.recordedAt), desc(patientCoverageEvents.createdAt), desc(patientCoverageEvents.id)).limit(500);
    const latest = new Map<string, (typeof rows)[number]>();
    for (const row of rows) if (!latest.has(row.event.coverageId)) latest.set(row.event.coverageId, row);
    const all = [...latest.values()].map((row) => ({ ...row.event, authorName: row.authorName }));
    return { active: all.filter((row) => row.isActive), ended: all.filter((row) => !row.isActive) };
  });
}

/** Active allergies of several patients at once (lists, the visit cockpit). Inside the caller's transaction. */
export async function activeAllergiesByPatient(tx: Tx, patientIds: string[]) {
  if (!patientIds.length) return new Map<string, Awaited<ReturnType<typeof activeAllergiesFor>>>();
  const rows = await tx.select().from(patientAllergyEvents).where(inArray(patientAllergyEvents.patientId, patientIds))
    .orderBy(desc(patientAllergyEvents.recordedAt), desc(patientAllergyEvents.createdAt), desc(patientAllergyEvents.id));
  const seen = new Set<string>();
  const map = new Map<string, Awaited<ReturnType<typeof activeAllergiesFor>>>();
  for (const row of rows) {
    if (seen.has(row.allergyId)) continue;
    seen.add(row.allergyId);
    if (row.status !== "active") continue;
    const list = map.get(row.patientId) ?? [];
    list.push({ id: row.allergyId, allergyType: row.allergyType, category: row.category, substance: row.substance, reaction: row.reaction, severity: row.severity, certainty: row.certainty });
    map.set(row.patientId, list);
  }
  return map;
}
