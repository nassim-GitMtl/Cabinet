import { describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import {
  dueState,
  ELSEWHERE_SOURCES,
  pendingDoses,
  VACCINATION_ORIGINS,
  VACCINATION_ROUTES,
  VACCINATION_SITES,
  vaccineKey,
  VACCINES,
} from "./model";

describe("vaccineKey", () => {
  it("groups doses by vaccine, and typed names without case or accents", () => {
    expect(vaccineKey("hepatitis_b", null)).toBe("hepatitis_b");
    expect(vaccineKey("hepatitis_b", "ignored")).toBe("hepatitis_b");
    expect(vaccineKey("other", "Fièvre  Q")).toBe(vaccineKey("other", "fievre q"));
  });
});

describe("dueState", () => {
  it("is late before today, due soon within 30 days, planned after", () => {
    expect(dueState("2026-12-22", "2026-12-23")).toBe("late");
    expect(dueState("2026-12-23", "2026-12-23")).toBe("due_soon");
    expect(dueState("2027-01-22", "2026-12-23")).toBe("due_soon");
    expect(dueState("2027-01-23", "2026-12-23")).toBe("planned");
  });
});

describe("pendingDoses", () => {
  it("keeps the next date of the latest dose of each vaccine, most urgent first", () => {
    const doses = [
      { vaccinationId: "a", key: "hepatitis_b", givenOn: "2026-01-10", nextDueOn: "2026-02-10" },
      { vaccinationId: "b", key: "hepatitis_b", givenOn: "2026-02-12", nextDueOn: "2026-08-12" },
      { vaccinationId: "c", key: "rotavirus", givenOn: "2026-02-12", nextDueOn: "2026-04-12" },
      { vaccinationId: "d", key: "bcg", givenOn: "2026-01-01", nextDueOn: null },
    ];
    expect(pendingDoses(doses).map((d) => d.vaccinationId)).toEqual(["c", "b"]);
    // A later dose without a next date closes the series.
    expect(pendingDoses([...doses, { vaccinationId: "e", key: "rotavirus", givenOn: "2026-04-12", nextDueOn: null }]).map((d) => d.vaccinationId)).toEqual(["b"]);
  });
});

describe("vaccination strings", () => {
  it("names every value in French, English and Arabic", () => {
    for (const messages of [fr, en, ar]) {
      const v = messages.vaccination;
      for (const x of VACCINES) expect(v.vaccines[x], x).toBeTruthy();
      for (const x of VACCINATION_ROUTES) expect(v.routes[x], x).toBeTruthy();
      for (const x of VACCINATION_SITES) expect(v.sites[x], x).toBeTruthy();
      for (const x of ELSEWHERE_SOURCES) expect(v.sources[x], x).toBeTruthy();
      for (const x of VACCINATION_ORIGINS) expect(v.origins[x], x).toBeTruthy();
      expect(messages.followUps.templates.vaccination_due).toContain("{date}");
      expect(messages.followUps.tabs.vaccinations).toBeTruthy();
    }
  });
});
