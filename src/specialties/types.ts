import type { PracticeSpecialty } from "@/lib/practice-specialties";
import type { Permission } from "@/server/authz/permissions";
import type { ProductModule } from "@/server/authz/modules";

export type SpecialtyPermissionSet = Readonly<{
  read: Permission;
  record: Permission;
  sign: Permission;
  manage: Permission;
}>;

export type ClinicalResourceKind = "chair" | "consultation_room" | "mixed";

/**
 * Stable contribution contract between a specialty and the shared clinic core.
 * The registry is metadata only: it never imports a specialty's server or UI implementation.
 */
export type SpecialtyManifest = Readonly<{
  key: PracticeSpecialty;
  billableModuleKey: ProductModule;
  translationNamespace: `specialtyModules.${string}`;
  icon: "tooth" | "stethoscope";
  permissions: SpecialtyPermissionSet;
  /** A "page" item becomes a sidebar link labelled `<translationNamespace>.nav.<key>`. */
  navigation: readonly Readonly<{ key: string; surface: "shell_tool" | "page"; href?: string; icon?: "list_checks" | "stethoscope"; permission: Permission }>[];
  patientExtensions: readonly Readonly<{ key: string; tab: "clinical" | "health" | "documents"; permission: Permission }>[];
  /** Sections the module adds to the clinic dashboard while it is the active specialty. */
  dashboard: readonly Readonly<{ key: string; permission: Permission }>[];
  sharedAlertKinds: readonly ("allergy" | "medication" | "medical")[];
  resources: Readonly<{ kind: "chair" | "consultation_room"; translationKey: string }>;
}>;

/** Today's visit as the visit screen knows it: the patient, its appointment and the encounter opened for it, if any. */
export type VisitContext = Readonly<{ patientId: string; appointmentId: string | null; encounterId: string | null; encounterClosed: boolean }>;
