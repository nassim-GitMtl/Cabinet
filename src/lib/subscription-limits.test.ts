import { describe, expect, it } from "vitest";
import { normalizeSubscriptionLimits, parseSubscriptionLimits } from "./subscription-limits";

describe("subscription limits", () => {
  it("keeps supported positive integer limits and treats missing keys as unlimited", () => {
    expect(normalizeSubscriptionLimits({ patients: 500, staff: 8, unknown: 1, sites: 0 })).toEqual({ patients: 500, staff: 8 });
    expect(normalizeSubscriptionLimits(null)).toEqual({});
  });

  it("parses form values exactly and rejects fractions or zero", () => {
    expect(parseSubscriptionLimits({ limit_patients: "1000", limit_staff: "" })).toEqual({ patients: 1000 });
    expect(parseSubscriptionLimits({ limit_sites: "1.5" })).toBeNull();
    expect(parseSubscriptionLimits({ limit_bookingLinks: "0" })).toBeNull();
  });
});
