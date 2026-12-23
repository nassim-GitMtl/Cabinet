import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { addDays, parseDateOnly, todayInZone } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import type { Tx } from "@/server/db/client";
import { memberships, patients, users, vaccinationEvents } from "@/server/db/schema";
import {
  cleanText,
  dueState,
  ELSEWHERE_SOURCES,
  MAX_DOSE_NUMBER,
  pendingDoses,
  REMINDER_AHEAD_DAYS,
  REMINDER_LATE_DAYS,
  SITELESS_ROUTES,
  TEXT_LIMITS as L,
  VACCINATION_ORIGINS,
  VACCINATION_ROUTES,
  VACCINATION_SITES,
  VaccinationError,
  vaccineKey,
  VACCINES,
  type DueState,
  type ElsewhereSource,
  type Vaccine,
  type VaccinationOrigin,
  type VaccinationRoute,
  type VaccinationSite,
} from "./model";

export { VaccinationError } from "./model";

const staff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, actorType: "staff" as const, actorUserId: ctx.userId });
const lock = (tx: Tx, key: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function oneOf<T extends string>(list: readonly T[], value: string | null | undefined, code: string): T {
  if (!value || !(list as readonly string[]).includes(value)) throw new VaccinationError(code);
  return value as T;
}
function optionalOf<T extends string>(list: readonly T[], value: string | null | undefined, code: string): T | null {
  return value ? oneOf(list, value, code) : null;
}
function dateOf(value: string | null | undefined, code: string): string | null {
  if (!value) return null;
  const parsed = parseDateOnly(value);
  if (!parsed) throw new VaccinationError(code);
  return parsed;
}

export type VaccinationInput = {
  vaccineCode: string;
  vaccineName: string | null;
  product: string | null;
  doseNumber: number | null;
  booster: boolean;
  givenOn: string | null;
  origin: string;
  administeredById: string | null;
  place: string | null;
  source: string | null;
  lot: string | null;
  expiresOn: string | null;
  route: string | null;
  site: string | null;
  nextDueOn: string | null;
  note: string | null;
};

/** Checks and normalises a dose; the vaccinator's membership is checked against the clinic in the transaction. */
function doseValues(ctx: ClinicContext, input: VaccinationInput) {
  const vaccineCode = oneOf(VACCINES, input.vaccineCode, "vaccineRequired") as Vaccine;
  const vaccineName = vaccineCode === "other" ? cleanText(input.vaccineName, L.vaccineName) : null;
  if (vaccineCode === "other" && !vaccineName) throw new VaccinationError("vaccineNameRequired");
  const origin = oneOf(VACCINATION_ORIGINS, input.origin, "origin") as VaccinationOrigin;
  const givenOn = dateOf(input.givenOn, "invalidDate");
  if (!givenOn) throw new VaccinationError("givenOnRequired");
  if (givenOn > todayInZone(ctx.organization.timezone)) throw new VaccinationError("futureDate");
  const nextDueOn = dateOf(input.nextDueOn, "invalidDate");
  if (nextDueOn && nextDueOn <= givenOn) throw new VaccinationError("nextBeforeGiven");
  const doseNumber = input.doseNumber;
  if (doseNumber !== null && (!Number.isInteger(doseNumber) || doseNumber < 1 || doseNumber > MAX_DOSE_NUMBER)) throw new VaccinationError("doseNumber");
  const route = optionalOf(VACCINATION_ROUTES, input.route, "route") as VaccinationRoute | null;
  const site = route && SITELESS_ROUTES.includes(route) ? null : (optionalOf(VACCINATION_SITES, input.site, "site") as VaccinationSite | null);
  let administeredById: string | null = null;
  let place: string | null = null;
  let source: ElsewhereSource | null = null;
  if (origin === "this_clinic") {
    administeredById = input.administeredById ?? ctx.membershipId;
    if (!UUID.test(administeredById)) throw new VaccinationError("vaccinatorUnavailable");
  } else {
    place = cleanText(input.place, L.place);
    source = oneOf(ELSEWHERE_SOURCES, input.source, "source") as ElsewhereSource;
  }
  return {
    vaccineCode, vaccineName, product: cleanText(input.product, L.product), doseNumber, booster: input.booster, givenOn, origin,
    administeredById, place, source, lot: cleanText(input.lot, L.lot), expiresOn: dateOf(input.expiresOn, "invalidDate"), route, site,
    nextDueOn, note: cleanText(input.note, L.note),
  };
}

async function requirePatient(tx: Tx, patientId: string) {
  if (!UUID.test(patientId)) throw new VaccinationError("patientUnavailable");
  const [patient] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.id, patientId)).limit(1);
  if (!patient) throw new VaccinationError("patientUnavailable");
}

