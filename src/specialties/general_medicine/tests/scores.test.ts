import { describe, expect, it } from "vitest";
import { EXACERBATION_SEVERITIES, SORE_THROAT_AGE_BANDS } from "../codes";
import { recentExacerbations } from "../follow-up";
import ar from "../messages/ar.json";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { exacerbationSchema } from "../schemas/follow-up";
import { soreThroatScoreSchema } from "../schemas/scores";
import { AGE_BAND_POINTS, MCISAAC_MAX, MCISAAC_MIN, MCISAAC_SIGNS, MCISAAC_SOURCE, mcIsaacAgeBand, mcIsaacTotal } from "../scores";

const plan = "0190a4b2-6c1e-7d3a-9f00-4b5c6d7e8f90";
const provider = "0190a4b2-6c1e-7d3a-9f00-4b5c6d7e8f91";
const none = { fever: false, noCough: false, tenderNodes: false, tonsils: false };
const all = { fever: true, noCough: true, tenderNodes: true, tonsils: true };

describe("McIsaac score", () => {
  it("puts ages in the published bands and refuses children under 3", () => {
    expect([0, 2, 3, 14, 15, 44, 45, 90].map(mcIsaacAgeBand)).toEqual([null, null, "3_14", "3_14", "15_44", "15_44", "45_plus", "45_plus"]);
    expect(mcIsaacAgeBand(2.5)).toBeNull();
    expect(AGE_BAND_POINTS).toEqual({ "3_14": 1, "15_44": 0, "45_plus": -1 });
  });

  it("adds one point a sign and the age points, from −1 to 5", () => {
    expect(mcIsaacTotal(none, "45_plus")).toBe(MCISAAC_MIN);
    expect(mcIsaacTotal(all, "3_14")).toBe(MCISAAC_MAX);
    expect(mcIsaacTotal({ ...none, fever: true, tonsils: true }, "15_44")).toBe(2);
    expect(mcIsaacTotal({ ...all, noCough: false }, "45_plus")).toBe(2);
    expect(MCISAAC_SIGNS).toHaveLength(4);
    expect(MCISAAC_SOURCE).toMatch(/CMAJ 1998;158\(1\):75–83/);
  });

  it("reads ticked signs and an optional age band from the form", () => {
    expect(soreThroatScoreSchema.parse({ fever: "on", tonsils: "on", ageBand: "", appointmentId: "", providerId: provider })).toEqual({
      appointmentId: null, fever: true, noCough: false, tenderNodes: false, tonsils: true, ageBand: null, providerId: provider,
    });
    expect(soreThroatScoreSchema.parse({ ageBand: "3_14", appointmentId: plan, providerId: provider })).toMatchObject({ ageBand: "3_14", appointmentId: plan });
    expect(soreThroatScoreSchema.safeParse({ ageBand: "2_3", providerId: provider }).success).toBe(false);
  });

  it("has a label for every sign and age band in each language", () => {
    for (const messages of [fr, en, ar]) {
      const m = messages.scores.mcisaac;
      for (const sign of MCISAAC_SIGNS) expect(m.signs[sign]).toBeTruthy();
      for (const band of SORE_THROAT_AGE_BANDS) expect(m.ageBands[band]).toBeTruthy();
    }
  });
});

describe("exacerbation log", () => {
  const entry = (startedOn: string, over: Partial<Parameters<typeof recentExacerbations>[0][number]> = {}) => ({
    startedOn, enteredInError: false, oralCorticosteroids: false, emergencyVisit: false, hospitalised: false, ...over,
  });

  it("counts valid exacerbations of the last twelve months", () => {
    const today = "2026-12-29";
    expect(recentExacerbations([
      entry("2026-12-29", { oralCorticosteroids: true }),
      entry("2026-06-01", { hospitalised: true, oralCorticosteroids: true }),
      entry("2025-12-30", { emergencyVisit: true }),
      entry("2025-12-29"),
      entry("2026-10-01", { enteredInError: true, oralCorticosteroids: true }),
    ], today)).toEqual({ count: 3, oralCorticosteroids: 2, emergencyOrHospital: 2 });
  });

  it("reads the form and has a label for every severity", () => {
    expect(exacerbationSchema.parse({
      carePlanId: plan, startedOn: "2026-12-20", severity: "moderate", triggers: " ", treatment: "Prednisolone 5 jours",
      oralCorticosteroids: "on", providerId: provider,
    })).toEqual({
      carePlanId: plan, startedOn: "2026-12-20", severity: "moderate", triggers: null, treatment: "Prednisolone 5 jours",
      oralCorticosteroids: true, emergencyVisit: false, hospitalised: false, providerId: provider,
    });
    expect(exacerbationSchema.safeParse({ carePlanId: plan, startedOn: "2026-12-20", providerId: provider }).success).toBe(false);
    for (const messages of [fr, en, ar]) {
      for (const severity of EXACERBATION_SEVERITIES) expect(messages.followUp.exacerbations.severities[severity]).toBeTruthy();
    }
  });
});
