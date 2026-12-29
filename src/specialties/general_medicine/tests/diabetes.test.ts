import { describe, expect, it } from "vitest";
import { EDUCATION_TOPICS, RAMADAN_DECISIONS, RAMADAN_RISK_CATEGORIES } from "../codes";
import {
  coveredTopics, currentOrNextRamadan, hijriDate, plannableRamadanYears, plansInForce, ramadanPlanDue,
} from "../diabetes";
import ar from "../messages/ar.json";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { educationSessionSchema, ramadanPlanSchema } from "../schemas/follow-up";

const plan = "0190a4b2-6c1e-7d3a-9f00-4b5c6d7e8f90";
const provider = "0190a4b2-6c1e-7d3a-9f00-4b5c6d7e8f91";

describe("Ramadan dates (Umm al-Qura calendar)", () => {
  it("reads Hijri dates", () => {
    expect(hijriDate("2027-02-08")).toEqual({ year: 1448, month: 9, day: 1 });
    expect(hijriDate("2026-12-29")).toEqual({ year: 1448, month: 7, day: 20 });
  });

  it("finds the next Ramadan, or the one under way, with its first and last days", () => {
    expect(currentOrNextRamadan("2026-12-29")).toEqual({ year: 1448, startsOn: "2027-02-08", endsOn: "2027-03-08", ongoing: false });
    expect(currentOrNextRamadan("2027-02-20")).toEqual({ year: 1448, startsOn: "2027-02-08", endsOn: "2027-03-08", ongoing: true });
    expect(currentOrNextRamadan("2027-03-08").ongoing).toBe(true);
    expect(currentOrNextRamadan("2027-03-09")).toMatchObject({ year: 1449, ongoing: false });
    expect(currentOrNextRamadan("2026-02-18")).toMatchObject({ year: 1447, startsOn: "2026-02-18", ongoing: true });
    expect(plannableRamadanYears("2026-12-29")).toEqual([1448, 1449]);
  });

  it("flags a missing plan from two months before Ramadan and while it lasts", () => {
    const next = currentOrNextRamadan("2026-12-29");
    expect(ramadanPlanDue(next, "2026-12-29", false)).toBe(true);
    expect(ramadanPlanDue(next, "2026-12-29", true)).toBe(false);
    expect(ramadanPlanDue(currentOrNextRamadan("2026-11-01"), "2026-11-01", false)).toBe(false);
    expect(ramadanPlanDue(currentOrNextRamadan("2027-02-20"), "2027-02-20", false)).toBe(true);
  });
});

describe("education and fasting plans", () => {
  it("lists the topics covered by valid sessions, without free topics", () => {
    expect(coveredTopics([
      { topics: ["nutrition", "other"], enteredInError: false },
      { topics: ["insulin"], enteredInError: true },
      { topics: ["disease", "nutrition"], enteredInError: false },
    ], EDUCATION_TOPICS)).toEqual(["disease", "nutrition"]);
  });

  it("keeps the latest valid plan of each Ramadan in force", () => {
    const inForce = plansInForce([
      { id: "c", hijriYear: 1448, enteredInError: true },
      { id: "b", hijriYear: 1448, enteredInError: false },
      { id: "a", hijriYear: 1448, enteredInError: false },
      { id: "z", hijriYear: 1447, enteredInError: false },
    ]);
    expect(Object.fromEntries(inForce)).toEqual({ 1448: "b", 1447: "z" });
  });

  it("reads one checkbox per topic and asks for the free topic", () => {
    const base = { carePlanId: plan, givenOn: "2026-12-20", providerId: provider };
    expect(educationSessionSchema.parse({ ...base, topic_nutrition: "on", topic_disease: "on", otherTopic: "ignored" })).toMatchObject({
      topics: ["disease", "nutrition"], otherTopic: null, note: null,
    });
    const missing = educationSessionSchema.safeParse(base);
    expect(missing.success).toBe(false);
    expect(missing.error!.issues[0]).toMatchObject({ path: ["topics"], message: "specialtyModules.general_medicine.followUp.errors.noTopic" });
    const other = educationSessionSchema.safeParse({ ...base, topic_other: "on" });
    expect(other.error!.issues[0]).toMatchObject({ path: ["otherTopic"], message: "required" });
    expect(educationSessionSchema.parse({ ...base, topic_other: "on", otherTopic: "Voyage" })).toMatchObject({ topics: ["other"], otherTopic: "Voyage" });
  });

  it("needs the risk category, its reference and the advice on a fasting plan", () => {
    const base = { carePlanId: plan, hijriYear: "1448", discussedOn: "2026-12-29", providerId: provider };
    expect(ramadanPlanSchema.safeParse(base).error!.issues.map((issue) => issue.path[0]).sort()).toEqual(["decision", "riskCategory", "riskSource"]);
    expect(ramadanPlanSchema.parse({ ...base, riskCategory: "moderate", riskSource: " IDF-DAR 2021 ", decision: "may_fast_with_changes" }))
      .toMatchObject({ hijriYear: 1448, riskSource: "IDF-DAR 2021", treatmentChanges: null, monitoring: null, breakFast: null });
  });

  it("has every label in each language", () => {
    for (const messages of [fr, en, ar]) {
      for (const topic of EDUCATION_TOPICS) expect(messages.followUp.education.topics[topic]).toBeTruthy();
      for (const risk of RAMADAN_RISK_CATEGORIES) expect(messages.followUp.ramadan.risks[risk]).toBeTruthy();
      for (const decision of RAMADAN_DECISIONS) expect(messages.followUp.ramadan.decisions[decision]).toBeTruthy();
    }
  });
});
