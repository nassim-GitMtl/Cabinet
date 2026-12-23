import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyteKey,
  ANALYTES,
  computeFlag,
  DIAGNOSTIC_KINDS,
  formatRange,
  formatResultNumber,
  IMAGING_EXAM_LINES,
  IMAGING_EXAMS,
  isOverdue,
  LAB_PANEL_LINES,
  LAB_PANELS,
  orderStatus,
  ORDER_EVENT_KINDS,
  parseNumber,
  RESULT_EVENT_KINDS,
  RESULT_FLAGS,
} from "./model";

const messages = (lang: string) => JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${lang}.json`), "utf8")) as Record<string, unknown>;
const get = (obj: unknown, key: string) => key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);

describe("result values", () => {
  it("reads numbers with a comma or a point, and refuses anything else", () => {
    expect(parseNumber("4,5")).toBe(4.5);
    expect(parseNumber(" 12.30 ")).toBe(12.3);
    expect(parseNumber("-1")).toBe(-1);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber(null)).toBeNull();
    expect(parseNumber("positif")).toBeNaN();
    expect(parseNumber("1.2.3")).toBeNaN();
    expect(parseNumber("< 5")).toBeNaN();
  });

  it("marks a value below or above the laboratory's range, never inside it", () => {
    expect(computeFlag(10.9, 12, 16)).toBe("low");
    expect(computeFlag(17, 12, 16)).toBe("high");
    expect(computeFlag(12, 12, 16)).toBeNull();
    expect(computeFlag(16, 12, 16)).toBeNull();
    expect(computeFlag(7, null, 6.5)).toBe("high");
    expect(computeFlag(7, null, null)).toBeNull();
    expect(computeFlag(null, 1, 2)).toBeNull();
  });

  it("puts the same analysis on one curve whatever the language it was typed in", () => {
    expect(analyteKey("hba1c", "HbA1c")).toBe(analyteKey("hba1c", "Hémoglobine glyquée"));
    expect(analyteKey(null, "  Vitesse de sédimentation ")).toBe(analyteKey(null, "vitesse de SEDIMENTATION"));
    expect(analyteKey(null, "Créatinine")).toBe(analyteKey(null, "creatinine"));
    expect(analyteKey(null, "creatinine")).not.toBe(analyteKey("creatinine", "creatinine"));
  });

  it("offers only analyses it knows, each panel made of them", () => {
    for (const codes of Object.values(LAB_PANELS)) for (const code of codes) expect(Object.hasOwn(ANALYTES, code)).toBe(true);
  });
});

describe("orders", () => {
  const facts = { cancelled: false, closed: false, performed: false, results: 0, unreviewed: 0 };
  it("derives the status from what happened", () => {
    expect(orderStatus(facts)).toBe("ordered");
    expect(orderStatus({ ...facts, performed: true })).toBe("performed");
    expect(orderStatus({ ...facts, performed: true, results: 1, unreviewed: 1 })).toBe("result_received");
    expect(orderStatus({ ...facts, results: 2, unreviewed: 0 })).toBe("reviewed");
    expect(orderStatus({ ...facts, closed: true })).toBe("closed");
    expect(orderStatus({ ...facts, cancelled: true, results: 1 })).toBe("cancelled");
  });

  it("is overdue after 14 days for a laboratory test and 30 for imaging, only while waiting", () => {
    expect(isOverdue("laboratory", "ordered", "2026-12-01", "2026-12-15")).toBe(false);
    expect(isOverdue("laboratory", "ordered", "2026-12-01", "2026-12-16")).toBe(true);
    expect(isOverdue("laboratory", "performed", "2026-11-01", "2026-12-16")).toBe(true);
    expect(isOverdue("imaging", "ordered", "2026-12-01", "2026-12-20")).toBe(false);
    expect(isOverdue("imaging", "ordered", "2026-11-01", "2026-12-20")).toBe(true);
    expect(isOverdue("laboratory", "closed", "2026-01-01", "2026-12-20")).toBe(false);
    expect(isOverdue("laboratory", "result_received", "2026-01-01", "2026-12-20")).toBe(false);
  });
});

describe("diagnostics labels", () => {
  const server = readFileSync(path.join(process.cwd(), "src/features/diagnostics/server.ts"), "utf8");
  const codes = [...new Set([...server.matchAll(/DiagnosticsError\("([a-zA-Z]+)"\)/g), ...server.matchAll(/idOf\([^,]+, "([a-zA-Z]+)"\)/g)].map((m) => m[1]!))];

  it.each(["fr", "en", "ar"])("names every kind, status, mark, panel, exam, analysis and error in %s", (lang) => {
    const m = messages(lang);
    const keys = [
      ...DIAGNOSTIC_KINDS.flatMap((k) => [`kinds.${k}`, `performedOn.${k}`, `actions.performed.${k}`, `form.titleHint.${k}`]),
      ...["ordered", "performed", "result_received", "reviewed", "closed", "cancelled", "overdue"].map((s) => `status.${s}`),
      ...RESULT_FLAGS.map((f) => `flags.${f}`),
      ...ORDER_EVENT_KINDS.flatMap((k) => [`dialogs.order.${k}`, `dialogs.orderDescription.${k}`]),
      ...RESULT_EVENT_KINDS.flatMap((k) => [`dialogs.event.${k}`, `dialogs.eventDescription.${k}`, `review.save.${k}`]),
      ...Object.keys(LAB_PANELS).map((p) => `panels.${p}`),
      ...IMAGING_EXAMS.map((e) => `exams.${e}`),
      ...Object.keys(ANALYTES).map((a) => `analytes.${a}`),
      ...codes.map((c) => `errors.${c}`),
    ];
    expect(codes.length).toBeGreaterThan(15);
    expect(keys.filter((k) => typeof get(m.diagnostics, k) !== "string")).toEqual([]);
    for (const key of ["urgent", "performer", "clinicalInfo"]) expect(typeof get(m, `prescriptions.printout.${key}`)).toBe("string");
    for (const key of ["clinicalInfoLength", "performerUnavailable"]) expect(typeof get(m, `prescriptions.errors.${key}`)).toBe("string");
  });

  it("prints every panel and exam in the three order languages", () => {
    for (const lines of [...Object.values(LAB_PANEL_LINES), ...Object.values(IMAGING_EXAM_LINES)]) {
      expect(lines.fr.trim()).not.toBe("");
      expect(lines.en.trim()).not.toBe("");
      expect(lines.ar.trim()).not.toBe("");
    }
    expect(Object.keys(LAB_PANEL_LINES).sort()).toEqual(Object.keys(LAB_PANELS).sort());
    expect(Object.keys(IMAGING_EXAM_LINES).sort()).toEqual([...IMAGING_EXAMS].sort());
  });
});

describe("formatResultNumber / formatRange", () => {
  it("writes values in the interface language with Latin digits, and reads back through parseNumber", () => {
    expect(formatResultNumber(1.32, "fr")).toBe("1,32");
    expect(formatResultNumber(1.32, "en")).toBe("1.32");
    expect(formatResultNumber(1.32, "ar")).toBe("1.32");
    expect(formatResultNumber(12500, "fr")).toBe("12500");
    for (const locale of ["fr", "en", "ar"]) expect(parseNumber(formatResultNumber(0.705, locale))).toBe(0.705);
  });

  it("prints a range like the reports do", () => {
    expect(formatRange({ refLow: 0.7, refHigh: 1.1, refText: null }, "fr")).toBe("0,7 – 1,1");
    expect(formatRange({ refLow: null, refHigh: 6.5, refText: null }, "fr")).toBe("≤ 6,5");
    expect(formatRange({ refLow: 60, refHigh: null, refText: null }, "en")).toBe("≥ 60");
    expect(formatRange({ refLow: null, refHigh: null, refText: "négatif" }, "fr")).toBe("négatif");
  });
});
