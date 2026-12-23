import "server-only";

import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, notExists, sql } from "drizzle-orm";
import { createTranslator } from "next-intl";
import arMessages from "../../../messages/ar.json";
import enMessages from "../../../messages/en.json";
import frMessages from "../../../messages/fr.json";
import { activeAllergiesFor } from "@/features/medical-record/server";
import { visitEncounterFor } from "@/features/clinical-core/visit-encounter";
import { patientArabicName, patientDisplayName } from "@/features/patients/display";
import { ageOn, todayInZone } from "@/lib/dates";
import { audit } from "@/server/audit";
import { can, requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import { db } from "@/server/db/client";
import {
  correspondents,
  legalEntities,
  memberships,
  patientAlerts,
  patients,
  prescriptionEvents,
  prescriptionItems,
  prescriptions,
  prescriptionTemplates,
  questionnaireResponseEvents,
  questionnaireResponses,
  vitalObservations,
  type IssuerSnapshot,
  type PrescriptionDoctor,
  type PrescriptionWarning,
} from "@/server/db/schema";
import { nextCounter } from "@/server/db/tenant";
import {
  cleanLines,
  composeLine,
  mentionsPregnancy,
  PRESCRIPTION_KINDS,
  PRESCRIPTION_LANGUAGES,
  PrescriptionError,
  prescriptionNumber,
  prescriptionWarnings,
  type PrescriptionKind,
  type PrescriptionLanguage,
  type PrescriptionLine,
  type WarningContext,
} from "./model";
import { withTitle } from "@/lib/person-name";

export { PrescriptionError };

const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });

const translators = {
  fr: createTranslator({ locale: "fr", messages: frMessages }),
  ar: createTranslator({ locale: "ar", messages: arMessages }),
  en: createTranslator({ locale: "en", messages: enMessages }),
};

/** Line wording in the prescription's language, whatever the screen language of the person issuing it. */
export function lineTranslator(language: PrescriptionLanguage) {
  return (key: string, values?: Record<string, string | number>) => translators[language](`prescriptions.line.${key}` as never, values as never) as string;
}

/** Printout labels in the prescription's own language. */
export function prescriptionText(language: PrescriptionLanguage, key: string, values?: Record<string, string | number>): string {
  return translators[language](`prescriptions.printout.${key}` as never, values as never) as string;
}

const isKind = (value: unknown): value is PrescriptionKind => (PRESCRIPTION_KINDS as readonly unknown[]).includes(value);
const isLanguage = (value: unknown): value is PrescriptionLanguage => (PRESCRIPTION_LANGUAGES as readonly unknown[]).includes(value);

const doctorLabel = (doctor: { name: string; title: string | null }) => withTitle(doctor.title, doctor.name);

type PgError = { code?: string; constraint_name?: string; cause?: { code?: string; constraint_name?: string } };
const isUniqueViolation = (error: unknown) => (error as PgError).code === "23505" || (error as PgError).cause?.code === "23505";
const constraintOf = (error: unknown) => (error as PgError).constraint_name ?? (error as PgError).cause?.constraint_name;

function cleanNotes(value: string | null | undefined): string | null {
  const notes = value?.trim() ?? "";
  if (notes.length > 2000) throw new PrescriptionError("notesLength");
  return notes || null;
}

async function issuerSnapshot(tx: Tx): Promise<IssuerSnapshot | null> {
  const [entity] = await tx.select({ id: legalEntities.id }).from(legalEntities).orderBy(desc(legalEntities.isDefault), asc(legalEntities.createdAt)).limit(1);
  if (!entity) return null;
  const [row] = await tx.execute<{ s: IssuerSnapshot }>(sql`select app_private.issuer_snapshot_for(${entity.id}) as s`);
  return row?.s ?? null;
}

/** The signed-in practitioner, or null if they cannot prescribe (not a practitioner, or not active). */
async function prescriber(tx: Tx, ctx: ClinicContext) {
  const [doctor] = await tx
    .select({ name: memberships.displayName, title: memberships.title, specialties: memberships.practiceSpecialties })
    .from(memberships)
    .where(and(eq(memberships.id, ctx.membershipId), eq(memberships.status, "active"), eq(memberships.isProvider, true)))
    .limit(1);
  return doctor ?? null;
}