async function requireVaccinator(tx: Tx, membershipId: string | null) {
  if (!membershipId) return;
  const [member] = await tx.select({ id: memberships.id }).from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.status, "active"))).limit(1);
  if (!member) throw new VaccinationError("vaccinatorUnavailable");
}

async function latestDose(tx: Tx, ctx: ClinicContext, vaccinationId: string) {
  if (!UUID.test(vaccinationId)) throw new VaccinationError("recordUnavailable");
  await lock(tx, `vaccination:${ctx.organizationId}:${vaccinationId}`);
  const [current] = await tx.select().from(vaccinationEvents).where(eq(vaccinationEvents.vaccinationId, vaccinationId))
    .orderBy(desc(vaccinationEvents.recordedAt), desc(vaccinationEvents.createdAt), desc(vaccinationEvents.id)).limit(1);
  if (!current) throw new VaccinationError("recordUnavailable");
  if (current.status === "entered_in_error") throw new VaccinationError("recordClosed");
  return current;
}

/** The dose copied as the start of the next event of its series (new id and timestamps from the database). */
function carried(row: typeof vaccinationEvents.$inferSelect): Omit<typeof row, "id" | "createdAt" | "recordedAt"> {
  const copy: Partial<typeof row> = { ...row };
  delete copy.id;
  delete copy.createdAt;
  delete copy.recordedAt;
  return copy as Omit<typeof row, "id" | "createdAt" | "recordedAt">;
}

export async function recordVaccination(ctx: ClinicContext, patientId: string, input: VaccinationInput) {
  requirePermission(ctx, "clinical.write");
  const values = doseValues(ctx, input);
  return tenantTx(ctx, async (tx) => {
    await requirePatient(tx, patientId);
    await requireVaccinator(tx, values.administeredById);
    const vaccinationId = randomUUID();
    await tx.insert(vaccinationEvents).values({
      organizationId: ctx.organizationId, patientId, vaccinationId, eventKind: "recorded", status: "given", ...values, createdByUserId: ctx.userId,
    });
    await audit(tx, {
      ...staff(ctx), action: "vaccination.recorded", entityType: "vaccination", entityId: vaccinationId, patientId,
      metadata: { origin: values.origin, nextDose: values.nextDueOn !== null },
    });
    return vaccinationId;
  });
}

/** A correction is a new event with the whole dose; where it was given and an observed reaction are kept. */
export async function correctVaccination(ctx: ClinicContext, vaccinationId: string, input: VaccinationInput) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const current = await latestDose(tx, ctx, vaccinationId);
    const values = doseValues(ctx, { ...input, origin: current.origin });
    await requireVaccinator(tx, values.administeredById);
    await tx.insert(vaccinationEvents).values({
      organizationId: ctx.organizationId, patientId: current.patientId, vaccinationId, supersedesId: current.id, eventKind: "corrected",
      status: "given", ...values, reaction: current.reaction, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "vaccination.corrected", entityType: "vaccination", entityId: vaccinationId, patientId: current.patientId });
    return current.patientId;
  });
}

/** Records a reaction observed after the dose (informative; the official report form comes with its model). */
export async function recordVaccinationReaction(ctx: ClinicContext, vaccinationId: string, observed: string | null) {
  requirePermission(ctx, "clinical.write");
  const text = cleanText(observed, L.reaction);
  if (!text) throw new VaccinationError("reactionRequired");
  return tenantTx(ctx, async (tx) => {
    const current = await latestDose(tx, ctx, vaccinationId);
    await tx.insert(vaccinationEvents).values({ ...carried(current), supersedesId: current.id, eventKind: "reaction", reaction: text, createdByUserId: ctx.userId });
    await audit(tx, { ...staff(ctx), action: "vaccination.reaction_recorded", entityType: "vaccination", entityId: vaccinationId, patientId: current.patientId });
    return current.patientId;
  });
}

