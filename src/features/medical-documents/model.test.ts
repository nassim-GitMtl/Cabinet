import { describe, expect, it } from "vitest";
import { BLANK, documentNumber, KIND_FIELDS, leaveEndDate, MEDICAL_DOCUMENT_KINDS, MEDICAL_DOCUMENT_LANGUAGES, PLACEHOLDERS, renderTemplate } from "./model";
import fr from "../../../messages/fr.json";
import en from "../../../messages/en.json";
import ar from "../../../messages/ar.json";
import { builtinTemplate, documentText, readFields } from "./server";

describe("medical document texts", () => {
  it("fills known placeholders, marks missing values to write by hand and leaves other brackets alone", () => {
    expect(renderTemplate("[patient], né(e) le [birthDate] [unknown] [days]", { patient: "BENALI Yacine", days: "" })).toBe(`BENALI Yacine, né(e) le ${BLANK} [unknown] ${BLANK}`);
  });

  it("counts sick-leave days inclusively across months and leap years", () => {
    expect(leaveEndDate("2026-12-04", 1)).toBe("2026-12-04");
    expect(leaveEndDate("2026-12-30", 3)).toBe("2027-01-01");
    expect(leaveEndDate("2028-02-28", 2)).toBe("2028-02-29");
  });

  it("numbers the register per year", () => {
    expect(documentNumber("2026", 12)).toBe("2026-00012");
    expect(documentNumber("2027", 123456)).toBe("2027-123456");
  });

  it("ships a text for every kind and language, using only known placeholders", () => {
    for (const kind of MEDICAL_DOCUMENT_KINDS) {
      for (const language of MEDICAL_DOCUMENT_LANGUAGES) {
        const { title, body } = builtinTemplate(kind, language);
        expect(title.length, `${kind}/${language}`).toBeGreaterThan(0);
        const used = [...body.matchAll(/\[([a-zA-Z]+)\]/g)].map((match) => match[1]);
        expect(used.every((key) => (PLACEHOLDERS as readonly string[]).includes(key!)), `${kind}/${language}`).toBe(true);
        // A kind's own values appear in its text; endDate comes from the sick-leave start and length.
        for (const field of KIND_FIELDS[kind]) if (field !== "extension") expect(body, `${kind}/${language}/${field}`).toContain(`[${field}]`);
      }
    }
  });

  it("validates the values each kind asks for and ignores the others", () => {
    expect(readFields("sick_leave", { startDate: "2026-12-04", days: "3", extension: "true", purpose: "ignored" })).toEqual({
      stored: { startDate: "2026-12-04", days: 3, extension: true, endDate: "2026-12-06" },
      shown: { startDate: "04/12/2026", days: "3", endDate: "06/12/2026" },
    });
    expect(() => readFields("sick_leave", { startDate: "2026-12-04" })).toThrow("leaveRequired");
    expect(() => readFields("sick_leave", { startDate: "2026-12-04", days: "0" })).toThrow("invalidDays");
    expect(() => readFields("sick_leave", { startDate: "31/02/2026", days: "2" })).toThrow("invalidDate");
    expect(() => readFields("injury", { factsDate: "2026-12-01" })).toThrow("ittRequired");
    expect(readFields("injury", { factsDate: "2026-12-01", ittDays: "0" }).stored).toEqual({ factsDate: "2026-12-01", ittDays: 0 });
    expect(() => readFields("attendance", { time: "25:00" })).toThrow("invalidTime");
    expect(() => readFields("pregnancy", { gestationWeeks: "50" })).toThrow("invalidWeeks");
    expect(() => readFields("referral_letter", { recipient: "x".repeat(301) })).toThrow("fieldLength");
    expect(readFields("report", { days: "3" })).toEqual({ stored: {}, shown: {} });
  });

  it("has the screen labels and the printout labels in every language", () => {
    for (const messages of [fr, en, ar]) {
      for (const key of ["print", "close", "cancel", "new", "sectionTitle"] as const) expect(typeof messages.medicalDocuments[key]).toBe("string");
    }
    for (const language of MEDICAL_DOCUMENT_LANGUAGES) {
      for (const key of ["number", "issuedOn", "doneOn", "signature", "verify", "cancelled", "replaced"]) {
        expect(documentText(language, key, { number: "2026-00001", date: "04/12/2026" }), `${language}/${key}`).not.toContain("medicalDocuments");
      }
    }
  });
});
