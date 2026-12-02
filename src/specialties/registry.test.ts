import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/server/authz/permissions";
import { permissionsForSpecialties, resourceKindForSpecialties, SPECIALTY_MANIFESTS } from "./registry";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.(ts|tsx)$/.test(path) ? [path] : [];
  });
}

describe("specialty registry", () => {
  it("registers unique, valid permission sets and filters permissions by clinic specialty", () => {
    expect(new Set(SPECIALTY_MANIFESTS.map((manifest) => manifest.key)).size).toBe(SPECIALTY_MANIFESTS.length);
    for (const manifest of SPECIALTY_MANIFESTS) {
      expect(Object.values(manifest.permissions)).toHaveLength(4);
      for (const permission of Object.values(manifest.permissions)) {
        expect(PERMISSIONS).toContain(permission);
        expect(permission.startsWith(`${manifest.key}.`)).toBe(true);
      }
      for (const item of manifest.navigation) {
        expect(item.surface === "shell_tool" || ("href" in item && item.href)).toBeTruthy();
        expect(Object.values(manifest.permissions)).toContain(item.permission);
      }
      for (const extension of manifest.patientExtensions) {
        expect(Object.values(manifest.permissions)).toContain(extension.permission);
      }
    }
    expect(permissionsForSpecialties(PERMISSIONS, ["general_medicine"])).not.toContain("dentistry.read");
    expect(permissionsForSpecialties(PERMISSIONS, ["dentistry"])).toContain("dentistry.read");
  });

  it("publishes only universal clinical safety alerts from specialty modules", () => {
    const clinicalSafetyKinds = new Set(["allergy", "medication", "medical"]);
    for (const manifest of SPECIALTY_MANIFESTS) {
      for (const kind of manifest.sharedAlertKinds) expect(clinicalSafetyKinds.has(kind)).toBe(true);
    }
  });

  it("derives shared resource vocabulary from registered manifests", () => {
    expect(resourceKindForSpecialties(["dentistry"])).toBe("chair");
    expect(resourceKindForSpecialties(["general_medicine"])).toBe("consultation_room");
    expect(resourceKindForSpecialties(["dentistry", "pediatrics"])).toBe("mixed");
  });

  it("keeps specialty implementations independent from one another", () => {
    const root = join(process.cwd(), "src", "specialties");
    for (const manifest of SPECIALTY_MANIFESTS) {
      const dir = join(root, manifest.key === "dentistry" ? "dental" : manifest.key);
      for (const file of sourceFiles(dir)) {
        const source = readFileSync(file, "utf8");
        for (const other of SPECIALTY_MANIFESTS.filter((candidate) => candidate.key !== manifest.key)) {
          expect(source, `${relative(root, file)} imports ${other.key}`).not.toContain(`@/specialties/${other.key}/`);
        }
      }
    }
  });
});