/** What the file says about allergies, pregnancy, age and weight, read when the prescription is written. */
async function warningContext(tx: Tx, ctx: ClinicContext, patient: { id: string; birthDate: string | null; sex: string | null }, today: string) {
  const [alerts, structured, [latestResponse], [weight]] = await Promise.all([
    tx
      .select({ kind: patientAlerts.kind, label: patientAlerts.label, details: patientAlerts.details })
      .from(patientAlerts)
      .where(and(eq(patientAlerts.patientId, patient.id), isNull(patientAlerts.resolvedAt))),
    activeAllergiesFor(tx, patient.id),
    tx
      .select({ answers: questionnaireResponses.answers })
      .from(questionnaireResponses)
      .where(
        and(
          eq(questionnaireResponses.patientId, patient.id),
          notExists(
            tx
              .select({ id: questionnaireResponseEvents.id })
              .from(questionnaireResponseEvents)
              .where(and(eq(questionnaireResponseEvents.responseId, questionnaireResponses.id), eq(questionnaireResponseEvents.kind, "withdrawn"))),
          ),
        ),
      )
      .orderBy(desc(questionnaireResponses.recordedAt))
      .limit(1),
    tx
      .select({ value: vitalObservations.value, observedAt: vitalObservations.observedAt })
      .from(vitalObservations)
      .where(and(eq(vitalObservations.patientId, patient.id), eq(vitalObservations.kind, "weight")))
      .orderBy(desc(vitalObservations.observedAt))
      .limit(1),
  ]);
  const age = patient.birthDate ? ageOn(patient.birthDate, today) : null;
  // Structured allergies and intolerances (substance, reaction) and the older free-text allergy alerts.
  const allergies = [
    ...structured.map((a) => [a.substance, a.reaction].filter(Boolean).join(" — ")),
    ...alerts.filter((a) => a.kind === "allergy").map((a) => [a.label, a.details].filter(Boolean).join(" — ")),
  ];
  const pregnancy =
    patient.sex !== "male" &&
    (latestResponse?.answers?.pregnancy?.value === "yes" || alerts.some((a) => a.kind !== "administrative" && mentionsPregnancy(`${a.label} ${a.details ?? ""}`)));
  // Doses for children follow their weight; an adult's weight is not printed.
  const child = age !== null && age < 15;
  const context: WarningContext = { allergies, pregnancy, age, weightKg: child && weight ? Number(weight.value) : null };
  return { context, weighedOn: child && weight ? todayInZone(ctx.organization.timezone, weight.observedAt) : null };
}

export type PrescriptionSupport = {
  /** Null when the signed-in member cannot prescribe. */
  doctor: string | null;
  allergies: string[];
  context: WarningContext;
  weighedOn: string | null;
  favourites: FavouriteOption[];
  /** Laboratories, imaging centres and hospitals of the clinic's directory, for orders. */
  performers: { id: string; name: string; kind: string }[];
};

export type FavouriteOption = { id: string; name: string; kind: PrescriptionKind; lines: PrescriptionLine[]; notes: string | null; isActive: boolean };

/** Everything the prescription dialog needs for one patient. */
export async function getPrescriptionSupport(ctx: ClinicContext, patientId: string): Promise<PrescriptionSupport> {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const [[patient], doctor] = await Promise.all([
      tx.select({ id: patients.id, birthDate: patients.birthDate, sex: patients.sex }).from(patients).where(eq(patients.id, patientId)).limit(1),
      can(ctx, "clinical.sign") ? prescriber(tx, ctx) : Promise.resolve(null),
    ]);
    if (!patient) throw new PrescriptionError("patientUnavailable");
    const { context, weighedOn } = await warningContext(tx, ctx, patient, todayInZone(ctx.organization.timezone));
    const favourites = doctor ? await favouritesOf(tx, ctx, false) : [];
    const performers = doctor
      ? await tx
          .select({ id: correspondents.id, name: correspondents.name, kind: correspondents.kind })
          .from(correspondents)
          .where(and(eq(correspondents.isActive, true), inArray(correspondents.kind, ["laboratory", "imaging_centre", "hospital", "other"])))
          .orderBy(asc(correspondents.name))
      : [];
    return {
      doctor: doctor ? doctorLabel({ name: doctor.name, title: doctor.title?.trim() || null }) : null,
      allergies: context.allergies,
      context,
      weighedOn,
      favourites,
      performers,
    };
  });
}

