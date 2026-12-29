import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GENERAL_MEDICINE_NOTE_TEMPLATES, starterNoteTemplates } from "./starter-templates";

describe("starter note templates", () => {
  it("gives each specialty its own templates, with unique names", () => {
    const dental = starterNoteTemplates(["dentistry"]);
    const medical = starterNoteTemplates(["general_medicine"]);
    const both = starterNoteTemplates(["dentistry", "general_medicine"]);
    expect(dental.map((t) => t.name)).toContain("Extraction");
    expect(dental.some((t) => t.specialty === "general_medicine")).toBe(false);
    expect(medical.map((t) => t.name)).toEqual(expect.arrayContaining(["SOAP", "Suivi chronique", "Fièvre", "Mal de gorge", "Évaluation avant le Ramadan"]));
    expect(medical.some((t) => t.specialty === "dentistry")).toBe(false);
    // Another medical specialty gets the shared medical templates, not the general practitioner's.
    expect(starterNoteTemplates(["cardiology"]).map((t) => t.name)).toEqual(["Consultation médicale", "SOAP", "Suivi médical", "Suivi chronique"]);
    const names = both.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const template of both) expect(template.name.length).toBeLessThanOrEqual(120);
  });

  it("holds headings only: every general medicine line is a heading to fill in", () => {
    for (const template of GENERAL_MEDICINE_NOTE_TEMPLATES) {
      expect(template.specialty).toBe("general_medicine");
      const lines = Object.entries(template.body).flatMap(([section, text]) => (typeof text === "string" ? text : "").split("\n").filter(Boolean).map((line) => [section, line]));
      for (const [section, line] of lines) {
        // The reason of a visit type ("Bilan annuel") is the one plain label; everything else ends with a colon.
        if (section === "chiefComplaint" && !line.includes(":")) continue;
        expect(line, `${template.name}: ${line}`).toMatch(/ :$/);
      }
    }
  });

  it("matches what migration 0092 gave clinics already practising general medicine", () => {
    const sql = readFileSync(join(process.cwd(), "drizzle", "0092_note_templates_by_specialty.sql"), "utf8");
    const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;
    for (const template of GENERAL_MEDICINE_NOTE_TEMPLATES) {
      expect(sql, template.name).toContain(`(${quote(template.name)}, ${quote(template.kind)}, ${quote(JSON.stringify(template.body))})`);
    }
    expect(sql.match(/^ {3}\('/gm)?.length).toBe(GENERAL_MEDICINE_NOTE_TEMPLATES.length);
  });
});
