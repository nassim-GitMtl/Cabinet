export const VITAL_KINDS = [
  "blood_pressure",
  "heart_rate",
  "temperature",
  "weight",
  "height",
  "head_circumference",
  "oxygen_saturation",
  "respiratory_rate",
  "capillary_glucose",
  "pain_score",
] as const;
export type VitalKind = (typeof VITAL_KINDS)[number];

/** Follow-up programmes of the medical core. Values are only ever added: the database enum follows this list. */
export const CHRONIC_PROGRAMS = ["hypertension", "type2_diabetes", "asthma_copd", "dyslipidemia", "thyroid", "anticoagulation", "other"] as const;
export type ChronicProgram = (typeof CHRONIC_PROGRAMS)[number];
export type ChronicStatus = "active" | "paused" | "completed";

/** Chronic follow-up programmes are medical practice: shown when the clinic practises anything besides dentistry. */
export const practisesMedicine = (specialties: readonly string[]) => specialties.some((s) => s !== "dentistry");
