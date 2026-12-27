import { describe, expect, it } from "vitest";
import { completionGaps, ENDO_TEETH, masterFile, obturationDate, usualCanals, type EndoCanal } from "../endo";
import { endoCanalSchema, endoSessionSchema, endoTreatmentSchema } from "../schemas/endo";

const canal = (over: Partial<EndoCanal> = {}): EndoCanal => ({
  name: "MB", referencePoint: null, workingLengthTenths: 205, lengthMethod: null, masterFileSize: null, masterTaper: null, removed: false, ...over,
});
const PROVIDER = "01a1ea72-dd51-72fe-a4bc-b9b2e00e9aa0";

describe("endodontic rules", () => {
  it("offers the usual canals of each tooth type, permanent and primary", () => {
    expect(ENDO_TEETH).toHaveLength(52);
    expect(usualCanals("11")).toEqual(["single"]);
    expect(usualCanals("14")).toEqual(["B", "P"]);
    expect(usualCanals("44")).toEqual(["single"]);
    expect(usualCanals("16")).toEqual(["MB", "MB2", "DB", "P"]);
    expect(usualCanals("26")).toEqual(["MB", "MB2", "DB", "P"]);
    expect(usualCanals("36")).toEqual(["MB", "ML", "D"]);
    expect(usualCanals("48")).toEqual(["M", "D"]);
    expect(usualCanals("55")).toEqual(["MB", "DB", "P"]);
    expect(usualCanals("84")).toEqual(["MB", "ML", "D"]);
    expect(usualCanals("71")).toEqual(["single"]);
    expect(usualCanals("19")).toEqual([]);
  });

  it("writes the master file as in a record", () => {
    expect(masterFile(25, 6)).toBe("#25/.06");
    expect(masterFile(40, 12)).toBe("#40/.12");
    expect(masterFile(30, null)).toBe("#30");
    expect(masterFile(null, null)).toBeNull();
  });

  it("lists what is missing before completion, ignoring removed canals and sessions in error", () => {
    const obturation = { steps: ["obturation" as const], enteredInError: false, performedOn: "2026-12-20" };
    expect(completionGaps([], [])).toEqual(["noCanal", "noObturation"]);
    expect(completionGaps([canal({ workingLengthTenths: null })], [obturation])).toEqual(["noWorkingLength"]);
    expect(completionGaps([canal(), canal({ name: "DB", workingLengthTenths: null, removed: true })], [obturation])).toEqual([]);
    expect(completionGaps([canal()], [{ ...obturation, enteredInError: true }])).toEqual(["noObturation"]);
    expect(completionGaps([canal({ removed: true })], [obturation])).toEqual(["noCanal"]);
  });

  it("dates the completion on the last valid obturation", () => {
    expect(obturationDate([
      { steps: ["obturation"], enteredInError: false, performedOn: "2026-12-10" },
      { steps: ["obturation"], enteredInError: true, performedOn: "2026-12-22" },
      { steps: ["shaping", "obturation"], enteredInError: false, performedOn: "2026-12-18" },
      { steps: ["shaping"], enteredInError: false, performedOn: "2026-12-24" },
    ])).toBe("2026-12-18");
    expect(obturationDate([{ steps: ["access"], enteredInError: false, performedOn: "2026-12-10" }])).toBeNull();
  });
});

describe("endodontic inputs", () => {
  it("accepts a permanent or primary tooth and an optional diagnosis", () => {
    const base = { kind: "initial", startedOn: "2026-12-20", providerId: PROVIDER };
    expect(endoTreatmentSchema.parse({ ...base, toothNumber: "36", pulpDiagnosis: "", apicalDiagnosis: "chronic_apical_abscess", note: "" }))
      .toMatchObject({ toothNumber: "36", pulpDiagnosis: null, apicalDiagnosis: "chronic_apical_abscess", note: null });
    expect(endoTreatmentSchema.safeParse({ ...base, toothNumber: "75" }).success).toBe(true);
    expect(endoTreatmentSchema.safeParse({ ...base, toothNumber: "19" }).success).toBe(false);
    expect(endoTreatmentSchema.safeParse({ ...base, toothNumber: "36", pulpDiagnosis: "made_up" }).success).toBe(false);
  });

  it("reads working lengths in half millimetres, with either decimal mark", () => {
    expect(endoCanalSchema.parse({ name: "MB", workingLength: "20,5" }).workingLengthTenths).toBe(205);
    expect(endoCanalSchema.parse({ name: "MB", workingLength: "21" }).workingLengthTenths).toBe(210);
    expect(endoCanalSchema.parse({ name: "MB", workingLength: "" }).workingLengthTenths).toBeNull();
    for (const bad of ["20.3", "2", "41", "abc"]) expect(endoCanalSchema.safeParse({ name: "MB", workingLength: bad }).success).toBe(false);
  });

  it("checks file size and taper", () => {
    expect(endoCanalSchema.parse({ name: "P", masterFileSize: "25", masterTaper: "6" })).toMatchObject({ masterFileSize: 25, masterTaper: 6 });
    expect(endoCanalSchema.safeParse({ name: "P", masterFileSize: "27" }).success).toBe(false);
    expect(endoCanalSchema.safeParse({ name: "P", masterTaper: "6" }).success).toBe(false);
    expect(endoCanalSchema.safeParse({ name: "P", masterFileSize: "25", masterTaper: "14" }).success).toBe(false);
    expect(endoCanalSchema.safeParse({ name: "X" }).success).toBe(false);
  });

  it("keeps materials with their step", () => {
    const base = { performedOn: "2026-12-20", providerId: PROVIDER, irrigants: ["edta", "sodium_hypochlorite"] };
    const shaping = endoSessionSchema.parse({ ...base, steps: ["shaping", "irrigation"], sealer: "resin" });
    expect(shaping).toMatchObject({ obturationTechnique: null, sealer: null, irrigants: ["sodium_hypochlorite", "edta"] });
    expect(endoSessionSchema.safeParse({ ...base, steps: ["obturation"] }).success).toBe(false);
    expect(endoSessionSchema.parse({ ...base, steps: ["obturation"], obturationTechnique: "warm_vertical", sealer: "bioceramic" }))
      .toMatchObject({ obturationTechnique: "warm_vertical", sealer: "bioceramic" });
    expect(endoSessionSchema.safeParse({ ...base, steps: ["shaping"], medication: "calcium_hydroxide" }).success).toBe(false);
    expect(endoSessionSchema.safeParse({ ...base, steps: [] }).success).toBe(false);
    expect(endoSessionSchema.safeParse({ ...base, steps: ["drilling"] }).success).toBe(false);
  });
});
