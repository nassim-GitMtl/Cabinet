import { describe, expect, it } from "vitest";
import fr from "../../../messages/fr.json";
import en from "../../../messages/en.json";
import ar from "../../../messages/ar.json";
import { cleanLine, cleanLines, composeLine, emptyLine, PRESCRIPTION_KINDS, PRESCRIPTION_LANGUAGES, prescriptionNumber, prescriptionWarnings, stripLine, words, type PrescriptionLine } from "./model";
import { lineTranslator, prescriptionText } from "./server";

const amoxicillin: PrescriptionLine = {
  ...emptyLine(),
  label: "Amoxicilline 1 g, comprimé",
  dose: "1 comprimé",
  frequencyCount: 2,
  frequencyUnit: "day",
  timing: "after_meal",
  durationValue: 7,
  durationUnit: "days",
  quantity: "1 boîte",
  renewals: 1,
  nonSubstitutable: true,
  instructions: "Bien terminer le traitement",
};

const noContext = { allergies: [], pregnancy: false, age: 40, weightKg: null };

describe("prescription lines", () => {
  it("writes the dosage sentence in the prescription's language", () => {
    expect(composeLine(amoxicillin, lineTranslator("fr"))).toBe(
      "Amoxicilline 1 g, comprimé\n1 comprimé, 2 fois par jour, après les repas, pendant 7 jours\nQuantité : 1 boîte · À renouveler 1 fois · Non substituable\nBien terminer le traitement",
    );
    expect(composeLine({ ...amoxicillin, frequencyCount: 1, durationValue: 1, renewals: 2, quantity: null, nonSubstitutable: false, instructions: null }, lineTranslator("en"))).toBe(
      "Amoxicilline 1 g, comprimé\n1 comprimé, once a day, after meals, for 1 day\nRefill twice",
    );
    expect(composeLine({ ...amoxicillin, dose: "قرص واحد", quantity: null, renewals: 0, nonSubstitutable: false, instructions: null }, lineTranslator("ar"))).toBe(
      "Amoxicilline 1 g, comprimé\nقرص واحد، مرتين في اليوم، بعد الأكل، لمدة 7 أيام",
    );
    expect(composeLine({ ...emptyLine(), label: "Paracétamol 500 mg", frequencyUnit: "hours", frequencyCount: 6, asNeeded: true, durationUnit: "ongoing" }, lineTranslator("fr"))).toBe(
      "Paracétamol 500 mg\ntoutes les 6 heures, si besoin, traitement au long cours",
    );
    expect(composeLine({ ...emptyLine(), label: "Rééducation du genou", sessions: 10, frequencyUnit: "week", frequencyCount: 3 }, lineTranslator("fr"))).toBe(
      "Rééducation du genou\n10 séances, 3 fois par semaine",
    );
    expect(composeLine({ ...emptyLine(), label: "FNS" }, lineTranslator("fr"))).toBe("FNS");
  });

  it("keeps only the parts a kind asks for and checks every number", () => {
    const lab = cleanLine("laboratory", { ...amoxicillin, label: "  Glycémie   à jeun " });
    expect(lab).toEqual({ ...emptyLine(), label: "Glycémie à jeun", instructions: "Bien terminer le traitement" });
    expect(stripLine("physiotherapy", { ...amoxicillin, sessions: 10 })).toMatchObject({ dose: null, sessions: 10, frequencyCount: 2, renewals: 0, nonSubstitutable: false });
    expect(cleanLine("medication", { label: "X", frequencyUnit: "once", frequencyCount: 9 })).toMatchObject({ frequencyUnit: "once", frequencyCount: null });
    expect(cleanLine("medication", { label: "X", durationUnit: "ongoing", durationValue: 9 })).toMatchObject({ durationUnit: "ongoing", durationValue: null });
    expect(cleanLine("medication", { label: "X", timing: "midnight", route: "oral" })).toMatchObject({ timing: null, route: "oral" });
    expect(() => cleanLine("medication", { label: " " })).toThrow("labelRequired");
    expect(() => cleanLine("medication", { label: "X", frequencyUnit: "day" })).toThrow("invalidFrequency");
    expect(() => cleanLine("medication", { label: "X", frequencyUnit: "day", frequencyCount: 49 })).toThrow("invalidFrequency");
    expect(() => cleanLine("medication", { label: "X", durationUnit: "days", durationValue: "0" })).toThrow("invalidDuration");
    expect(() => cleanLine("medication", { label: "X", renewals: 13 })).toThrow("invalidRenewals");
    expect(() => cleanLine("nursing", { label: "X", sessions: 201 })).toThrow("invalidSessions");
    expect(() => cleanLine("medication", { label: "x".repeat(201) })).toThrow("labelLength");
    expect(() => cleanLines("medication", [{ label: "" }])).toThrow("linesRequired");
    expect(() => cleanLines("medication", Array.from({ length: 31 }, () => ({ label: "X" })))).toThrow("tooManyLines");
    expect(cleanLines("medication", [{ label: "" }, { label: "Y" }])).toHaveLength(1);
  });

  it("numbers the register per year", () => {
    expect(prescriptionNumber("2026", 12)).toBe("RX-2026-00012");
  });
});

