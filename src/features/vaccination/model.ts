/**
 * Vaccination record (catalogue §1.8): doses given at the clinic or elsewhere, their lot, site and route, the next dose
 * date set by the clinician, and reactions observed. Plain values shared by the database schema, the services, the
 * screens and tests; no server code here.
 *
 * There is no vaccination calendar here on purpose: due dates are entered by the clinician until the official
 * Algerian calendar is provided (docs/MEDICAL-CATALOG.md §5). The list below names vaccines, it schedules nothing.
 */

export const VACCINES = [
  "bcg",
  "hepatitis_b",
  "polio_oral",
  "polio_inactivated",
  "pentavalent",
  "hexavalent",
  "pneumococcal",
  "rotavirus",
  "mmr",
  "dtp",
  "td",
  "tetanus",
  "influenza",
  "covid19",
  "meningococcal_acwy",
  "yellow_fever",
  "typhoid",
  "hepatitis_a",
  "hpv",
  "varicella",
  "rabies",
  "other",
] as const;
export type Vaccine = (typeof VACCINES)[number];

export const VACCINATION_ORIGINS = ["this_clinic", "elsewhere"] as const;
export type VaccinationOrigin = (typeof VACCINATION_ORIGINS)[number];
/** Where a dose given elsewhere is known from (the vaccination booklet is a document). */
export const ELSEWHERE_SOURCES = ["document", "patient", "relative", "other_doctor"] as const;
export type ElsewhereSource = (typeof ELSEWHERE_SOURCES)[number];
export const VACCINATION_ROUTES = ["intramuscular", "subcutaneous", "intradermal", "oral", "nasal"] as const;
export type VaccinationRoute = (typeof VACCINATION_ROUTES)[number];
export const VACCINATION_SITES = ["left_deltoid", "right_deltoid", "left_thigh", "right_thigh", "left_forearm", "right_forearm", "other"] as const;
export type VaccinationSite = (typeof VACCINATION_SITES)[number];
export const VACCINATION_EVENT_KINDS = ["recorded", "corrected", "reaction", "entered_in_error"] as const;
export type VaccinationEventKind = (typeof VACCINATION_EVENT_KINDS)[number];
export type VaccinationStatus = "given" | "entered_in_error";

/** Routes with no injection site. */
export const SITELESS_ROUTES: readonly VaccinationRoute[] = ["oral", "nasal"];
export const MAX_DOSE_NUMBER = 20;
/** A next dose is shown as "due soon" this many days ahead, and offered as a patient reminder. */
export const DUE_SOON_DAYS = 30;
export const REMINDER_AHEAD_DAYS = 7;
/** Late doses stop being offered as reminders after this many days (the clinician still sees them on the record). */
export const REMINDER_LATE_DAYS = 90;

export const TEXT_LIMITS = {
  vaccineName: 120,
  product: 120,
  lot: 60,
  place: 200,
  reaction: 1000,
  note: 1000,
  statusReason: 500,
} as const;

export class VaccinationError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

export const cleanText = (value: string | null | undefined, max: number) => {
  const trimmed = value?.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  return trimmed.slice(0, max);
};

export const isVaccine = (value: string): value is Vaccine => (VACCINES as readonly string[]).includes(value);

/**
 * Doses of the same vaccine belong together whatever the brand: the code, or the typed name for "other"
 * (case and accents ignored, so "Fièvre Q" and "fievre q" are one vaccine).
 */
export function vaccineKey(code: Vaccine, name: string | null): string {
  if (code !== "other") return code;
  return `other:${(name ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim()}`;
}

export type DueState = "late" | "due_soon" | "planned";

/** Next-dose state for a date the clinician set; `today` and `due` are date-only strings. */
export function dueState(due: string, today: string): DueState {
  if (due < today) return "late";
  const soon = new Date(`${today}T00:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + DUE_SOON_DAYS);
  return due <= soon.toISOString().slice(0, 10) ? "due_soon" : "planned";
}

export type DoseForDue = { vaccinationId: string; key: string; givenOn: string; nextDueOn: string | null };

/**
 * The next dose of each vaccine still to give: the latest dose of each vaccine decides (a later dose answers an
 * earlier "next dose" date). Sorted by date, the most urgent first.
 */
export function pendingDoses<T extends DoseForDue>(doses: T[]): T[] {
  const latest = new Map<string, T>();
  for (const dose of doses) {
    const seen = latest.get(dose.key);
    if (!seen || dose.givenOn > seen.givenOn || (dose.givenOn === seen.givenOn && (dose.nextDueOn ?? "") > (seen.nextDueOn ?? ""))) {
      latest.set(dose.key, dose);
    }
  }
  return [...latest.values()].filter((d) => d.nextDueOn !== null).sort((a, b) => a.nextDueOn!.localeCompare(b.nextDueOn!));
}