export type IssueInput = {
  kind: PrescriptionKind;
  language: PrescriptionLanguage;
  lines: unknown;
  notes?: string | null;
  appointmentId?: string | null;
  /** The prescription this one renews, if any. */
  renewsId?: string | null;
  /** Laboratory and imaging orders only. */
  urgency?: string | null;
  clinicalInfo?: string | null;
  performerId?: string | null;
};

const ORDER_KINDS: readonly PrescriptionKind[] = ["laboratory", "imaging"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Urgency, clinical information and performer of a laboratory or imaging order; nothing for other kinds. */
async function orderDetails(tx: Tx, kind: PrescriptionKind, input: IssueInput) {
  if (!ORDER_KINDS.includes(kind)) return { urgency: null, clinicalInfo: null, performerId: null, performerName: null };
  const urgency = input.urgency === "urgent" ? "urgent" : "routine";
  const clinicalInfo = input.clinicalInfo?.trim() || null;
  if (clinicalInfo && clinicalInfo.length > 1000) throw new PrescriptionError("clinicalInfoLength");
  if (!input.performerId) return { urgency, clinicalInfo, performerId: null, performerName: null };
  if (!UUID.test(input.performerId)) throw new PrescriptionError("performerUnavailable");
  const [performer] = await tx
    .select({ id: correspondents.id, name: correspondents.name, isActive: correspondents.isActive })
    .from(correspondents)
    .where(eq(correspondents.id, input.performerId))
    .limit(1);
  if (!performer || !performer.isActive) throw new PrescriptionError("performerUnavailable");
  return { urgency, clinicalInfo, performerId: performer.id, performerName: performer.name };
}

/**
 * Issues a prescription in the name of the signed-in practitioner: numbered in the clinic's yearly register, frozen with
 * its lines, the clinic identity, the doctor and the patient details of the day, and checkable through its QR code.
 */
export async function issuePrescription(ctx: ClinicContext, patientId: string, input: IssueInput): Promise<{ id: string; number: string }> {
  requirePermission(ctx, "clinical.sign");
  if (!isKind(input.kind) || !isLanguage(input.language)) throw new PrescriptionError("invalid");
  const lines = cleanLines(input.kind, input.lines);
  const notes = cleanNotes(input.notes);

  return tenantTx(ctx, async (tx) => {
    const [doctor, [patient]] = await Promise.all([prescriber(tx, ctx), tx.select().from(patients).where(eq(patients.id, patientId)).limit(1)]);
    if (!doctor) throw new PrescriptionError("notPractitioner");
    if (!patient || patient.status === "archived" || patient.status === "deceased" || patient.deceasedAt) throw new PrescriptionError("patientUnavailable");

    if (input.renewsId) {
      const [original] = await tx.select({ patientId: prescriptions.patientId }).from(prescriptions).where(eq(prescriptions.id, input.renewsId)).limit(1);
      if (!original || original.patientId !== patientId) throw new PrescriptionError("prescriptionUnavailable");
    }
    const order = await orderDetails(tx, input.kind, input);
    const encounterId = input.appointmentId ? await visitEncounterFor(tx, ctx, input.appointmentId, patientId) : null;
    if (input.appointmentId && !encounterId) throw new PrescriptionError("appointmentUnavailable");

    const issuedOn = todayInZone(ctx.organization.timezone);
    const { context, weighedOn } = await warningContext(tx, ctx, patient, issuedOn);
    const warnings: PrescriptionWarning[] = prescriptionWarnings(input.kind, lines, context);
    const issuer = await issuerSnapshot(tx);
    const t = translators[input.language];
    const specialty = doctor.specialties[0];
    const doctorSnapshot: PrescriptionDoctor = {
      name: doctor.name,
      title: doctor.title?.trim() || null,
      specialty: specialty ? (t(`specialties.names.${specialty}` as never) as string) : null,
    };
    const patientName = input.language === "ar" ? patientArabicName(patient) ?? patientDisplayName(patient) : patientDisplayName(patient);

    const year = issuedOn.slice(0, 4);
    const sequence = await nextCounter(tx, ctx.organizationId, `prescription:${year}`);
    const number = prescriptionNumber(year, sequence);
    const [row] = await tx
      .insert(prescriptions)
      .values({
        organizationId: ctx.organizationId,
        patientId,
        encounterId,
        providerId: ctx.membershipId,
        kind: input.kind,
        language: input.language,
        sequence,
        number,
        notes,
        warnings,
        patient: { name: patientName, age: context.age, weightKg: context.weightKg, weighedOn },
        issuer,
        doctor: doctorSnapshot,
        issuedOn,
        renewsId: input.renewsId || null,
        ...order,
        verificationToken: randomBytes(32).toString("base64url"),
        createdByUserId: ctx.userId,
      })
      .returning({ id: prescriptions.id });
    const compose = lineTranslator(input.language);
    await tx.insert(prescriptionItems).values(
      lines.map((line, index) => ({ organizationId: ctx.organizationId, prescriptionId: row!.id, position: index + 1, ...line, text: composeLine(line, compose) })),
    );
    await audit(tx, {
      ...staff(ctx),
      action: "prescription.issued",
      entityType: "prescription",
      entityId: row!.id,
      patientId,
      metadata: {
        kind: input.kind, number, lines: lines.length, warnings: warnings.map((w) => w.code), renews: input.renewsId ?? null,
        ...(order.urgency ? { urgency: order.urgency, performer: order.performerId !== null } : {}),
      },
    });
    return { id: row!.id, number };
  });
}

/** Withdraws an issued prescription. It stays in the register, marked cancelled, and its QR check says so. */
export async function cancelPrescription(ctx: ClinicContext, prescriptionId: string, reasonInput: string) {
  requirePermission(ctx, "clinical.read");
  const reason = reasonInput.trim();
  if (!reason || reason.length > 500) throw new PrescriptionError("reasonRequired");
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx
      .select({ id: prescriptions.id, patientId: prescriptions.patientId, number: prescriptions.number, createdByUserId: prescriptions.createdByUserId })
      .from(prescriptions)
      .where(eq(prescriptions.id, prescriptionId))
      .limit(1);
    if (!row) throw new PrescriptionError("prescriptionUnavailable");
    // The prescriber withdraws their own prescription; anyone else's needs the clinic owner.
    requirePermission(ctx, row.createdByUserId === ctx.userId ? "clinical.sign" : "org.settings.manage");
    const [cancelled] = await tx
      .select({ id: prescriptionEvents.id })
      .from(prescriptionEvents)
      .where(and(eq(prescriptionEvents.prescriptionId, row.id), eq(prescriptionEvents.kind, "cancelled")))
      .limit(1);
    if (cancelled) throw new PrescriptionError("alreadyCancelled");
    await tx.insert(prescriptionEvents).values({ organizationId: ctx.organizationId, prescriptionId: row.id, kind: "cancelled", reason, createdByUserId: ctx.userId });
    await audit(tx, { ...staff(ctx), action: "prescription.cancelled", entityType: "prescription", entityId: row.id, patientId: row.patientId, metadata: { number: row.number } });
  }).catch((error: unknown) => {
    if (isUniqueViolation(error) && constraintOf(error) === "prescription_events_one_cancel_uq") throw new PrescriptionError("alreadyCancelled");
    throw error;
  });
}

