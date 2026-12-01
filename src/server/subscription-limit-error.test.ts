import { describe, expect, it } from "vitest";
import { subscriptionLimitErrorKey, subscriptionLimitKey } from "./subscription-limit-error";

describe("subscription limit errors", () => {
  it("recognizes a supported database capacity key through a wrapped error", () => {
    const error = new Error("query failed", { cause: new Error("subscription limit reached: bookingLinks") });
    expect(subscriptionLimitKey(error)).toBe("bookingLinks");
    expect(subscriptionLimitErrorKey(error)).toBe("subscriptionLimits.bookingLinks");
  });

  it("does not expose arbitrary database text as a translation key", () => {
    expect(subscriptionLimitErrorKey(new Error("subscription limit reached: secrets"))).toBeNull();
    expect(subscriptionLimitErrorKey(new Error("unrelated"))).toBeNull();
  });
});
