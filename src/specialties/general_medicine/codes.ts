/**
 * Code lists of the general medicine module, shared by the database checks, the server and the screens. Labels live in
 * the module messages. No "@/" imports: the database schema reads these lists and drizzle-kit loads it without the alias.
 */

/** Checks a chronic follow-up plan can schedule. "other" carries a label typed by the clinician. */
export const CHECK_CODES = [
  "hba1c", "fasting_glucose", "lipid_panel", "creatinine_egfr", "potassium", "urine_albumin", "liver_enzymes",
  "tsh", "free_t4", "inr", "ecg", "eye_exam", "foot_exam", "spirometry", "peak_flow", "inhaler_technique",
  "influenza_vaccine", "pneumococcal_vaccine", "weight_waist", "other",
] as const;
export type CheckCode = (typeof CHECK_CODES)[number];

/** Intervals offered, in months. The clinician chooses one for each check: there is no default. */
export const CHECK_INTERVALS = [1, 2, 3, 4, 6, 12, 24] as const;
export const MIN_INTERVAL_MONTHS = 1;
export const MAX_INTERVAL_MONTHS = 60;