export async function markVaccinationInError(ctx: ClinicContext, vaccinationId: string, reason: string | null) {
  requirePermission(ctx, "clinical.write");
  const statusReason = cleanText(reason, L.statusReason);
  if (!statusReason) throw new VaccinationError("reasonRequired");
  return tenantTx(ctx, async (tx) => {
    const current = await latestDose(tx, ctx, vaccinationId);
    await tx.insert(vaccinationEvents).values({
      ...carried(current), supersedesId: current.id, eventKind: "entered_in_error", status: "entered_in_error", statusReason, createdByUserId: ctx.userId,
    });
    await audit(tx, { ...staff(ctx), action: "vaccination.entered_in_error", entityType: "vaccination", entityId: vaccinationId, patientId: current.patientId });
    return current.patientId;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------------------------

export type DoseRow = {
  vaccinationId: string;
  vaccineCode: Vaccine;
  vaccineName: string | null;
  key: string;
  product: string | null;
  doseNumber: number | null;
  booster: boolean;
  givenOn: string;
  origin: VaccinationOrigin;
  administeredById: string | null;
  vaccinator: string | null;
  place: string | null;
  source: ElsewhereSource | null;
  lot: string | null;
  expiresOn: string | null;
  route: VaccinationRoute | null;
  site: VaccinationSite | null;
  nextDueOn: string | null;
  reaction: string | null;
  note: string | null;
  recordedAt: Date;
  firstRecordedAt: Date;
  author: string;
  corrected: boolean;
};
export type PendingDose = DoseRow & { nextDueOn: string; state: DueState };

/** Current doses of a patient (latest event of each series, errors left out), newest first. Caller checks permission. */
async function currentDoses(tx: Tx, patientId: string): Promise<DoseRow[]> {
  const rows = await tx.select({
    event: vaccinationEvents, author: users.fullName, vaccinator: memberships.displayName, vaccinatorTitle: memberships.title,
  }).from(vaccinationEvents)
    .innerJoin(users, eq(users.id, vaccinationEvents.createdByUserId))
    .leftJoin(memberships, eq(memberships.id, vaccinationEvents.administeredById))
    .where(eq(vaccinationEvents.patientId, patientId))
    .orderBy(desc(vaccinationEvents.recordedAt), desc(vaccinationEvents.createdAt), desc(vaccinationEvents.id)).limit(2000);
  // Rows come newest first: the first one met is the current state, the last one the dose as first recorded.
  const latest = new Map<string, (typeof rows)[number] & { corrected: boolean; firstRecordedAt: Date }>();
  for (const row of rows) {
    const seen = latest.get(row.event.vaccinationId);
    if (seen) {
      seen.corrected ||= row.event.eventKind === "corrected";
      seen.firstRecordedAt = row.event.recordedAt;
    } else {
      latest.set(row.event.vaccinationId, { ...row, corrected: row.event.eventKind === "corrected", firstRecordedAt: row.event.recordedAt });
    }
  }
  return [...latest.values()]
    .filter((row) => row.event.status === "given")
    .map(({ event: e, author, vaccinator, vaccinatorTitle, corrected, firstRecordedAt }) => ({
      vaccinationId: e.vaccinationId, vaccineCode: e.vaccineCode, vaccineName: e.vaccineName, key: vaccineKey(e.vaccineCode, e.vaccineName),
      product: e.product, doseNumber: e.doseNumber, booster: e.booster, givenOn: e.givenOn, origin: e.origin,
      administeredById: e.administeredById, vaccinator: vaccinator ? withTitle(vaccinatorTitle, vaccinator) : null, place: e.place,
      source: e.source as ElsewhereSource | null, lot: e.lot, expiresOn: e.expiresOn, route: e.route, site: e.site, nextDueOn: e.nextDueOn,
      reaction: e.reaction, note: e.note, recordedAt: e.recordedAt, firstRecordedAt, author, corrected,
    }))
    // Newest dose first; doses of the same day in the order they were first recorded (a later event does not move them).
    .sort((a, b) => b.givenOn.localeCompare(a.givenOn) || b.firstRecordedAt.getTime() - a.firstRecordedAt.getTime());
}

export async function getVaccinations(ctx: ClinicContext, patientId: string) {
  requirePermission(ctx, "clinical.read");
  const today = todayInZone(ctx.organization.timezone);
  return tenantTx(ctx, async (tx) => {
    await requirePatient(tx, patientId);
    const doses = await currentDoses(tx, patientId);
    const pending: PendingDose[] = pendingDoses(doses).map((d) => ({ ...d, nextDueOn: d.nextDueOn!, state: dueState(d.nextDueOn!, today) }));
    return { doses, pending, today };
  });
}

/** Members who can be named as the vaccinator, the current member first. */
export async function vaccinators(ctx: ClinicContext) {
  requirePermission(ctx, "clinical.write");
  return tenantTx(ctx, async (tx) => {
    const rows = await tx.select({ id: memberships.id, name: memberships.displayName, title: memberships.title })
      .from(memberships).where(eq(memberships.status, "active")).orderBy(asc(memberships.displayName));
    const list = rows.map((r) => ({ id: r.id, name: withTitle(r.title, r.name) }));
    return [...list.filter((r) => r.id === ctx.membershipId), ...list.filter((r) => r.id !== ctx.membershipId)];
  });
}

/**
 * Patients whose next dose (set by the clinician) is within a week or up to three months late, for the follow-up
 * list. Returns the earliest date per patient only: the reminder never names the vaccine. Runs inside the caller's
 * transaction; the caller checks its own permission.
 */
export async function vaccinationDueByPatient(tx: Tx, today: string): Promise<Map<string, string>> {
  const rows = await tx.execute<{ patient_id: string; key: string; given_on: string; next_due_on: string | null; vaccination_id: string }>(sql`
    with current_doses as (
      select distinct on (v.vaccination_id) v.vaccination_id, v.patient_id, v.status, v.vaccine_code::text as code,
             v.vaccine_name, to_char(v.given_on, 'YYYY-MM-DD') as given_on, to_char(v.next_due_on, 'YYYY-MM-DD') as next_due_on
        from vaccination_events v
       order by v.vaccination_id, v.recorded_at desc, v.created_at desc, v.id desc
    )
    select d.vaccination_id, d.patient_id, d.given_on, d.next_due_on,
           case when d.code = 'other' then 'other:' || d.vaccine_name else d.code end as key
      from current_doses d
     where d.status = 'given'
       and d.patient_id in (select patient_id from current_doses where status = 'given' and next_due_on is not null
                              and next_due_on::date between ${addDays(today, -REMINDER_LATE_DAYS)}::date and ${addDays(today, REMINDER_AHEAD_DAYS)}::date)`);
  const byPatient = new Map<string, { vaccinationId: string; key: string; givenOn: string; nextDueOn: string | null }[]>();
  for (const r of rows) {
    const [code, name] = r.key.startsWith("other:") ? ["other" as const, r.key.slice(6)] : [r.key as Vaccine, null];
    const list = byPatient.get(r.patient_id) ?? [];
    list.push({ vaccinationId: r.vaccination_id, key: vaccineKey(code, name), givenOn: r.given_on, nextDueOn: r.next_due_on });
    byPatient.set(r.patient_id, list);
  }
  const from = addDays(today, -REMINDER_LATE_DAYS);
  const to = addDays(today, REMINDER_AHEAD_DAYS);
  const due = new Map<string, string>();
  for (const [patientId, doses] of byPatient) {
    const next = pendingDoses(doses).find((d) => d.nextDueOn! >= from && d.nextDueOn! <= to);
    if (next) due.set(patientId, next.nextDueOn!);
  }
  return due;
}

/** Everything the printed vaccination card shows: the patient and every current dose. */
export async function getVaccinationCard(ctx: ClinicContext, patientId: string) {
  requirePermission(ctx, "clinical.read");
  if (!UUID.test(patientId)) return null;
  return tenantTx(ctx, async (tx) => {
    const [patient] = await tx.select({
      firstName: patients.firstName, lastName: patients.lastName, firstNameAr: patients.firstNameAr, lastNameAr: patients.lastNameAr,
      birthDate: patients.birthDate, birthDatePrecision: patients.birthDatePrecision, patientNumber: patients.patientNumber,
    }).from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!patient) return null;
    const doses = await currentDoses(tx, patientId);
    return { patient, doses };
  });
}
