/** Certificates and letters a clinic issues. Client-safe: used by the dialog preview and by the services. */
export const MEDICAL_DOCUMENT_KINDS = [
  "sick_leave",
  "fitness",
  "sport",
  "school",
  "work_aptitude",
  "injury",
  "pregnancy",
  "attendance",
  "vaccination",
  "referral_letter",
  "report",
  "other",
] as const;
export type MedicalDocumentKind = (typeof MEDICAL_DOCUMENT_KINDS)[number];

export const MEDICAL_DOCUMENT_LANGUAGES = ["fr", "ar", "en"] as const;
export type MedicalDocumentLanguage = (typeof MEDICAL_DOCUMENT_LANGUAGES)[number];

/** Values typed in the dialog besides the text. Each kind asks only for the ones that make sense for it. */
export type DocumentFieldKey =
  | "startDate" | "days" | "extension" | "ittDays" | "factsDate" | "purpose" | "gestationWeeks" | "dueDate"
  | "time" | "recipient";

export const KIND_FIELDS: Record<MedicalDocumentKind, readonly DocumentFieldKey[]> = {
  sick_leave: ["startDate", "days", "extension"],
  fitness: ["purpose"],
  sport: ["purpose"],
  school: ["purpose"],
  work_aptitude: ["purpose"],
  injury: ["factsDate", "ittDays"],
  pregnancy: ["gestationWeeks", "dueDate"],
  attendance: ["time"],
  vaccination: ["purpose"],
  referral_letter: ["recipient", "purpose"],
  report: [],
  other: [],
};

/** Placeholders a template may contain, written `[name]`. Unknown brackets are left as typed. */
export const PLACEHOLDERS = [
  "patient", "birthDate", "age", "date", "doctor", "clinic", "startDate", "endDate", "days", "ittDays", "factsDate",
  "purpose", "gestationWeeks", "dueDate", "time", "recipient",
] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

/** A value the clinician still has to write by hand on the text. */
export const BLANK = "……";

export function renderTemplate(body: string, values: Partial<Record<Placeholder, string | null | undefined>>): string {
  return body.replace(/\[([a-zA-Z]+)\]/g, (whole, key: string) => {
    if (!(PLACEHOLDERS as readonly string[]).includes(key)) return whole;
    const value = values[key as Placeholder];
    return value === null || value === undefined || value === "" ? BLANK : value;
  });
}

/** Last day of a sick leave that starts on `start` and lasts `days` days (both included). Date-only arithmetic. */
export function leaveEndDate(start: string, days: number): string {
  const [y, m, d] = start.split("-").map(Number);
  const end = new Date(Date.UTC(y!, m! - 1, d! + days - 1));
  return end.toISOString().slice(0, 10);
}

/** Register number, one sequence per clinic and calendar year: 2026-00012. */
export function documentNumber(year: string, sequence: number): string {
  return `${year}-${String(sequence).padStart(5, "0")}`;
}

/** Built-in templates are referenced as `builtin:<kind>`; clinic copies by their id. */
export const builtinTemplateId = (kind: MedicalDocumentKind) => `builtin:${kind}`;

/**
 * A register number inside a sentence. After Arabic letters the bidi algorithm reads `2026-00012` as two Arabic-number
 * runs around a neutral hyphen and shows `00012-2026`; a left-to-right isolate keeps it whole in every language.
 */
export const isolatedNumber = (number: string) => `⁦${number}⁩`;
