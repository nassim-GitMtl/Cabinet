import { describe, expect, it } from "vitest";
import { renewalNoticeLevel, subscriptionState } from "./subscription";

describe("subscription state", () => {
  const now = new Date("2026-11-30T13:00:00Z");

  it("keeps the inclusive paid-through day writable and expires the next clinic day", () => {
    const lastDay = subscriptionState({ paidUntil: "2026-11-30", timeZone: "Africa/Algiers", now });
    expect(lastDay).toMatchObject({ paid: true, expired: false, daysLeft: 0, readOnly: false });
    expect(renewalNoticeLevel(lastDay)).toBe("urgent");

    const expired = subscriptionState({ paidUntil: "2026-11-29", timeZone: "Africa/Algiers", now });
    expect(expired).toMatchObject({ expired: true, daysLeft: -1, readOnly: true });
    expect(renewalNoticeLevel(expired)).toBe("expired");
  });

  it("shows reminders at 15 and 3 days and keeps legacy paid clinics active", () => {
    expect(renewalNoticeLevel(subscriptionState({ paidUntil: "2026-12-15", now }))).toBe("upcoming");
    expect(renewalNoticeLevel(subscriptionState({ paidUntil: "2026-12-03", now }))).toBe("urgent");
    expect(subscriptionState({ now })).toMatchObject({ paid: true, paidUntil: null, readOnly: false });
  });

  it("makes suspension read-only and revocation unavailable independently of dates", () => {
    expect(subscriptionState({ access: "suspended", paidUntil: "2027-12-31", now }).readOnly).toBe(true);
    expect(subscriptionState({ access: "revoked", paidUntil: "2027-12-31", now }).revoked).toBe(true);
  });
});