export type PrescriptionItemRow = PrescriptionLine & { position: number; text: string };

export type PatientPrescriptionRow = {
  id: string;
  kind: PrescriptionKind;
  language: PrescriptionLanguage;
  number: string;
  issuedOn: string;
  doctor: string;
  authoredByMe: boolean;
  cancelled: boolean;
  cancelReason: string | null;
  renewsNumber: string | null;
  notes: string | null;
  warnings: PrescriptionWarning[];
  items: PrescriptionItemRow[];
};

const itemColumns = {
  prescriptionId: prescriptionItems.prescriptionId,
  position: prescriptionItems.position,
  label: prescriptionItems.label,
  dose: prescriptionItems.dose,
  frequencyCount: prescriptionItems.frequencyCount,
  frequencyUnit: prescriptionItems.frequencyUnit,
  asNeeded: prescriptionItems.asNeeded,
  timing: prescriptionItems.timing,
  route: prescriptionItems.route,
  durationValue: prescriptionItems.durationValue,
  durationUnit: prescriptionItems.durationUnit,
  quantity: prescriptionItems.quantity,
  nonSubstitutable: prescriptionItems.nonSubstitutable,
  renewals: prescriptionItems.renewals,
  sessions: prescriptionItems.sessions,
  instructions: prescriptionItems.instructions,
  text: prescriptionItems.text,
};

