import { describe, expect, it } from "vitest";
import { dentitionFor, isPrimaryTooth, teethOf } from "../dentition";
import { odontogramFindingSchema } from "../schemas/odontogram";

describe("dentition chart", () => {
  it("follows the age until a practitioner chooses", () => {
    expect(dentitionFor(null, "2023-03-10", "2026-12-27")).toEqual({ value: "primary", source: "age", age: 3 });
    expect(dentitionFor(null, "2020-12-27", "2026-12-27")).toEqual({ value: "mixed", source: "age", age: 6 });
    expect(dentitionFor(null, "2014-01-01", "2026-12-27")).toEqual({ value: "mixed", source: "age", age: 12 });
    expect(dentitionFor(null, "2013-12-27", "2026-12-27")).toEqual({ value: "permanent", source: "age", age: 13 });
    expect(dentitionFor(null, null, "2026-12-27")).toEqual({ value: "permanent", source: "unknownAge", age: null });
    expect(dentitionFor("mixed", "1990-05-01", "2026-12-27")).toEqual({ value: "mixed", source: "practitioner", age: 36 });
  });

  it("shows 32, 20 or 52 teeth and recognises primary teeth", () => {
    expect(teethOf("permanent")).toHaveLength(32);
    expect(teethOf("primary")).toHaveLength(20);
    expect(teethOf("mixed")).toHaveLength(52);
    expect(teethOf("primary")).toEqual(expect.arrayContaining(["55", "61", "75", "81"]));
    expect(["51", "65", "85", "71"].every(isPrimaryTooth)).toBe(true);
    expect(["11", "56", "48", "90"].some(isPrimaryTooth)).toBe(false);
  });

  it("records a shed tooth only on a primary tooth", () => {
    const base = { kind: "exfoliated", surfaces: "", observedOn: "2026-12-20", providerId: "019acccc-1111-7111-8111-111111111111" };
    expect(odontogramFindingSchema.safeParse({ ...base, toothNumber: "74" }).success).toBe(true);
    const refused = odontogramFindingSchema.safeParse({ ...base, toothNumber: "36" });
    expect(refused.success).toBe(false);
    if (!refused.success) expect(refused.error.issues).toEqual([expect.objectContaining({ path: ["kind"], message: "primaryToothOnly" })]);
    expect(odontogramFindingSchema.safeParse({ ...base, kind: "erupting", toothNumber: "36" }).success).toBe(true);
  });
});
