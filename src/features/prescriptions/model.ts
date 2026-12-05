/** Prescriptions: kinds, line fields, the printed wording and the safety notices. Client-safe. */
import type { PrescriptionTemplateItem, PrescriptionWarning } from "@/server/db/schema/prescriptions";

export const PRESCRIPTION_KINDS = [
  "medication",
  "laboratory",
  "imaging",
  "physiotherapy",
  "nursing",
  "speech_therapy",
  "glasses",
  "contact_lenses",
  "hearing_aid",
  "medical_device",
  "oxygen",
] as const;
export type PrescriptionKind = (typeof PRESCRIPTION_KINDS)[number];

export const PRESCRIPTION_LANGUAGES = ["fr", "ar", "en"] as const;
export type PrescriptionLanguage = (typeof PRESCRIPTION_LANGUAGES)[number];

export const FREQUENCY_UNITS = ["day", "week", "hours", "once"] as const;
export const TIMINGS = ["before_meal", "with_meal", "after_meal", "fasting", "bedtime"] as const;
export const ROUTES = [
  "oral", "sublingual", "topical", "inhaled", "ophthalmic", "otic", "nasal", "rectal", "vaginal", "intramuscular",
  "subcutaneous", "intravenous",
] as const;
export const DURATION_UNITS = ["days", "weeks", "months", "ongoing"] as const;

export type PrescriptionLine = PrescriptionTemplateItem;

/** Parts of a line a kind asks for. A test, an X-ray or glasses need a name and instructions, not a dosage. */
export type LineField =
  | "dose" | "frequency" | "asNeeded" | "timing" | "route" | "duration" | "quantity" | "nonSubstitutable" | "renewals"
  | "sessions" | "instructions";

export const KIND_LINE_FIELDS: Record<PrescriptionKind, readonly LineField[]> = {
  medication: ["dose", "frequency", "asNeeded", "timing", "route", "duration", "quantity", "nonSubstitutable", "renewals", "instructions"],
  laboratory: ["instructions"],
  imaging: ["instructions"],
  physiotherapy: ["sessions", "frequency", "instructions"],
  nursing: ["sessions", "frequency", "duration", "instructions"],
  speech_therapy: ["sessions", "frequency", "instructions"],
  glasses: ["instructions"],
  contact_lenses: ["quantity", "renewals", "instructions"],
  hearing_aid: ["instructions"],
  medical_device: ["quantity", "duration", "renewals", "instructions"],
  oxygen: ["dose", "frequency", "duration", "instructions"],
};

export const MAX_LINES = 30;

export class PrescriptionError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

export const emptyLine = (): PrescriptionLine => ({
  label: "", dose: null, frequencyCount: null, frequencyUnit: null, asNeeded: false, timing: null, route: null,
  durationValue: null, durationUnit: null, quantity: null, nonSubstitutable: false, renewals: 0, sessions: null,
  instructions: null,
});

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | null =>
  typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : null;

const whole = (value: unknown, min: number, max: number, code: string): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : /^\d{1,4}$/.test(String(value).trim()) ? Number(value) : Number.NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new PrescriptionError(code);
  return n;
};

const shortText = (value: unknown, max: number, code: string): string | null => {
  const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (text.length > max) throw new PrescriptionError(code);
  return text || null;
};

/** The parts of a line its kind shows, the others emptied (used when the type changes in the dialog). */
export function stripLine(kind: PrescriptionKind, line: PrescriptionLine): PrescriptionLine {
  const has = (field: LineField) => KIND_LINE_FIELDS[kind].includes(field);
  return {
    label: line.label,
    dose: has("dose") ? line.dose : null,
    frequencyCount: has("frequency") ? line.frequencyCount : null,
    frequencyUnit: has("frequency") ? line.frequencyUnit : null,
    asNeeded: has("asNeeded") ? line.asNeeded : false,
    timing: has("timing") ? line.timing : null,
    route: has("route") ? line.route : null,
    durationValue: has("duration") ? line.durationValue : null,
    durationUnit: has("duration") ? line.durationUnit : null,
    quantity: has("quantity") ? line.quantity : null,
    nonSubstitutable: has("nonSubstitutable") ? line.nonSubstitutable : false,
    renewals: has("renewals") ? line.renewals : 0,
    sessions: has("sessions") ? line.sessions : null,
    instructions: has("instructions") ? line.instructions : null,
  };
}

