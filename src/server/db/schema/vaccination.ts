import { sql } from "drizzle-orm";
import { boolean, check, date, index, pgEnum, pgTable, smallint, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { VACCINATION_EVENT_KINDS, VACCINATION_ORIGINS, VACCINATION_ROUTES, VACCINATION_SITES, VACCINES } from "../../../features/vaccination/model";
import { createdAt, id, organizationId } from "./_shared";
import { medicalRecordSource } from "./medical-record";
import { patients } from "./patients";
import { memberships, organizations, users } from "./platform";

export const vaccineCode = pgEnum("vaccine_code", VACCINES);
export const vaccinationOrigin = pgEnum("vaccination_origin", VACCINATION_ORIGINS);
export const vaccinationRoute = pgEnum("vaccination_route", VACCINATION_ROUTES);
export const vaccinationSite = pgEnum("vaccination_site", VACCINATION_SITES);
export const vaccinationEventKind = pgEnum("vaccination_event_kind", VACCINATION_EVENT_KINDS);
export const vaccinationStatus = pgEnum("vaccination_status", ["given", "entered_in_error"]);

/**
 * One dose per series (`vaccination_id`), append-only: a correction, an observed reaction or "entered in error" is a
 * new event carrying the whole dose and pointing to the one it replaces. The next dose date is the clinician's.
 */
export const vaccinationEvents = pgTable(
  "vaccination_events",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    patientId: uuid("patient_id").notNull().references(() => patients.id),
    vaccinationId: uuid("vaccination_id").notNull(),
    supersedesId: uuid("supersedes_id").references((): AnyPgColumn => vaccinationEvents.id),
    eventKind: vaccinationEventKind("event_kind").notNull(),
    status: vaccinationStatus("status").notNull(),
    vaccineCode: vaccineCode("vaccine_code").notNull(),
    /** Typed name, only for a vaccine outside the list. */
    vaccineName: text("vaccine_name"),
    /** Brand or product as on the box or the booklet. */
    product: text("product"),
    doseNumber: smallint("dose_number"),
    booster: boolean("booster").notNull().default(false),
    givenOn: date("given_on", { mode: "string" }).notNull(),
    origin: vaccinationOrigin("origin").notNull(),
    /** Who vaccinated, for a dose given at the clinic. */
    administeredById: uuid("administered_by_id").references(() => memberships.id),
    /** Where, and how it is known, for a dose given elsewhere. */
    place: text("place"),
    source: medicalRecordSource("source"),
    lot: text("lot"),
    expiresOn: date("expires_on", { mode: "string" }),
    route: vaccinationRoute("route"),
    site: vaccinationSite("site"),
    nextDueOn: date("next_due_on", { mode: "string" }),
    reaction: text("reaction"),
    note: text("note"),
    statusReason: text("status_reason"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("vaccination_events_name_ck", sql`(${t.vaccineCode} = 'other') = (coalesce(length(trim(${t.vaccineName})), 0) between 1 and 120)`),
    check("vaccination_events_text_ck", sql`coalesce(length(${t.product}), 0) <= 120 and coalesce(length(${t.lot}), 0) <= 60 and coalesce(length(${t.place}), 0) <= 200 and coalesce(length(${t.reaction}), 0) <= 1000 and coalesce(length(${t.note}), 0) <= 1000 and coalesce(length(${t.statusReason}), 0) <= 500`),
    check("vaccination_events_dose_ck", sql`${t.doseNumber} is null or ${t.doseNumber} between 1 and 20`),
    check("vaccination_events_origin_ck", sql`(${t.origin} = 'this_clinic' and ${t.administeredById} is not null and ${t.place} is null and ${t.source} is null) or (${t.origin} = 'elsewhere' and ${t.administeredById} is null and ${t.source} is not null)`),
    check("vaccination_events_next_ck", sql`${t.nextDueOn} is null or ${t.nextDueOn} > ${t.givenOn}`),
    check("vaccination_events_site_ck", sql`${t.site} is null or ${t.route} is null or ${t.route} not in ('oral', 'nasal')`),
    check("vaccination_events_reaction_ck", sql`${t.eventKind} <> 'reaction' or coalesce(length(trim(${t.reaction})), 0) >= 1`),
    check("vaccination_events_status_ck", sql`(${t.status} = 'entered_in_error') = (${t.eventKind} = 'entered_in_error') and (${t.status} = 'given' or coalesce(length(trim(${t.statusReason})), 0) >= 1)`),
    index("vaccination_events_patient_idx").on(t.organizationId, t.patientId, t.givenOn),
    index("vaccination_events_series_idx").on(t.organizationId, t.vaccinationId, t.recordedAt),
    index("vaccination_events_due_idx").on(t.organizationId, t.nextDueOn).where(sql`${t.nextDueOn} is not null`),
    uniqueIndex("vaccination_events_one_successor_uq").on(t.supersedesId).where(sql`${t.supersedesId} is not null`),
    uniqueIndex("vaccination_events_one_root_uq").on(t.vaccinationId).where(sql`${t.supersedesId} is null`),
  ],
);
