import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { SPECIALTY_MESSAGES } from "@/specialties/messages";

const keys = (obj: object, prefix = ""): string[] =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );

describe("translations", () => {
  it("en and ar define exactly the same keys as fr", () => {
    const base = keys(fr).sort();
    expect(keys(en).sort()).toEqual(base);
    expect(keys(ar).sort()).toEqual(base);
  });

  it("gives every specialty module the same keys in fr, en and ar, apart from the core namespaces", () => {
    expect(Object.keys(fr)).not.toContain("specialtyModules");
    for (const [module, byLocale] of Object.entries(SPECIALTY_MESSAGES)) {
      const base = keys(byLocale.fr).sort();
      expect(base.length, module).toBeGreaterThan(0);
      expect(keys(byLocale.en).sort(), module).toEqual(base);
      expect(keys(byLocale.ar).sort(), module).toEqual(base);
    }
  });
});
