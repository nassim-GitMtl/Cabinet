/**
 * Structured medical record (catalogue §1.1): allergies and intolerances, history (antécédents), the patient profile
 * (blood group, lifestyle, occupation, social situation, obstetric summary), current treatments and insurance cover.
 * Plain values shared by the database schema, the services and the screens; no server code here.
 */

export const ALLERGY_TYPES = ["allergy", "intolerance"] as const;
export type AllergyType = (typeof ALLERGY_TYPES)[number];
export const ALLERGY_CATEGORIES = ["medication", "food", "environment", "latex", "contrast", "other"] as const;
export type AllergyCategory = (typeof ALLERGY_CATEGORIES)[number];
export const ALLERGY_SEVERITIES = ["unknown", "mild", "moderate", "severe", "life_threatening"] as const;
export type AllergySeverity = (typeof ALLERGY_SEVERITIES)[number];
export const ALLERGY_CERTAINTIES = ["suspected", "confirmed"] as const;
export type AllergyCertainty = (typeof ALLERGY_CERTAINTIES)[number];
export const RECORD_SOURCES = ["patient", "relative", "clinician", "other_doctor", "document"] as const;
export type RecordSource = (typeof RECORD_SOURCES)[number];
export type AllergyStatus = "active" | "inactive" | "entered_in_error";

export const HISTORY_CATEGORIES = ["medical", "surgical", "family", "implant"] as const;
export type HistoryCategory = (typeof HISTORY_CATEGORIES)[number];
export const FAMILY_RELATIVES = ["mother", "father", "sibling", "child", "grandparent", "aunt_uncle", "other"] as const;
export type FamilyRelative = (typeof FAMILY_RELATIVES)[number];

export const BLOOD_GROUPS = ["A", "B", "AB", "O"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];
export const RH_FACTORS = ["positive", "negative"] as const;
export type RhFactor = (typeof RH_FACTORS)[number];
export const TOBACCO_STATUSES = ["never", "former", "current"] as const;
export type TobaccoStatus = (typeof TOBACCO_STATUSES)[number];
export const ALCOHOL_STATUSES = ["never", "former", "occasional", "regular"] as const;
export type AlcoholStatus = (typeof ALCOHOL_STATUSES)[number];

export const MEDICATION_ORIGINS = ["this_clinic", "other_doctor", "self_medication"] as const;
export type MedicationOrigin = (typeof MEDICATION_ORIGINS)[number];
export type MedicationStatus = "active" | "stopped" | "entered_in_error";

export const COVERAGE_PAYERS = ["cnas", "casnos", "military", "private_insurer", "company", "other"] as const;
export type CoveragePayer = (typeof COVERAGE_PAYERS)[number];
export const COVERAGE_HOLDERS = ["self", "beneficiary"] as const;
export type CoverageHolder = (typeof COVERAGE_HOLDERS)[number];
export const BENEFICIARY_RELATIONS = ["spouse", "child", "parent", "other"] as const;
export type BeneficiaryRelation = (typeof BENEFICIARY_RELATIONS)[number];
/** Payers that need their name typed (the public funds are known by their code). */
export const NAMED_PAYERS: readonly CoveragePayer[] = ["private_insurer", "company", "other"];

/** Sections of the patient profile; each form saves one section and keeps the others as they were. */
export const PROFILE_SECTIONS = ["blood", "allergyStatement", "lifestyle", "occupation", "social", "obstetric"] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

export type ProfileValues = {
  bloodGroup: BloodGroup | null;
  rhFactor: RhFactor | null;
  noKnownAllergies: boolean;
  tobaccoStatus: TobaccoStatus | null;
  tobaccoPackYears: number | null;
  tobaccoQuitYear: number | null;
  smokelessStatus: TobaccoStatus | null;
  alcoholStatus: AlcoholStatus | null;
  physicalActivity: string | null;
  diet: string | null;
  sleep: string | null;
  occupation: string | null;
  exposures: string | null;
  livesAlone: boolean | null;
  caregiver: string | null;
  socialNote: string | null;
  gravidity: number | null;
  parity: number | null;
  caesareans: number | null;
  pregnancyLosses: number | null;
  livingChildren: number | null;
  obstetricNote: string | null;
};