async function itemsOf(tx: Tx, ids: string[]) {
  const byPrescription = new Map<string, PrescriptionItemRow[]>();
  if (!ids.length) return byPrescription;
  const rows = await tx.select(itemColumns).from(prescriptionItems).where(inArray(prescriptionItems.prescriptionId, ids)).orderBy(asc(prescriptionItems.position));
  for (const { prescriptionId, ...item } of rows) {
    const list = byPrescription.get(prescriptionId) ?? [];
    list.push(item);
    byPrescription.set(prescriptionId, list);
  }
  return byPrescription;
}

async function cancellationsOf(tx: Tx, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await tx
    .select({ prescriptionId: prescriptionEvents.prescriptionId, reason: prescriptionEvents.reason })
    .from(prescriptionEvents)
    .where(and(inArray(prescriptionEvents.prescriptionId, ids), eq(prescriptionEvents.kind, "cancelled")));
  return new Map(rows.map((r) => [r.prescriptionId, r.reason]));
}

/** The patient's prescriptions, newest first, with their lines. */
export async function listPatientPrescriptions(ctx: ClinicContext, patientId: string): Promise<PatientPrescriptionRow[]> {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const rows = await tx.select().from(prescriptions).where(eq(prescriptions.patientId, patientId)).orderBy(desc(prescriptions.issuedAt));
    const ids = rows.map((r) => r.id);
    const [items, cancellations] = await Promise.all([itemsOf(tx, ids), cancellationsOf(tx, ids)]);
    const numbers = new Map(rows.map((r) => [r.id, r.number]));
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      language: row.language as PrescriptionLanguage,
      number: row.number,
      issuedOn: row.issuedOn,
      doctor: doctorLabel(row.doctor),
      authoredByMe: row.createdByUserId === ctx.userId,
      cancelled: cancellations.has(row.id),
      cancelReason: cancellations.get(row.id) ?? null,
      renewsNumber: row.renewsId ? numbers.get(row.renewsId) ?? null : null,
      notes: row.notes,
      warnings: row.warnings,
      items: items.get(row.id) ?? [],
    }));
  });
}

/** Everything the printout needs: the frozen prescription, its lines and whether it was withdrawn since. */
export async function getPrescriptionForPrint(ctx: ClinicContext, prescriptionId: string) {
  requirePermission(ctx, "clinical.read");
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx.select().from(prescriptions).where(eq(prescriptions.id, prescriptionId)).limit(1);
    if (!row) return null;
    const [items, cancellations, [renewed]] = await Promise.all([
      itemsOf(tx, [row.id]),
      cancellationsOf(tx, [row.id]),
      row.renewsId ? tx.select({ number: prescriptions.number }).from(prescriptions).where(eq(prescriptions.id, row.renewsId)).limit(1) : Promise.resolve([]),
    ]);
    return {
      prescription: { ...row, language: row.language as PrescriptionLanguage, doctorLabel: doctorLabel(row.doctor) },
      items: items.get(row.id) ?? [],
      cancelled: cancellations.has(row.id),
      renewsNumber: renewed?.number ?? null,
    };
  });
}

export type PrescriptionVerification = {
  clinicName: string;
  kind: PrescriptionKind;
  number: string;
  issuedOn: string;
  doctor: string;
  cancelled: boolean;
};

/** Public QR check: who issued which prescription, when, and whether it still stands. Never the patient or the lines. */
export async function verifyPrescription(token: string): Promise<PrescriptionVerification | null> {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return null;
  const [row] = await db.execute<{
    clinic_name: string;
    kind: PrescriptionKind;
    number: string;
    issued_on: string;
    doctor_name: string;
    doctor_title: string | null;
    cancelled_at: string | null;
  }>(sql`select clinic_name, kind, number, issued_on::text as issued_on, doctor_name, doctor_title, cancelled_at::text as cancelled_at
           from app_private.verify_prescription(${token})`);
  if (!row) return null;
  return {
    clinicName: row.clinic_name,
    kind: row.kind,
    number: row.number,
    issuedOn: row.issued_on,
    doctor: doctorLabel({ name: row.doctor_name, title: row.doctor_title }),
    cancelled: !!row.cancelled_at,
  };
}