/** Checks one line and keeps only the parts its kind asks for. */
export function cleanLine(kind: PrescriptionKind, raw: Partial<Record<keyof PrescriptionLine, unknown>>): PrescriptionLine {
  const fields = KIND_LINE_FIELDS[kind];
  const has = (field: LineField) => fields.includes(field);
  const label = shortText(raw.label, 200, "labelLength");
  if (!label) throw new PrescriptionError("labelRequired");
  const line = emptyLine();
  line.label = label;
  if (has("dose")) line.dose = shortText(raw.dose, 80, "doseLength");
  if (has("frequency")) {
    line.frequencyUnit = oneOf(FREQUENCY_UNITS, raw.frequencyUnit);
    line.frequencyCount = line.frequencyUnit && line.frequencyUnit !== "once" ? whole(raw.frequencyCount, 1, 48, "invalidFrequency") : null;
    if (line.frequencyUnit && line.frequencyUnit !== "once" && line.frequencyCount === null) throw new PrescriptionError("invalidFrequency");
  }
  if (has("asNeeded")) line.asNeeded = raw.asNeeded === true || raw.asNeeded === "true" || raw.asNeeded === "on";
  if (has("timing")) line.timing = oneOf(TIMINGS, raw.timing);
  if (has("route")) line.route = oneOf(ROUTES, raw.route);
  if (has("duration")) {
    line.durationUnit = oneOf(DURATION_UNITS, raw.durationUnit);
    line.durationValue = line.durationUnit && line.durationUnit !== "ongoing" ? whole(raw.durationValue, 1, 365, "invalidDuration") : null;
    if (line.durationUnit && line.durationUnit !== "ongoing" && line.durationValue === null) throw new PrescriptionError("invalidDuration");
  }
  if (has("quantity")) line.quantity = shortText(raw.quantity, 80, "quantityLength");
  if (has("nonSubstitutable")) line.nonSubstitutable = raw.nonSubstitutable === true || raw.nonSubstitutable === "true" || raw.nonSubstitutable === "on";
  if (has("renewals")) line.renewals = whole(raw.renewals, 0, 12, "invalidRenewals") ?? 0;
  if (has("sessions")) line.sessions = whole(raw.sessions, 1, 200, "invalidSessions");
  if (has("instructions")) {
    const text = typeof raw.instructions === "string" ? raw.instructions.trim() : "";
    if (text.length > 500) throw new PrescriptionError("instructionsLength");
    line.instructions = text || null;
  }
  return line;
}

export function cleanLines(kind: PrescriptionKind, raw: unknown): PrescriptionLine[] {
  if (!Array.isArray(raw)) throw new PrescriptionError("linesRequired");
  const lines = raw.filter((line) => line && typeof line === "object" && String((line as { label?: unknown }).label ?? "").trim());
  if (!lines.length) throw new PrescriptionError("linesRequired");
  if (lines.length > MAX_LINES) throw new PrescriptionError("tooManyLines");
  return lines.map((line) => cleanLine(kind, line as Partial<Record<keyof PrescriptionLine, unknown>>));
}

/** Translator for the `prescriptions.line` messages, in the language the prescription is written in. */
export type LineTranslator = (key: string, values?: Record<string, string | number>) => string;

/**
 * The line as printed: the name on the first row, then the dosage sentence, then quantity, renewals and instructions.
 * Composed once, in the prescription's language, and frozen with it.
 */
