import "server-only";

import { getPrintBranding } from "@/features/clinic-identity/server";
import { patientArabicName, patientDisplayName } from "@/features/patients/display";
import { ageOn, formatDateOnly, todayInZone } from "@/lib/dates";
import { can, type ClinicContext } from "@/server/auth/context";
import { issuingDoctor, listPatientDocuments, listTemplates } from "../server";
import { MedicalDocumentsSection } from "./medical-documents-section";

type PatientForDocuments = {
  id: string;
  firstName: string;
  lastName: string;
  firstNameAr: string | null;
  lastNameAr: string | null;
  birthDate: string | null;
  preferredLocale: string;
  status: string;
};

/** Certificates and letters of one patient, with the dialog to issue one when the member is a signing practitioner. */
export async function MedicalDocumentsPanel({ ctx, patient, appointmentId = null }: { ctx: ClinicContext; patient: PatientForDocuments; appointmentId?: string | null }) {
  const today = todayInZone(ctx.organization.timezone);
  const open = patient.status !== "archived" && patient.status !== "deceased";
  const [documents, doctor] = await Promise.all([listPatientDocuments(ctx, patient.id), open ? issuingDoctor(ctx) : null]);
  const [templates, branding] = doctor ? await Promise.all([listTemplates(ctx), getPrintBranding(ctx)]) : [[], null];
  const age = patient.birthDate ? ageOn(patient.birthDate, today) : null;
  return (
    <MedicalDocumentsSection
      patientId={patient.id}
      appointmentId={appointmentId}
      canIssue={doctor !== null}
      canManageOthers={can(ctx, "org.settings.manage")}
      defaultLanguage={patient.preferredLocale === "ar" ? "ar" : patient.preferredLocale === "en" ? "en" : "fr"}
      templates={templates.map((item) => ({ id: item.id, kind: item.kind, language: item.language, name: item.name, title: item.title, body: item.body }))}
      preview={{
        patient: patientDisplayName(patient),
        patientAr: patientArabicName(patient),
        birthDate: patient.birthDate ? formatDateOnly(patient.birthDate) : null,
        age: age === null ? null : String(age),
        date: formatDateOnly(today),
        doctor: doctor ?? "",
        clinic: branding?.issuer?.clinicName || ctx.organization.name,
      }}
      today={today}
      documents={documents}
    />
  );
}
