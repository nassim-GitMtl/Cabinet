import type { SpecialtyManifest } from "@/specialties/types";

/**
 * Dentistry is the first extracted specialty module and defines the registry contract for the modules that follow.
 * Its tools were always part of the base product, so it stays in the "core" commercial module.
 */
export const dentalManifest = {
  key: "dentistry",
  billableModuleKey: "core",
  translationNamespace: "specialtyModules.dentistry",
  icon: "tooth",
  permissions: {
    read: "dentistry.read",
    record: "dentistry.record",
    sign: "dentistry.sign",
    manage: "dentistry.manage",
  },
  navigation: [
    { key: "toothGuide", surface: "shell_tool", permission: "dentistry.read" },
  ],
  patientExtensions: [
    { key: "odontogram", tab: "clinical", permission: "dentistry.read" },
    { key: "periodontal", tab: "clinical", permission: "dentistry.read" },
    { key: "endodontic", tab: "clinical", permission: "dentistry.read" },
  ],
  dashboard: [],
  // The dental module publishes only safety facts that every treating specialty must see.
  sharedAlertKinds: ["allergy", "medication", "medical"],
  resources: { kind: "chair", translationKey: "specialtyModules.dentistry.resources.chair" },
} as const satisfies SpecialtyManifest;
