/**
 * Endodontic record rules, shared by the database checks, the server and the screens. Lists are codes; their labels
 * live in the module messages. Nothing here is a diagnosis made by the software: the practitioner chooses every value.
 * No "@/" imports: the database schema reads these lists and drizzle-kit loads it without the alias.
 */

const isPrimaryTooth = (tooth: string) => /^[5-8][1-5]$/.test(tooth);

export const ENDO_KINDS = ["initial", "retreatment"] as const;
export type EndoKind = (typeof ENDO_KINDS)[number];

/** Pulpal and periapical diagnoses, in the terms of the AAE consensus (2009), chosen by the practitioner. */
export const PULP_DIAGNOSES = [
  "normal", "reversible_pulpitis", "symptomatic_irreversible_pulpitis", "asymptomatic_irreversible_pulpitis",
  "necrosis", "previously_treated", "previously_initiated",
] as const;
export const APICAL_DIAGNOSES = [
  "normal", "symptomatic_apical_periodontitis", "asymptomatic_apical_periodontitis",
  "acute_apical_abscess", "chronic_apical_abscess", "condensing_osteitis",
] as const;
export type PulpDiagnosis = (typeof PULP_DIAGNOSES)[number];
export type ApicalDiagnosis = (typeof APICAL_DIAGNOSES)[number];

/** Canal codes (English abbreviations: mesio-buccal, palatal…); each language labels them its own way. */
export const CANAL_NAMES = ["single", "B", "L", "P", "M", "D", "MB", "MB2", "DB", "ML", "MM", "DL", "C"] as const;
export type CanalName = (typeof CANAL_NAMES)[number];

export const LENGTH_METHODS = ["apex_locator", "radiograph", "both"] as const;
export type LengthMethod = (typeof LENGTH_METHODS)[number];

/** ISO file sizes (tip diameter in hundredths of a millimetre). */
export const ISO_SIZES = [6, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 110, 120, 130, 140] as const;
/** File taper in hundredths (.02 to .12). */
export const MIN_TAPER = 2;
export const MAX_TAPER = 12;

/** Working length, stored in tenths of a millimetre, entered in half millimetres. */
export const MIN_LENGTH_TENTHS = 30;
export const MAX_LENGTH_TENTHS = 400;
export const LENGTH_STEP_TENTHS = 5;

export const SESSION_STEPS = [
  "access", "removal", "working_length", "shaping", "irrigation", "medication", "obturation", "temporary_seal",
] as const;
export type SessionStep = (typeof SESSION_STEPS)[number];
export const IRRIGANTS = ["sodium_hypochlorite", "edta", "chlorhexidine", "citric_acid", "saline"] as const;
export type Irrigant = (typeof IRRIGANTS)[number];
export const MEDICATIONS = ["calcium_hydroxide", "other"] as const;
export const OBTURATION_TECHNIQUES = ["cold_lateral", "warm_vertical", "single_cone", "carrier_based", "paste", "other"] as const;
export const SEALERS = ["resin", "bioceramic", "zinc_oxide_eugenol", "calcium_hydroxide", "other"] as const;
export type Medication = (typeof MEDICATIONS)[number];
export type ObturationTechnique = (typeof OBTURATION_TECHNIQUES)[number];
export type Sealer = (typeof SEALERS)[number];

/** Every FDI tooth, permanent then primary. */
export const ENDO_TEETH = [
  ...[1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `${q}${n}`)),
  ...[5, 6, 7, 8].flatMap((q) => [1, 2, 3, 4, 5].map((n) => `${q}${n}`)),
];
export const isEndoTooth = (tooth: string) => ENDO_TEETH.includes(tooth);

/**
 * The canals usually found in a tooth, offered as shortcuts. Anatomy varies: the practitioner adds or leaves out any
 * canal, these only save typing.
 */
export function usualCanals(tooth: string): CanalName[] {
  if (!isEndoTooth(tooth)) return [];
  const upper = ["1", "2", "5", "6"].includes(tooth[0]!);
  const position = Number(tooth[1]);
  if (isPrimaryTooth(tooth)) {
    if (position <= 3) return ["single"];
    return upper ? ["MB", "DB", "P"] : ["MB", "ML", "D"];
  }
  if (position <= 3) return ["single"];
  if (position === 4) return upper ? ["B", "P"] : ["single"];
  if (position === 5) return ["single"];
  if (position === 8) return upper ? ["MB", "DB", "P"] : ["M", "D"];
  return upper ? ["MB", "MB2", "DB", "P"] : ["MB", "ML", "D"];
}

export type EndoCanal = {
  name: CanalName;
  referencePoint: string | null;
  workingLengthTenths: number | null;
  lengthMethod: LengthMethod | null;
  masterFileSize: number | null;
  masterTaper: number | null;
  removed: boolean;
};

export type EndoSessionFacts = { steps: SessionStep[]; enteredInError: boolean; performedOn: string };

/** "18.5" for 185 tenths, in the caller's number format. */
export const lengthMillimetres = (tenths: number) => tenths / 10;

/** Master apical file as written in a record: "#25/.06". */
export function masterFile(size: number | null, taper: number | null) {
  if (size === null) return null;
  return taper === null ? `#${size}` : `#${size}/.${String(taper).padStart(2, "0")}`;
}

/** What is still missing before the treatment can be completed (empty when it can be). */
export function completionGaps(canals: EndoCanal[], sessions: EndoSessionFacts[]) {
  const active = canals.filter((canal) => !canal.removed);
  const gaps: Array<"noCanal" | "noWorkingLength" | "noObturation"> = [];
  if (!active.length) gaps.push("noCanal");
  else if (active.some((canal) => canal.workingLengthTenths === null)) gaps.push("noWorkingLength");
  if (!sessions.some((session) => !session.enteredInError && session.steps.includes("obturation"))) gaps.push("noObturation");
  return gaps;
}

/** The completion date: the last obturation session. */
export function obturationDate(sessions: EndoSessionFacts[]) {
  return sessions
    .filter((session) => !session.enteredInError && session.steps.includes("obturation"))
    .map((session) => session.performedOn)
    .sort()
    .at(-1) ?? null;
}
