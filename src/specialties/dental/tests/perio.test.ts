import { describe, expect, it } from "vitest";
import { compareCharts, emptyTooth, fullChart, PERIO_ORDER, sitesLeftToRight, summarize, type PerioTooth } from "../perio";
import { perioToothSchema } from "../schemas/perio";

const tooth = (toothNumber: string, probing: (number | null)[], extra: Partial<PerioTooth> = {}): PerioTooth => ({
  ...emptyTooth(toothNumber), probing, recession: probing.map((p) => (p === null ? null : 1)), ...extra,
});

describe("periodontal chart rules", () => {
  it("orders sites as the practitioner sees them and probes in the usual round", () => {
    expect(sitesLeftToRight("16", "buccal")).toEqual([0, 1, 2]);
    expect(sitesLeftToRight("26", "buccal")).toEqual([2, 1, 0]);
    expect(sitesLeftToRight("36", "lingual")).toEqual([5, 4, 3]);
    expect(sitesLeftToRight("46", "lingual")).toEqual([3, 4, 5]);
    expect(PERIO_ORDER).toHaveLength(32);
    expect(PERIO_ORDER.slice(0, 2)).toEqual(["18", "17"]);
    expect(PERIO_ORDER.slice(15, 18)).toEqual(["28", "38", "37"]);
    expect(fullChart([]).map((t) => t.toothNumber)).toHaveLength(32);
  });

  it("counts bleeding, plaque, pockets and means on measured sites of present teeth only", () => {
    const summary = summarize([
      tooth("16", [3, 2, 5, 4, 2, 6], { bleeding: [true, false, true, false, false, true], plaque: [true, true, false, false, false, false] }),
      tooth("11", [2, 2, 2, null, null, null]),
      { ...emptyTooth("26"), missing: true },
    ]);
    expect(summary).toEqual({
      presentTeeth: 2, missingTeeth: 1, measuredSites: 9,
      bleedingPercent: 33.3, plaquePercent: 22.2, meanProbing: 3.1, meanAttachment: 4.1,
      pocketSites: 3, deepPocketSites: 1, suppurationSites: 0,
    });
    expect(summarize([]).bleedingPercent).toBeNull();
  });

  it("compares two charts site by site with a 2 mm threshold", () => {
    const earlier = [tooth("16", [5, 4, 6, 3, 3, 3]), tooth("11", [2, 2, 2, 2, 2, 2])];
    const later = [tooth("16", [3, 4, 7, 3, null, 5]), { ...emptyTooth("11"), missing: true }];
    const result = compareCharts(earlier, later);
    expect(result.sitesCompared).toBe(5);
    expect(result.improvedSites).toBe(1);
    expect(result.worsenedSites).toBe(1);
    expect(result.changes.get("16")).toEqual([-2, 0, 1, 0, null, 2]);
    expect(result.changes.has("11")).toBe(false);
  });

  it("validates a tooth: ranges, missing teeth cleared, furcations only on molars", () => {
    const base = {
      toothNumber: "14", missing: false, implant: false, mobility: "1", furcationBuccal: "2", furcationLingual: "",
      probing: ["3", "", "4", "2", "2", "3"], recession: ["1", "0", "-1", "", "", ""],
      bleeding: [true, false, false, false, false, false], plaque: Array(6).fill(false), suppuration: Array(6).fill(false),
    };
    const parsed = perioToothSchema.parse(base);
    expect(parsed).toMatchObject({ mobility: 1, furcationBuccal: null, probing: [3, null, 4, 2, 2, 3], recession: [1, 0, -1, null, null, null] });
    expect(perioToothSchema.parse({ ...base, toothNumber: "36" }).furcationBuccal).toBe(2);
    expect(perioToothSchema.parse({ ...base, missing: true })).toMatchObject({ mobility: null, probing: Array(6).fill(null), bleeding: Array(6).fill(false) });
    expect(perioToothSchema.safeParse({ ...base, probing: ["16", "", "", "", "", ""] }).success).toBe(false);
    expect(perioToothSchema.safeParse({ ...base, recession: ["-6", "", "", "", "", ""] }).success).toBe(false);
    expect(perioToothSchema.safeParse({ ...base, probing: ["2.5", "", "", "", "", ""] }).success).toBe(false);
    expect(perioToothSchema.safeParse({ ...base, toothNumber: "55" }).success).toBe(false);
    expect(perioToothSchema.safeParse({ ...base, probing: ["1", "2"] }).success).toBe(false);
  });
});
