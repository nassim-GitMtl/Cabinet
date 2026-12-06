/**
 * Specialties a clinic can practise (docs/SPECIALTIES.md). A clinic has one or more; dentistry is the default and keeps
 * every dental tool. The database check constraint `*_practice_specialties_ck` lists the same keys (migration 0071).
 */
export const PRACTICE_SPECIALTIES = [
  "dentistry",
  "general_medicine",
  "pediatrics",
  "gynecology_obstetrics",
  "cardiology",
  "dermatology",
  "ophthalmology",
  "otolaryngology",
  "endocrinology",
  "physiotherapy",
  "psychiatry",
  "radiology",
  "laboratory",
  "other",
] as const;

export type PracticeSpecialty = (typeof PRACTICE_SPECIALTIES)[number];

export const DEFAULT_PRACTICE_SPECIALTIES: readonly PracticeSpecialty[] = ["dentistry"];

export function isPracticeSpecialty(value: unknown): value is PracticeSpecialty {
  return typeof value === "string" && (PRACTICE_SPECIALTIES as readonly string[]).includes(value);
}

/** Known keys only, without duplicates, in the canonical order (may be empty: forms then ask for one). */
export function parsePracticeSpecialties(values: readonly unknown[] | null | undefined): PracticeSpecialty[] {
  const chosen = new Set((values ?? []).filter(isPracticeSpecialty));
  return PRACTICE_SPECIALTIES.filter((key) => chosen.has(key));
}

/** As `parsePracticeSpecialties`, but empty or unknown input falls back to dentistry (stored rows, old callers). */
export function normalizePracticeSpecialties(values: readonly unknown[] | null | undefined): PracticeSpecialty[] {
  const list = parsePracticeSpecialties(values);
  return list.length ? list : [...DEFAULT_PRACTICE_SPECIALTIES];
}

/** Dental tools (tooth chart, FDI guide, dental price list and notes) belong to clinics that practise dentistry. */
export function practisesDentistry(specialties: readonly string[]): boolean {
  return specialties.includes("dentistry");
}

/** Any specialty other than dentistry gets the shared medical core (consultations, medical roles and price list). */
export function practisesMedicine(specialties: readonly string[]): boolean {
  return specialties.some((key) => key !== "dentistry");
}

/**
 * Medical-doctor specialties that may also use the clinic's general-medicine catalogue.
 * Diagnostic/support professions stay isolated: dentistry, physiotherapy, radiology and laboratory never inherit it.
 * `other` is deliberately excluded because an unknown scope must not grant clinical services implicitly.
 */
export const GENERAL_MEDICINE_COMPATIBLE_SPECIALTIES: readonly PracticeSpecialty[] = [
  "general_medicine",
  "pediatrics",
  "gynecology_obstetrics",
  "cardiology",
  "dermatology",
  "ophthalmology",
  "otolaryngology",
  "endocrinology",
  "psychiatry",
];

/** Whether practitioners in `specialties` may select a service category. Null categories are truly shared. */
export function isServiceSpecialtyCompatible(
  categorySpecialty: string | null,
  specialties: readonly string[],
): boolean {
  if (categorySpecialty === null) return true;
  if (specialties.includes(categorySpecialty)) return true;
  return categorySpecialty === "general_medicine"
    && specialties.some((specialty) => GENERAL_MEDICINE_COMPATIBLE_SPECIALTIES.includes(specialty as PracticeSpecialty));
}

/**
 * Specialties a member practises inside this clinic: their assigned ones the clinic still practises, or the clinic's
 * whole list when none is left. Used to put a practitioner's own services first in pickers.
 */
export function memberPracticeSpecialties(assigned: readonly unknown[] | null | undefined, organization: readonly PracticeSpecialty[]): PracticeSpecialty[] {
  const own = parsePracticeSpecialties(assigned).filter((key) => organization.includes(key));
  return own.length ? own : [...organization];
}

/**
 * Service categories whose services may be priced or recorded per tooth, surface, arch or quadrant: dental ones, and
 * shared ones in a clinic that practises dentistry.
 */
export function allowsDentalAnatomy(categorySpecialty: string | null, clinicSpecialties: readonly string[]): boolean {
  return categorySpecialty === "dentistry" || (categorySpecialty === null && practisesDentistry(clinicSpecialties));
}