async function favouritesOf(tx: Tx, ctx: ClinicContext, includeInactive: boolean): Promise<FavouriteOption[]> {
  const rows = await tx
    .select()
    .from(prescriptionTemplates)
    .where(and(eq(prescriptionTemplates.membershipId, ctx.membershipId), includeInactive ? undefined : eq(prescriptionTemplates.isActive, true)))
    .orderBy(desc(prescriptionTemplates.isActive), asc(prescriptionTemplates.name));
  return rows.map((row) => ({ id: row.id, name: row.name, kind: row.kind, lines: row.items, notes: row.notes, isActive: row.isActive }));
}

/** The signed-in practitioner's favourite prescriptions. */
export async function listFavourites(ctx: ClinicContext, options: { includeInactive?: boolean } = {}): Promise<FavouriteOption[]> {
  requirePermission(ctx, "clinical.sign");
  return tenantTx(ctx, (tx) => favouritesOf(tx, ctx, !!options.includeInactive));
}

export type FavouriteInput = { name: string; kind: PrescriptionKind; lines: unknown; notes?: string | null; isActive: boolean };

/** Saves (id null) or edits one of the practitioner's own favourites. Favourites are switched off, never deleted. */
export async function saveFavourite(ctx: ClinicContext, id: string | null, input: FavouriteInput): Promise<string> {
  requirePermission(ctx, "clinical.sign");
  if (!isKind(input.kind)) throw new PrescriptionError("invalid");
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name || name.length > 120) throw new PrescriptionError("nameLength");
  const values = { name, kind: input.kind, items: cleanLines(input.kind, input.lines), notes: cleanNotes(input.notes), isActive: input.isActive };
  try {
    return await tenantTx(ctx, async (tx) => {
      if (!(await prescriber(tx, ctx))) throw new PrescriptionError("notPractitioner");
      // Saving under the name of an existing favourite (even one switched off) updates that favourite.
      if (!id) {
        const [existing] = await tx
          .select({ id: prescriptionTemplates.id })
          .from(prescriptionTemplates)
          .where(and(eq(prescriptionTemplates.membershipId, ctx.membershipId), eq(prescriptionTemplates.name, name)))
          .limit(1);
        id = existing?.id ?? null;
      }
      if (id) {
        const [row] = await tx
          .update(prescriptionTemplates)
          .set({ ...values, updatedAt: new Date() })
          .where(and(eq(prescriptionTemplates.id, id), eq(prescriptionTemplates.membershipId, ctx.membershipId)))
          .returning({ id: prescriptionTemplates.id });
        if (!row) throw new PrescriptionError("favouriteUnavailable");
        await audit(tx, { ...staff(ctx), action: "prescription_template.updated", entityType: "prescription_template", entityId: row.id, metadata: { kind: values.kind, isActive: values.isActive } });
        return row.id;
      }
      const [row] = await tx
        .insert(prescriptionTemplates)
        .values({ organizationId: ctx.organizationId, membershipId: ctx.membershipId, ...values, createdByUserId: ctx.userId })
        .returning({ id: prescriptionTemplates.id });
      await audit(tx, { ...staff(ctx), action: "prescription_template.created", entityType: "prescription_template", entityId: row!.id, metadata: { kind: values.kind } });
      return row!.id;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new PrescriptionError("duplicateName");
    throw error;
  }
}

/** Switches one of the practitioner's favourites off (or back on). */
export async function setFavouriteActive(ctx: ClinicContext, id: string, isActive: boolean) {
  requirePermission(ctx, "clinical.sign");
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx
      .update(prescriptionTemplates)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(prescriptionTemplates.id, id), eq(prescriptionTemplates.membershipId, ctx.membershipId)))
      .returning({ id: prescriptionTemplates.id, kind: prescriptionTemplates.kind });
    if (!row) throw new PrescriptionError("favouriteUnavailable");
    await audit(tx, { ...staff(ctx), action: "prescription_template.updated", entityType: "prescription_template", entityId: row.id, metadata: { kind: row.kind, isActive } });
  });
}
