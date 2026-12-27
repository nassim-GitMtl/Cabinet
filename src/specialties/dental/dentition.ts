import { ageOn } from "@/lib/dates";

/** Which teeth the chart shows. Pure rules, shared by the server and the chart. */
export const DENTITIONS = ["permanent", "mixed", "primary"] as const;
export type Dentition = (typeof DENTITIONS)[number];

/** Rows of the chart as the practitioner faces the patient: patient's right on the viewer's left. */
export const PERMANENT_QUADRANTS = {
  upperRight: ["18", "17", "16", "15", "14", "13", "12", "11"],
  upperLeft: ["21", "22", "23", "24", "25", "26", "27", "28"],
  lowerRight: ["48", "47", "46", "45", "44", "43", "42", "41"],
  lowerLeft: ["31", "32", "33", "34", "35", "36", "37", "38"],
} as const;

export const PRIMARY_QUADRANTS = {
  upperRight: ["55", "54", "53", "52", "51"],
  upperLeft: ["61", "62", "63", "64", "65"],
  lowerRight: ["85", "84", "83", "82", "81"],
  lowerLeft: ["71", "72", "73", "74", "75"],
} as const;

/** Ages (completed years) at which the default chart changes: primary teeth only before the first permanent molars,
 * mixed until the last primary molars are usually shed. A default only: the practitioner chooses for each patient. */
export const MIXED_FROM_AGE = 6;
export const PERMANENT_FROM_AGE = 13;

export const isPrimaryTooth = (tooth: string) => /^[5-8][1-5]$/.test(tooth);
export const isDentition = (value: string): value is Dentition => (DENTITIONS as readonly string[]).includes(value);

export type DentitionChoice = { value: Dentition; source: "practitioner" | "age" | "unknownAge"; age: number | null };

/** The chart to show: the practitioner's choice when there is one, otherwise from the age, otherwise permanent. */
export function dentitionFor(chosen: Dentition | null, birthDate: string | null, today: string): DentitionChoice {
  const age = birthDate ? ageOn(birthDate, today) : null;
  if (chosen) return { value: chosen, source: "practitioner", age };
  if (age === null) return { value: "permanent", source: "unknownAge", age };
  return { value: age < MIXED_FROM_AGE ? "primary" : age < PERMANENT_FROM_AGE ? "mixed" : "permanent", source: "age", age };
}

/** Every tooth shown by a chart, in reading order. */
export function teethOf(dentition: Dentition): string[] {
  const permanent = Object.values(PERMANENT_QUADRANTS).flat();
  const primary = Object.values(PRIMARY_QUADRANTS).flat();
  return dentition === "permanent" ? permanent : dentition === "primary" ? primary : [...permanent, ...primary];
}
