import type { SpecialtyManifest } from "@/specialties/types";

/**
 * General medicine, the first medical specialty module (docs/MEDICAL-CATALOG.md §2). It builds on the shared medical
 * core (vitals, problems, chronic follow-up plans, prescriptions, certificates, results) and adds what a general
 * practice runs day to day, starting with the scheduled checks of chronic follow-up plans.
 */
export const generalMedicineManifest = {
  key: "general_medicine",
  billableModuleKey: "core",
  translationNamespace: "specialtyModules.general_medicine",
  icon: "stethoscope",
  permissions: {
    read: "general_medicine.read",
    record: "general_medicine.record",
    sign: "general_medicine.sign",
    manage: "general_medicine.manage",
  },
  navigation: [
    { key: "monitoring", surface: "page", href: "/s/general_medicine/monitoring", icon: "list_checks", permission: "general_medicine.read" },
  ],
  patientExtensions: [
    { key: "monitoring", tab: "clinical", permission: "general_medicine.read" },
    { key: "scores", tab: "clinical", permission: "general_medicine.read" },
    { key: "prevention", tab: "clinical", permission: "general_medicine.read" },
  ],
  dashboard: [
    { key: "practice", permission: "general_medicine.read" },
  ],
  sharedAlertKinds: ["allergy", "medication", "medical"],
  resources: { kind: "consultation_room", translationKey: "specialtyModules.general_medicine.resources.room" },
} as const satisfies SpecialtyManifest;
