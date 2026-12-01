import { describe, expect, it } from "vitest";
import { normalizePracticeSpecialties, parsePracticeSpecialties, practisesDentistry, practisesMedicine } from "./practice-specialties";

describe("practice specialties", () => {
  it("keeps known keys once, in the canonical order, and defaults to dentistry", () => {
    expect(normalizePracticeSpecialties(["pediatrics", "dentistry", "pediatrics", "astrology"])).toEqual(["dentistry", "pediatrics"]);
    expect(normalizePracticeSpecialties([])).toEqual(["dentistry"]);
    expect(normalizePracticeSpecialties(undefined)).toEqual(["dentistry"]);
    expect(normalizePracticeSpecialties(["astrology"])).toEqual(["dentistry"]);
    // Forms must ask instead of silently choosing dentistry.
    expect(parsePracticeSpecialties(["astrology"])).toEqual([]);
    expect(parsePracticeSpecialties(["other", "general_medicine"])).toEqual(["general_medicine", "other"]);
  });

  it("tells dental and medical practice apart, including clinics with both", () => {
    expect([practisesDentistry(["dentistry"]), practisesMedicine(["dentistry"])]).toEqual([true, false]);
    expect([practisesDentistry(["general_medicine"]), practisesMedicine(["general_medicine"])]).toEqual([false, true]);
    expect([practisesDentistry(["dentistry", "pediatrics"]), practisesMedicine(["dentistry", "pediatrics"])]).toEqual([true, true]);
  });
});
