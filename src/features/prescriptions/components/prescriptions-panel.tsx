import "server-only";

import { can, type ClinicContext } from "@/server/auth/context";
import { getPrescriptionSupport, listPatientPrescriptions } from "../server";
import { PrescriptionsSection } from "./prescriptions-section";

type PatientForPrescriptions = { id: string; preferredLocale: string; status: string };

/** Prescriptions of one patient, with the dialog to write one when the member is a signing practitioner. */
export async function PrescriptionsPanel({ ctx, patient, appointmentId = null }: { ctx: ClinicContext; patient: PatientForPrescriptions; appointmentId?: string | null }) {
  const open = patient.status !== "archived" && patient.status !== "deceased";
  const [prescriptions, support] = await Promise.all([
    listPatientPrescriptions(ctx, patient.id),
    open && can(ctx, "clinical.sign") ? getPrescriptionSupport(ctx, patient.id) : null,
  ]);
  return (
    <PrescriptionsSection
      patientId={patient.id}
      appointmentId={appointmentId}
      support={support?.doctor ? { allergies: support.allergies, context: support.context, weighedOn: support.weighedOn, favourites: support.favourites, performers: support.performers } : null}
      canManageOthers={can(ctx, "org.settings.manage")}
      defaultLanguage={patient.preferredLocale === "ar" ? "ar" : patient.preferredLocale === "en" ? "en" : "fr"}
      prescriptions={prescriptions}
    />
  );
}
