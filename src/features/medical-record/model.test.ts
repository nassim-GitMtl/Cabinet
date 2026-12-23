import { describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import {
  ALCOHOL_STATUSES,
  ALLERGY_CATEGORIES,
  ALLERGY_CERTAINTIES,
  ALLERGY_SEVERITIES,
  ALLERGY_TYPES,
  allergyAlertLevel,
  BENEFICIARY_RELATIONS,
  cleanText,
  COVERAGE_HOLDERS,
  COVERAGE_PAYERS,
  EMPTY_PROFILE,
  FAMILY_RELATIVES,
  HISTORY_CATEGORIES,
  MEDICATION_ORIGINS,
  packYears,
  PROFILE_SECTIONS,
  profileError,
  RECORD_SOURCES,
  RH_FACTORS,
  SECTION_FIELDS,
  TOBACCO_STATUSES,
} from "./model";

describe("medical record rules", () => {
  it("computes pack-years from cigarettes a day and years smoked", () => {
    expect(packYears(20, 10)).toBe(10);
    expect(packYears(10, 15)).toBe(7.5);
    expect(packYears(7, 3)).toBe(1.1);
    expect(packYears(null, 10)).toBeNull();
    expect(packYears(-1, 10)).toBeNull();
  });

  it("checks lifestyle and obstetric values together", () => {
    const ok = { ...EMPTY_PROFILE, tobaccoStatus: "former" as const, tobaccoPackYears: 12, tobaccoQuitYear: 2020, gravidity: 3, parity: 2, caesareans: 1, pregnancyLosses: 1 };
    expect(profileError(ok, "female", 2026)).toBeNull();
    expect(profileError({ ...ok, tobaccoStatus: "never" }, "female", 2026)).toBe("packYears");
    expect(profileError({ ...ok, tobaccoPackYears: 250 }, "female", 2026)).toBe("packYears");
    expect(profileError({ ...ok, tobaccoStatus: "current" }, "female", 2026)).toBe("quitYear");
    expect(profileError({ ...ok, tobaccoQuitYear: 2030 }, "female", 2026)).toBe("quitYear");
    expect(profileError({ ...ok, parity: 4 }, "female", 2026)).toBe("obstetricTotals");
    expect(profileError({ ...ok, pregnancyLosses: 2 }, "female", 2026)).toBe("obstetricTotals");
    expect(profileError({ ...ok, caesareans: 3 }, "female", 2026)).toBe("obstetricTotals");
    expect(profileError({ ...ok, livingChildren: 1.5 }, "female", 2026)).toBe("obstetricCount");
    // An obstetric summary is refused only for a patient recorded as male; unknown sex is allowed.
    expect(profileError(ok, "male", 2026)).toBe("obstetricSex");
    expect(profileError(ok, null, 2026)).toBeNull();
    expect(profileError({ ...EMPTY_PROFILE, tobaccoStatus: "current" }, "male", 2026)).toBeNull();
  });

  it("puts every profile field in exactly one section", () => {
    const fields = PROFILE_SECTIONS.flatMap((section) => SECTION_FIELDS[section]);
    expect(new Set(fields).size).toBe(fields.length);
    expect(fields.sort()).toEqual(Object.keys(EMPTY_PROFILE).sort());
  });

  it("shows severe and life-threatening allergies as critical alerts", () => {
    expect(ALLERGY_SEVERITIES.map(allergyAlertLevel)).toEqual(["warning", "warning", "warning", "critical", "critical"]);
  });

  it("trims text, keeps empty as null and refuses text over its limit", () => {
    expect(cleanText("  Pénicilline  ", 200)).toBe("Pénicilline");
    expect(cleanText("   ", 200)).toBeNull();
    expect(() => cleanText("x".repeat(201), 200)).toThrow("tooLong");
  });

  it("has a label for every value in French, English and Arabic", () => {
    const lists: [string, readonly string[]][] = [
      ["sources", RECORD_SOURCES],
      ["allergies.types", ALLERGY_TYPES],
      ["allergies.categories", ALLERGY_CATEGORIES],
      ["allergies.severities", ALLERGY_SEVERITIES],
      ["allergies.certainties", ALLERGY_CERTAINTIES],
      ["history.categories", HISTORY_CATEGORIES],
      ["history.labelFor", HISTORY_CATEGORIES],
      ["history.detailsFor", HISTORY_CATEGORIES],
      ["history.relatives", FAMILY_RELATIVES],
      ["medications.origins", MEDICATION_ORIGINS],
      ["profile.sections", PROFILE_SECTIONS],
      ["profile.rh", RH_FACTORS],
      ["profile.tobacco", TOBACCO_STATUSES],
      ["profile.alcohol", ALCOHOL_STATUSES],
      ["coverage.payers", COVERAGE_PAYERS],
      ["coverage.holders", COVERAGE_HOLDERS],
      ["coverage.relations", BENEFICIARY_RELATIONS],
    ];
    for (const [name, messages] of [["fr", fr], ["en", en], ["ar", ar]] as const) {
      const root = (messages as unknown as { medicalRecord: Record<string, unknown> }).medicalRecord;
      for (const [path, values] of lists) {
        const group = path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], root) as Record<string, string>;
        for (const value of values) expect(group?.[value], `${name}: medicalRecord.${path}.${value}`).toBeTruthy();
      }
    }
  });

  it("has a message for every error code the services raise", async () => {
    const { readFileSync } = await import("node:fs");
    const sources = ["server.ts", "model.ts", "actions.ts"].map((file) => readFileSync(new URL(`./${file}`, import.meta.url), "utf8")).join("\n");
    const codes = new Set([
      ...[...sources.matchAll(/MedicalRecordError\("([a-zA-Z]+)"\)/g)].map((m) => m[1]!),
      ...[...sources.matchAll(/oneOf\([A-Z_]+, [^,]+, "([a-zA-Z]+)"\)/g)].map((m) => m[1]!),
      ...[...sources.matchAll(/return "([a-zA-Z]+)";/g)].map((m) => m[1]!),
      ...[...sources.matchAll(/medicalRecord\.errors\.([a-zA-Z]+)/g)].map((m) => m[1]!),
    ]);
    expect(codes.size).toBeGreaterThan(20);
    for (const messages of [fr, en, ar]) {
      const errors = (messages as unknown as { medicalRecord: { errors: Record<string, string> } }).medicalRecord.errors;
      for (const code of codes) expect(errors[code], code).toBeTruthy();
    }
  });
});
