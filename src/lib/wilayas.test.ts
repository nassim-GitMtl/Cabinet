import { describe, expect, it } from "vitest";
import { MARKETPLACE_CATEGORIES } from "./marketplace";
import { isWilayaCode, WILAYA_CODE_PATTERN, WILAYAS, wilayaName, wilayaOptions } from "./wilayas";

describe("wilayas", () => {
  it("lists the 69 wilayas once each, numbered 01 to 69", () => {
    expect(WILAYAS).toHaveLength(69);
    expect(WILAYAS.map((w) => w.code)).toEqual(Array.from({ length: 69 }, (_, i) => String(i + 1).padStart(2, "0")));
    expect(new Set(WILAYAS.map((w) => w.fr)).size).toBe(69);
    expect(new Set(WILAYAS.map((w) => w.ar)).size).toBe(69);
  });

  it("accepts exactly the codes the database accepts", () => {
    for (const w of WILAYAS) expect(WILAYA_CODE_PATTERN.test(w.code) && isWilayaCode(w.code)).toBe(true);
    for (const bad of ["00", "70", "99", "1", "016", "", null, 16]) {
      expect(isWilayaCode(bad)).toBe(false);
      if (typeof bad === "string") expect(WILAYA_CODE_PATTERN.test(bad)).toBe(false);
    }
  });

  it("names a wilaya in the screen's language", () => {
    expect(wilayaName("16", "fr")).toBe("Alger");
    expect(wilayaName("16", "en")).toBe("Alger");
    expect(wilayaName("16", "ar")).toBe("الجزائر");
    expect(wilayaName("70", "fr")).toBe("70");
    expect(wilayaOptions("fr")[30]).toEqual({ value: "31", label: "31 · Oran" });
  });

  it("keeps directory categories in step with the database check", () => {
    expect(MARKETPLACE_CATEGORIES).toEqual(["nurse", "pharmacy", "resident_doctor", "care_assistant", "supplier", "laboratory", "ambulance", "equipment_technician", "other"]);
  });
});