export function composeLine(line: PrescriptionLine, t: LineTranslator): string {
  const separator = t("separator");
  const main: string[] = [];
  if (line.sessions) main.push(t("sessions", { count: line.sessions }));
  if (line.dose) main.push(line.dose);
  if (line.frequencyUnit === "once") main.push(t("frequency.once"));
  else if (line.frequencyUnit && line.frequencyCount) main.push(t(`frequency.${line.frequencyUnit}`, { count: line.frequencyCount }));
  if (line.asNeeded) main.push(t("asNeeded"));
  if (line.timing) main.push(t(`timing.${line.timing}`));
  if (line.route) main.push(t(`route.${line.route}`));
  if (line.durationUnit === "ongoing") main.push(t("duration.ongoing"));
  else if (line.durationUnit && line.durationValue) main.push(t(`duration.${line.durationUnit}`, { count: line.durationValue }));

  const extra: string[] = [];
  if (line.quantity) extra.push(t("quantity", { quantity: line.quantity }));
  if (line.renewals > 0) extra.push(t("renewals", { count: line.renewals }));
  if (line.nonSubstitutable) extra.push(t("nonSubstitutable"));

  return [line.label, main.join(separator), extra.join(" · "), line.instructions ?? ""].filter(Boolean).join("\n");
}

/** Register number, one sequence per clinic and calendar year: RX-2026-00012. */
export function prescriptionNumber(year: string, sequence: number): string {
  return `RX-${year}-${String(sequence).padStart(5, "0")}`;
}

/** What the clinic knows about the patient that matters when prescribing. */
export type WarningContext = {
  /** Active allergy alerts, label and details. */
  allergies: string[];
  pregnancy: boolean;
  age: number | null;
  weightKg: number | null;
};

const STOPWORDS = new Set([
  "allergie", "allergies", "allergique", "allergy", "allergic", "medicament", "medicaments", "medicine", "medicines", "drug",
  "comprime", "comprimes", "gelule", "gelules", "sirop", "sachet", "sachets", "injection", "injectable", "solution", "creme",
  "pommade", "collyre", "traitement", "tablet", "tablets", "capsule", "capsules", "cream", "avec", "pour", "dans", "sans",
  "contre", "from", "with", "connue", "known", "severe", "grave",
]);

/** Lower-case words of 4 letters or more without accents, so "Pénicilline" and "PENICILLINE 1MUI" meet. */
export function words(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length >= 4 && !STOPWORDS.has(word));
}

const sameWord = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a)));

/**
 * Notices shown to the prescriber and kept with the prescription. They never block: Cuspide matches names written in the
 * file, not drug classes or interactions, which need a licensed medicine database.
 */
export function prescriptionWarnings(kind: PrescriptionKind, lines: PrescriptionLine[], context: WarningContext): PrescriptionWarning[] {
  if (kind !== "medication") return [];
  const warnings: PrescriptionWarning[] = [];
  const allergyWords = context.allergies.flatMap(words);
  const seen = new Set<string>();
  for (const line of lines) {
    const lineWords = words(line.label);
    if (lineWords.some((word) => allergyWords.some((allergy) => sameWord(word, allergy)))) warnings.push({ code: "allergy", value: line.label });
    const key = lineWords[0] ?? line.label.toLowerCase();
    if (seen.has(key)) warnings.push({ code: "duplicate", value: line.label });
    seen.add(key);
  }
  if (context.pregnancy) warnings.push({ code: "pregnancy" });
  if (context.age !== null && context.age < 15) {
    warnings.push({ code: "child", value: String(context.age) });
    if (context.weightKg === null) warnings.push({ code: "noWeight" });
  }
  if (context.age !== null && context.age >= 75) warnings.push({ code: "elderly", value: String(context.age) });
  return warnings;
}

const PREGNANCY_WORDS = /grossesse|enceinte|allait|pregnan|breastfeed|حمل|حامل|رضاعة|مرضع/i;
export const mentionsPregnancy = (text: string) => PREGNANCY_WORDS.test(text);
