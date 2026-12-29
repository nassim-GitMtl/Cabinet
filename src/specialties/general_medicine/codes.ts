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

/**
 * Measures a clinician can set a target for on a follow-up plan. Blood pressures take upper limits (systolic and
 * diastolic, "below"); the others a range with a lower limit, an upper limit or both, in the unit of TARGET_UNITS.
 */
export const TARGET_MEASURES = ["office_bp", "home_bp", "hba1c", "fasting_glucose", "ldl", "tsh", "weight", "inr"] as const;
export type TargetMeasure = (typeof TARGET_MEASURES)[number];
export const BP_TARGET_MEASURES = ["office_bp", "home_bp"] as const satisfies readonly TargetMeasure[];

/** Moment of the day of a home blood-pressure reading. */
export const HOME_BP_PERIODS = ["morning", "evening", "other"] as const;
export type HomeBpPeriod = (typeof HOME_BP_PERIODS)[number];
/** Readings one home series can hold (a three-day protocol has 18). */
export const MAX_HOME_BP_READINGS = 60;

/**
 * Age bands of the McIsaac score (McIsaac et al., CMAJ 1998): 3 to 14 years add a point, 45 and over remove one. The
 * score does not apply before 3 years.
 */
export const SORE_THROAT_AGE_BANDS = ["3_14", "15_44", "45_plus"] as const;
export type SoreThroatAgeBand = (typeof SORE_THROAT_AGE_BANDS)[number];

/** Severity of an asthma or COPD exacerbation, as the clinician records it. */
export const EXACERBATION_SEVERITIES = ["mild", "moderate", "severe"] as const;
export type ExacerbationSeverity = (typeof EXACERBATION_SEVERITIES)[number];

/** Topics of a diabetes education session. "other" carries a topic typed by the educator. */
export const EDUCATION_TOPICS = [
  "disease", "nutrition", "physical_activity", "glucose_monitoring", "hypoglycaemia", "medication", "insulin", "foot_care",
  "sick_days", "ramadan", "other",
] as const;
export type EducationTopic = (typeof EDUCATION_TOPICS)[number];

/**
 * Fasting risk category of a Ramadan plan, chosen by the clinician from the reference they name on the plan. The
 * software computes no risk score.
 */
export const RAMADAN_RISK_CATEGORIES = ["low", "moderate", "high"] as const;
export type RamadanRiskCategory = (typeof RAMADAN_RISK_CATEGORIES)[number];
/** What the clinician advised about fasting. */
export const RAMADAN_DECISIONS = ["may_fast", "may_fast_with_changes", "advised_not_to_fast"] as const;
export type RamadanDecision = (typeof RAMADAN_DECISIONS)[number];

/** Screenings and preventive checks whose last date the file keeps. "other" carries a label typed by the clinician. */
export const SCREENING_CODES = [
  "mammography", "cervical_screening", "colorectal_fit", "colonoscopy", "lipid_panel", "fasting_glucose", "bone_density",
  "eye_exam", "psa", "hearing_test", "dental_check", "skin_exam", "other",
] as const;
export type ScreeningCode = (typeof SCREENING_CODES)[number];