describe("prescription notices", () => {
  it("matches medicine names against recorded allergies, accents and case aside", () => {
    expect(words("Allergie à la PÉNICILLINE (urticaire)")).toEqual(["penicilline", "urticaire"]);
    const warnings = prescriptionWarnings("medication", [{ ...emptyLine(), label: "Penicilline V 1 MUI" }, { ...emptyLine(), label: "Paracétamol 1 g" }], {
      ...noContext,
      allergies: ["Pénicilline — urticaire en 2019"],
    });
    expect(warnings).toEqual([{ code: "allergy", value: "Penicilline V 1 MUI" }]);
    // Generic words in an allergy note never match on their own.
    expect(prescriptionWarnings("medication", [{ ...emptyLine(), label: "Sirop Toplexil" }], { ...noContext, allergies: ["Allergie au sirop de fraise"] })).toEqual([]);
  });

  it("flags duplicates, pregnancy, children without weight and older patients", () => {
    const lines = [{ ...emptyLine(), label: "Paracétamol 1 g" }, { ...emptyLine(), label: "PARACETAMOL 500 mg sirop" }];
    expect(prescriptionWarnings("medication", lines, { allergies: [], pregnancy: true, age: 6, weightKg: null }).map((w) => w.code)).toEqual(["duplicate", "pregnancy", "child", "noWeight"]);
    expect(prescriptionWarnings("medication", lines.slice(0, 1), { allergies: [], pregnancy: false, age: 6, weightKg: 21 })).toEqual([{ code: "child", value: "6" }]);
    expect(prescriptionWarnings("medication", lines.slice(0, 1), { ...noContext, age: 81 })).toEqual([{ code: "elderly", value: "81" }]);
    expect(prescriptionWarnings("laboratory", lines, { allergies: ["paracétamol"], pregnancy: true, age: 6, weightKg: null })).toEqual([]);
  });
});

describe("prescription texts", () => {
  it("has the screen labels and printout titles for every kind and language", () => {
    for (const messages of [fr, en, ar]) {
      for (const kind of PRESCRIPTION_KINDS) {
        expect(typeof messages.prescriptions.kinds[kind]).toBe("string");
        expect(typeof messages.prescriptions.fields.labelFor[kind]).toBe("string");
      }
      for (const code of ["allergy", "duplicate", "pregnancy", "child", "noWeight", "elderly"] as const) expect(typeof messages.prescriptions.warnings[code]).toBe("string");
    }
    for (const language of PRESCRIPTION_LANGUAGES) {
      for (const kind of PRESCRIPTION_KINDS) expect(prescriptionText(language, `titles.${kind}`)).not.toContain("prescriptions.");
      for (const key of ["number", "date", "patient", "age", "weight", "signature", "verify", "cancelled", "renews"]) {
        expect(prescriptionText(language, key, { number: "RX-2026-00001", date: "04/12/2026", age: 7, weight: "21" }), `${language}/${key}`).not.toContain("prescriptions.");
      }
    }
  });
});
