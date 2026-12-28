import type { PracticeSpecialty } from "@/lib/practice-specialties";
import type { Permission } from "@/server/authz/permissions";
import { dentalManifest } from "./dental/manifest";
import { generalMedicineManifest } from "./general_medicine/manifest";
import type { ClinicalResourceKind, SpecialtyManifest } from "./types";

/** Only implemented specialty modules belong here. Planned specialties remain hidden until their vertical slice ships. */
export const SPECIALTY_MANIFESTS = [dentalManifest, generalMedicineManifest] as const satisfies readonly SpecialtyManifest[];

const manifestByKey = new Map<PracticeSpecialty, SpecialtyManifest>(
  SPECIALTY_MANIFESTS.map((manifest) => [manifest.key, manifest]),
);

export function getSpecialtyManifest(key: PracticeSpecialty): SpecialtyManifest | null {
  return manifestByKey.get(key) ?? null;
}

export function enabledSpecialtyManifests(specialties: readonly PracticeSpecialty[]): SpecialtyManifest[] {
  return specialties.flatMap((key) => {
    const manifest = manifestByKey.get(key);
    return manifest ? [manifest] : [];
  });
}

/** Shared agenda vocabulary follows each active manifest; specialties not built yet use a consultation room. */
export function resourceKindForSpecialties(specialties: readonly PracticeSpecialty[]): ClinicalResourceKind {
  const kinds = new Set<SpecialtyManifest["resources"]["kind"]>();
  for (const key of specialties) kinds.add(manifestByKey.get(key)?.resources.kind ?? "consultation_room");
  return kinds.size > 1 ? "mixed" : kinds.has("chair") ? "chair" : "consultation_room";
}

const permissionOwners = new Map<Permission, PracticeSpecialty>();
for (const manifest of SPECIALTY_MANIFESTS) {
  for (const permission of Object.values(manifest.permissions)) permissionOwners.set(permission, manifest.key);
}

export function specialtyForPermission(permission: Permission): PracticeSpecialty | null {
  return permissionOwners.get(permission) ?? null;
}

/** Custom roles never receive a permission belonging to a specialty the clinic does not practise. */
export function permissionsForSpecialties(
  permissions: readonly Permission[],
  specialties: readonly PracticeSpecialty[],
): Permission[] {
  const enabled = new Set(specialties);
  return permissions.filter((permission) => {
    const specialty = specialtyForPermission(permission);
    return specialty === null || enabled.has(specialty);
  });
}
