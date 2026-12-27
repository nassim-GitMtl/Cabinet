/**
 * Periodontal chart rules, shared by the server, the chart and the printout. Figures only: the chart never names a
 * diagnosis or a stage, the practitioner does.
 */

/** Site index: 0 buccal distal, 1 buccal middle, 2 buccal mesial, 3 lingual distal, 4 lingual middle, 5 lingual mesial. */
export const SITE_COUNT = 6;
export const MAX_PROBING = 15;
export const MIN_RECESSION = -5;
export const MAX_RECESSION = 15;
export const MAX_GRADE = 3;
/** A pocket from 4 mm is counted, from 6 mm counted again as deep; a change of 2 mm or more between two charts counts. */
export const POCKET_MM = 4;
export const DEEP_POCKET_MM = 6;
export const CHANGE_MM = 2;

export const PERIO_UPPER = ["18", "17", "16", "15", "14", "13", "12", "11", "21", "22", "23", "24", "25", "26", "27", "28"] as const;
export const PERIO_LOWER = ["48", "47", "46", "45", "44", "43", "42", "41", "31", "32", "33", "34", "35", "36", "37", "38"] as const;
/** The usual probing round: upper right to upper left, then lower left to lower right. */
export const PERIO_ORDER: readonly string[] = [...PERIO_UPPER, ...[...PERIO_LOWER].reverse()];

export const isPerioTooth = (tooth: string) => /^[1-4][1-8]$/.test(tooth);
/** Molars have furcations; the chart offers the furcation grades only there. */
export const hasFurcation = (tooth: string) => Number(tooth[1]) >= 6;
export const isUpper = (tooth: string) => tooth[0] === "1" || tooth[0] === "2";

/**
 * Site indexes from the viewer's left to right. On the patient's right side (quadrants 1 and 4) distal is on the
 * viewer's left; on the left side (2 and 3) mesial is.
 */
export function sitesLeftToRight(tooth: string, face: "buccal" | "lingual"): number[] {
  const base = face === "buccal" ? 0 : 3;
  const rightSide = tooth[0] === "1" || tooth[0] === "4";
  return rightSide ? [base, base + 1, base + 2] : [base + 2, base + 1, base];
}

export type PerioTooth = {
  toothNumber: string;
  missing: boolean;
  implant: boolean;
  mobility: number | null;
  furcationBuccal: number | null;
  furcationLingual: number | null;
  probing: (number | null)[];
  recession: (number | null)[];
  bleeding: boolean[];
  plaque: boolean[];
  suppuration: boolean[];
};

export const emptyTooth = (toothNumber: string): PerioTooth => ({
  toothNumber, missing: false, implant: false, mobility: null, furcationBuccal: null, furcationLingual: null,
  probing: Array(SITE_COUNT).fill(null), recession: Array(SITE_COUNT).fill(null),
  bleeding: Array(SITE_COUNT).fill(false), plaque: Array(SITE_COUNT).fill(false), suppuration: Array(SITE_COUNT).fill(false),
});

/** Clinical attachment level: probing depth plus recession, when both were measured. */
export const attachment = (probing: number | null, recession: number | null) =>
  probing === null || recession === null ? null : probing + recession;

export type PerioSummary = {
  presentTeeth: number;
  missingTeeth: number;
  measuredSites: number;
  /** Percent of measured sites, one decimal; null when nothing was measured. */
  bleedingPercent: number | null;
  plaquePercent: number | null;
  meanProbing: number | null;
  meanAttachment: number | null;
  pocketSites: number;
  deepPocketSites: number;
  suppurationSites: number;
};

const round1 = (value: number) => Math.round(value * 10) / 10;
const percent = (part: number, whole: number) => (whole ? round1((part * 100) / whole) : null);
const mean = (values: number[]) => (values.length ? round1(values.reduce((sum, v) => sum + v, 0) / values.length) : null);

export function summarize(teeth: PerioTooth[]): PerioSummary {
  const present = teeth.filter((tooth) => !tooth.missing);
  const probings: number[] = [];
  const attachments: number[] = [];
  let bleeding = 0;
  let plaque = 0;
  let suppuration = 0;
  for (const tooth of present) {
    for (let site = 0; site < SITE_COUNT; site++) {
      const depth = tooth.probing[site] ?? null;
      if (depth === null) continue;
      probings.push(depth);
      const cal = attachment(depth, tooth.recession[site] ?? null);
      if (cal !== null) attachments.push(cal);
      if (tooth.bleeding[site]) bleeding++;
      if (tooth.plaque[site]) plaque++;
      if (tooth.suppuration[site]) suppuration++;
    }
  }
  return {
    presentTeeth: present.length,
    missingTeeth: teeth.length - present.length,
    measuredSites: probings.length,
    bleedingPercent: percent(bleeding, probings.length),
    plaquePercent: percent(plaque, probings.length),
    meanProbing: mean(probings),
    meanAttachment: mean(attachments),
    pocketSites: probings.filter((depth) => depth >= POCKET_MM).length,
    deepPocketSites: probings.filter((depth) => depth >= DEEP_POCKET_MM).length,
    suppurationSites: suppuration,
  };
}

export type PerioComparison = {
  sitesCompared: number;
  improvedSites: number;
  worsenedSites: number;
  /** Probing depth change per site (later minus earlier), null where a site was not measured on both charts. */
  changes: Map<string, (number | null)[]>;
};

/** Site-by-site change from an earlier chart to a later one; a change of 2 mm or more counts as improved or worsened. */
export function compareCharts(earlier: PerioTooth[], later: PerioTooth[]): PerioComparison {
  const before = new Map(earlier.map((tooth) => [tooth.toothNumber, tooth]));
  const changes = new Map<string, (number | null)[]>();
  let sitesCompared = 0;
  let improvedSites = 0;
  let worsenedSites = 0;
  for (const tooth of later) {
    const previous = before.get(tooth.toothNumber);
    if (!previous || previous.missing || tooth.missing) continue;
    const deltas = tooth.probing.map((depth, site) => {
      const old = previous.probing[site] ?? null;
      if (depth === null || old === null) return null;
      sitesCompared++;
      const delta = depth - old;
      if (delta <= -CHANGE_MM) improvedSites++;
      if (delta >= CHANGE_MM) worsenedSites++;
      return delta;
    });
    changes.set(tooth.toothNumber, deltas);
  }
  return { sitesCompared, improvedSites, worsenedSites, changes };
}

/** Teeth of a chart in the fixed chart order, missing rows filled with empty teeth. */
export function fullChart(teeth: PerioTooth[]): PerioTooth[] {
  const byTooth = new Map(teeth.map((tooth) => [tooth.toothNumber, tooth]));
  return [...PERIO_UPPER, ...PERIO_LOWER].map((tooth) => byTooth.get(tooth) ?? emptyTooth(tooth));
}
