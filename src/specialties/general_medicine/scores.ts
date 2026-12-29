import type { SoreThroatAgeBand } from "./codes";

/**
 * The McIsaac score for a sore throat (the Centor criteria adjusted for age). The software adds the points the
 * clinician entered and shows the formula and its source; it gives no treatment advice.
 */
export const MCISAAC_SOURCE =
  "McIsaac WJ, White D, Tannenbaum D, Low DE. A clinical score to reduce unnecessary antibiotic use in patients with sore throat. CMAJ 1998;158(1):75–83.";

/** The four signs, one point each. */
export const MCISAAC_SIGNS = ["fever", "noCough", "tenderNodes", "tonsils"] as const;
export type McIsaacSign = (typeof MCISAAC_SIGNS)[number];
export type McIsaacSigns = Record<McIsaacSign, boolean>;

export const AGE_BAND_POINTS: Record<SoreThroatAgeBand, number> = { "3_14": 1, "15_44": 0, "45_plus": -1 };
export const MCISAAC_MIN = -1;
export const MCISAAC_MAX = 5;

/** The band of an age in whole years; null under 3 years, where the score does not apply. */
export function mcIsaacAgeBand(age: number): SoreThroatAgeBand | null {
  if (!Number.isInteger(age) || age < 3) return null;
  if (age <= 14) return "3_14";
  if (age <= 44) return "15_44";
  return "45_plus";
}

/** Total from −1 to 5: one point a sign, plus the age band's points. */
export function mcIsaacTotal(signs: McIsaacSigns, band: SoreThroatAgeBand): number {
  return MCISAAC_SIGNS.reduce((sum, sign) => sum + (signs[sign] ? 1 : 0), 0) + AGE_BAND_POINTS[band];
}