export const EMPTY_PROFILE: ProfileValues = {
  bloodGroup: null, rhFactor: null, noKnownAllergies: false,
  tobaccoStatus: null, tobaccoPackYears: null, tobaccoQuitYear: null, smokelessStatus: null, alcoholStatus: null,
  physicalActivity: null, diet: null, sleep: null, occupation: null, exposures: null,
  livesAlone: null, caregiver: null, socialNote: null,
  gravidity: null, parity: null, caesareans: null, pregnancyLosses: null, livingChildren: null, obstetricNote: null,
};

/** The profile fields each section owns. */
export const SECTION_FIELDS: Record<ProfileSection, readonly (keyof ProfileValues)[]> = {
  blood: ["bloodGroup", "rhFactor"],
  allergyStatement: ["noKnownAllergies"],
  lifestyle: ["tobaccoStatus", "tobaccoPackYears", "tobaccoQuitYear", "smokelessStatus", "alcoholStatus", "physicalActivity", "diet", "sleep"],
  occupation: ["occupation", "exposures"],
  social: ["livesAlone", "caregiver", "socialNote"],
  obstetric: ["gravidity", "parity", "caesareans", "pregnancyLosses", "livingChildren", "obstetricNote"],
};

export const TEXT_LIMITS = {
  substance: 200, reaction: 500, allergyNote: 2000, statusReason: 500,
  historyLabel: 300, historyDetails: 2000,
  shortText: 300, occupation: 200, exposures: 1000, caregiver: 200, longNote: 1000,
  medicationName: 200, dosage: 300, indication: 200, prescriber: 200, medicationNote: 1000,
  payerName: 200, coverageNumber: 40, insuredName: 200, coverageNote: 1000,
} as const;

export class MedicalRecordError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

export const cleanText = (value: string | null | undefined, max: number) => {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) throw new MedicalRecordError("tooLong");
  return trimmed;
};

/**
 * Pack-years = packs of 20 cigarettes a day × years smoked. Shown with its formula on screen; null until both are known.
 */
export function packYears(cigarettesPerDay: number | null, years: number | null): number | null {
  if (cigarettesPerDay === null || years === null || cigarettesPerDay < 0 || years < 0) return null;
  // Multiply before dividing: (7 ÷ 20) × 3 in floating point is 1.0499…, which would round down.
  return Math.round((cigarettesPerDay * years * 10) / 20) / 10;
}

const count = (value: number | null) => value === null || (Number.isInteger(value) && value >= 0 && value <= 30);

/**
 * Checks one profile snapshot. `sex` is the patient's recorded sex: an obstetric summary is refused only for a patient
 * recorded as male. Returns the error code, or null when the values hold together.
 */
export function profileError(values: ProfileValues, sex: string | null, currentYear: number): string | null {
  if (values.bloodGroup !== null && !BLOOD_GROUPS.includes(values.bloodGroup)) return "bloodGroup";
  if (values.rhFactor !== null && !RH_FACTORS.includes(values.rhFactor)) return "bloodGroup";
  if (values.tobaccoPackYears !== null && (!Number.isFinite(values.tobaccoPackYears) || values.tobaccoPackYears < 0 || values.tobaccoPackYears > 200)) return "packYears";
  if (values.tobaccoPackYears !== null && values.tobaccoStatus === "never") return "packYears";
  if (values.tobaccoQuitYear !== null && (values.tobaccoStatus !== "former" || !Number.isInteger(values.tobaccoQuitYear) || values.tobaccoQuitYear < 1900 || values.tobaccoQuitYear > currentYear)) return "quitYear";
  const obstetric = [values.gravidity, values.parity, values.caesareans, values.pregnancyLosses, values.livingChildren];
  if (!obstetric.every(count)) return "obstetricCount";
  if (sex === "male" && (obstetric.some((v) => v !== null) || values.obstetricNote)) return "obstetricSex";
  const { gravidity: g, parity: p, caesareans: c, pregnancyLosses: l } = values;
  if (g !== null && ((p !== null && p > g) || (l !== null && l > g) || (p !== null && l !== null && p + l > g))) return "obstetricTotals";
  if (c !== null && p !== null && c > p) return "obstetricTotals";
  return null;
}

/** Severity of an allergy as shown next to the other safety alerts. */
export const allergyAlertLevel = (severity: AllergySeverity): "critical" | "warning" =>
  severity === "severe" || severity === "life_threatening" ? "critical" : "warning";
