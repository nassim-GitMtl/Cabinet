import { describe, expect, it } from "vitest";
import { withTitle } from "./person-name";

describe("withTitle", () => {
  it("puts the title before the name", () => {
    expect(withTitle("Dr", "Samira Haddad")).toBe("Dr Samira Haddad");
    expect(withTitle("Dr.", "Samira Haddad")).toBe("Dr. Samira Haddad");
    expect(withTitle("د.", "سميرة حداد")).toBe("د. سميرة حداد");
  });

  it("does not double a title already typed in the name", () => {
    expect(withTitle("Dr", "Dr Samira Haddad")).toBe("Dr Samira Haddad");
    expect(withTitle("Dr", "dr. Samira Haddad")).toBe("dr. Samira Haddad");
    expect(withTitle("Dr.", "Dr Samira Haddad")).toBe("Dr Samira Haddad");
    expect(withTitle("د.", "د. سميرة حداد")).toBe("د. سميرة حداد");
  });

  it("keeps the title for names that merely start with the same letters", () => {
    expect(withTitle("Dr", "Drici Amel")).toBe("Dr Drici Amel");
    expect(withTitle("Dr", "Draoui Karim")).toBe("Dr Draoui Karim");
    expect(withTitle("د.", "دليلة بن علي")).toBe("د. دليلة بن علي");
  });

  it("leaves the name alone without a title", () => {
    expect(withTitle(null, "Samira Haddad")).toBe("Samira Haddad");
    expect(withTitle("  ", "Samira Haddad")).toBe("Samira Haddad");
  });
});
