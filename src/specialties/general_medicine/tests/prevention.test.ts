import { describe, expect, it } from "vitest";
import { SCREENING_CODES } from "../codes";
import ar from "../messages/ar.json";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { lastScreenings, medicationReviewDue, POLYPHARMACY_THRESHOLD } from "../prevention";
import { medicationReviewSchema, screeningRecordSchema } from "../schemas/follow-up";

const provider = "0190a4b2-6c1e-7d3a-9f00-4b5c6d7e8f91";

const record = (code: "mammography" | "colonoscopy" | "other", doneOn: string, over: { customLabel?: string; enteredInError?: boolean; id?: string } = {}) => ({
  id: over.id ?? `${code}-${doneOn}`, code, customLabel: over.customLabel ?? null, doneOn, enteredInError: over.enteredInError ?? false,
});

describe("last screenings", () => {
  it("keeps the latest valid record of each test and counts the valid ones", () => {
    const lines = lastScreenings([
      record("mammography", "2023-04-02"),
      record("mammography", "2025-05-10", { enteredInError: true }),
      record("mammography", "2024-11-20"),
      record("colonoscopy", "2020-01-15"),
    ]);
    expect(lines).toEqual([
      { key: "mammography", last: expect.objectContaining({ doneOn: "2024-11-20" }), count: 2 },
      { key: "colonoscopy", last: expect.objectContaining({ doneOn: "2020-01-15" }), count: 1 },
    ]);
  });

  it("groups other tests by their label, whatever the case or spaces", () => {
    const lines = lastScreenings([
      record("other", "2024-01-01", { customLabel: "Échographie thyroïdienne" }),
      record("other", "2025-02-01", { customLabel: " échographie THYROÏDIENNE " }),
      record("other", "2025-03-01", { customLabel: "Spirométrie" }),
    ]);
    expect(lines.map((line) => [line.last.doneOn, line.count])).toEqual([["2025-02-01", 2], ["2025-03-01", 1]]);
  });

  it("lists nothing when every record is entered in error", () => {
    expect(lastScreenings([record("colonoscopy", "2024-01-01", { enteredInError: true })])).toEqual([]);
  });
});

describe("medication review due", () => {
  const today = "2026-06-15";
  it("stays quiet below the polypharmacy threshold", () => {
    expect(POLYPHARMACY_THRESHOLD).toBe(5);
    expect(medicationReviewDue(4, null, false, today)).toEqual({ due: false });
  });

  it("asks for a first review from five current treatments", () => {
    expect(medicationReviewDue(5, null, false, today)).toEqual({ due: true, state: "never" });
  });

  it("follows the next review date the practitioner chose", () => {
    expect(medicationReviewDue(6, null, true, today)).toEqual({ due: false });
    expect(medicationReviewDue(6, "2026-12-01", true, today)).toEqual({ due: false });
    expect(medicationReviewDue(6, "2026-07-01", true, today)).toEqual({ due: true, state: "due_soon" });
    expect(medicationReviewDue(6, "2026-06-01", true, today)).toEqual({ due: true, state: "late" });
  });
});

describe("prevention forms", () => {
  it("asks the name of an other test and drops it for listed ones", () => {
    const base = { code: "other", doneOn: "2025-03-02", providerId: provider };
    expect(screeningRecordSchema.safeParse(base).error!.issues.map((issue) => issue.path[0])).toEqual(["customLabel"]);
    expect(screeningRecordSchema.parse({ ...base, customLabel: "Spirométrie", approximate: "on" }))
      .toMatchObject({ customLabel: "Spirométrie", approximate: true, result: null });
    expect(screeningRecordSchema.parse({ ...base, code: "colonoscopy", customLabel: "x" })).toMatchObject({ customLabel: null, approximate: false });
    expect(screeningRecordSchema.safeParse({ ...base, code: "astrology" }).success).toBe(false);
  });

  it("puts the next review after the review", () => {
    const base = { reviewedOn: "2026-06-15", providerId: provider };
    expect(medicationReviewSchema.parse(base)).toMatchObject({ nextReviewOn: null, changes: null });
    expect(medicationReviewSchema.safeParse({ ...base, nextReviewOn: "2026-06-15" }).error!.issues[0]!.message)
      .toBe("specialtyModules.general_medicine.followUp.errors.nextBeforeReview");
    expect(medicationReviewSchema.parse({ ...base, nextReviewOn: "2026-12-15" }).nextReviewOn).toBe("2026-12-15");
  });

  it("names every screening test in each language", () => {
    for (const messages of [fr, en, ar]) {
      for (const code of SCREENING_CODES) expect(messages.prevention.screenings.codes[code]).toBeTruthy();
      expect(messages.followUp.errors.nextBeforeReview).toBeTruthy();
    }
  });
});
