import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pickerCategories } from "@/features/catalog/picker";
import { allowsDentalAnatomy, PRACTICE_SPECIALTIES } from "@/lib/practice-specialties";
import { ALL_STARTER_CATEGORIES, MEDICAL_STARTER_CATALOG, STARTER_CATALOG, starterCatalogFor } from "./starter-catalog";

const DENTAL_UNITS = ["tooth", "surface", "arch", "quadrant"];

describe("starter price lists", () => {
  it("gives every specialty its own list, with codes used once across all lists", () => {
    for (const specialty of PRACTICE_SPECIALTIES) {
      expect(ALL_STARTER_CATEGORIES.some((category) => category.specialty === specialty), specialty).toBe(true);
    }
    const categoryCodes = ALL_STARTER_CATEGORIES.map((category) => category.code);
    expect(new Set(categoryCodes).size).toBe(categoryCodes.length);
    const serviceCodes = ALL_STARTER_CATEGORIES.flatMap((category) => category.services.map((service) => service.code));
    expect(new Set(serviceCodes).size).toBe(serviceCodes.length);
    for (const category of ALL_STARTER_CATEGORIES) {
      for (const service of category.services) expect(service.code.startsWith(`${category.code}-`), service.code).toBe(true);
    }
  });

  it("names every category and service in French, English and Arabic, with whole demonstration prices", () => {
    for (const category of ALL_STARTER_CATEGORIES) {
      for (const item of [category, ...category.services]) {
        expect(item.name.fr?.trim(), JSON.stringify(item.name)).toBeTruthy();
        expect(item.name.en?.trim(), JSON.stringify(item.name)).toBeTruthy();
        expect(item.name.ar, JSON.stringify(item.name)).toMatch(/[؀-ۿ]/);
      }
      for (const service of category.services) {
        expect(Number.isInteger(service.demoPrice) && service.demoPrice > 0, service.code).toBe(true);
        expect(service.durationMin, service.code).toBeGreaterThan(0);
      }
    }
  });

  it("keeps per-tooth, surface, arch and quadrant pricing to dental lists", () => {
    for (const category of MEDICAL_STARTER_CATALOG) {
      for (const service of category.services) {
        expect(service.anatomy, service.code).toBe("none");
        expect(DENTAL_UNITS, service.code).not.toContain(service.unit);
      }
    }
    expect(STARTER_CATALOG.every((category) => category.specialty === "dentistry")).toBe(true);
  });

  it("starts each clinic with the lists of its specialties, plus shared medical documents for doctors", () => {
    const codes = (specialties: string[]) => starterCatalogFor(specialties).map((category) => category.code);
    expect(codes(["dentistry"])).toEqual(STARTER_CATALOG.map((category) => category.code));
    expect(codes(["general_medicine"])).toEqual(["MED-CONS", "MED-CARE", "MED-DOC"]);
    expect(codes(["cardiology"])).toEqual(["MED-CONS", "MED-CARE", "CARD", "MED-DOC"]);
    expect(codes(["pediatrics", "dentistry"])).toEqual([...STARTER_CATALOG.map((category) => category.code), "MED-CONS", "MED-CARE", "PED", "MED-DOC"]);
    expect(codes(["laboratory", "radiology"])).toEqual(["IMG", "LAB", "MED-DOC"]);
  });

  it("backfills existing clinics with the same dental category codes as the starter list", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../../drizzle/0081_service_specialties.sql"), "utf8");
    const listed = /WHERE "code" IN \(([^)]*)\)/.exec(sql)?.[1]?.split(",").map((code) => code.trim().replace(/'/g, ""));
    expect(listed?.sort()).toEqual(STARTER_CATALOG.map((category) => category.code).sort());
  });
});

describe("dental anatomy on services", () => {
  it("is allowed in dental categories, and in shared ones only where the clinic practises dentistry", () => {
    expect(allowsDentalAnatomy("dentistry", ["general_medicine"])).toBe(true);
    expect(allowsDentalAnatomy(null, ["dentistry", "cardiology"])).toBe(true);
    expect(allowsDentalAnatomy(null, ["cardiology"])).toBe(false);
    expect(allowsDentalAnatomy("cardiology", ["dentistry", "cardiology"])).toBe(false);
  });
});

describe("service picker", () => {
  const category = (code: string, specialty: string | null, services = 1) => ({ code, specialty, services: Array.from({ length: services }) });
  const catalogue = [
    category("DENT", "dentistry"),
    category("CONS", "general_medicine"),
    category("CARD", "cardiology"),
    category("LAB", "laboratory"),
    category("MED-DOC", null),
    category("EMPTY", "cardiology", 0),
  ];
  const codes = (result: { categories: Array<{ code: string }> }) => result.categories.map((item) => item.code);

  it("lists only compatible services and lets medical doctors use general medicine", () => {
    expect(codes(pickerCategories(catalogue, ["cardiology"]))).toEqual(["CONS", "CARD", "MED-DOC"]);
    expect(pickerCategories(catalogue, ["cardiology"]).hidden).toBe(2);
    expect(codes(pickerCategories(catalogue, ["dentistry"]))).toEqual(["DENT", "MED-DOC"]);
    expect(codes(pickerCategories(catalogue, ["laboratory"]))).toEqual(["LAB", "MED-DOC"]);
    expect(codes(pickerCategories(catalogue, ["physiotherapy"]))).toEqual(["MED-DOC"]);
  });

  it("shows everything only when no specialty scope is supplied", () => {
    expect(codes(pickerCategories(catalogue, undefined))).toEqual(["DENT", "CONS", "CARD", "LAB", "MED-DOC"]);
    expect(codes(pickerCategories(catalogue, ["dentistry", "cardiology"]))).toEqual(["DENT", "CONS", "CARD", "MED-DOC"]);
    expect(codes(pickerCategories([category("DENT", "dentistry")], ["dermatology"]))).toEqual([]);
  });
});
