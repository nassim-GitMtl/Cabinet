import "server-only";

import { listClinicalFiles } from "@/features/clinical-files/server";
import { listPatientDocuments } from "@/features/medical-documents/server";
import { todayInZone } from "@/lib/dates";
import { can, type ClinicContext } from "@/server/auth/context";
import { listCorrespondents, listPatientReferrals, referralColleagues } from "../server";
import { ReferralsSection } from "./referrals-section";

type PatientForReferrals = { id: string; status: string };

/** Referrals of one patient (outgoing, incoming, internal) with their follow-up. */
export async function ReferralsPanel({ ctx, patient }: { ctx: ClinicContext; patient: PatientForReferrals }) {
  const editable = can(ctx, "clinical.write") && patient.status !== "archived";
  const internal = ctx.organization.practiceSpecialties.length > 1;
  const [referrals, correspondents, colleagues, documents, files] = await Promise.all([
    listPatientReferrals(ctx, patient.id),
    editable ? listCorrespondents(ctx) : [],
    editable && internal ? referralColleagues(ctx) : [],
    editable ? listPatientDocuments(ctx, patient.id) : [],
    editable && can(ctx, "clinical.images.read") ? listClinicalFiles(ctx, patient.id) : null,
  ]);
  return (
    <ReferralsSection
      patientId={patient.id}
      referrals={referrals}
      editable={editable}
      today={todayInZone(ctx.organization.timezone)}
      support={
        editable
          ? {
              correspondents: correspondents.map((c) => ({ id: c.id, name: c.name, kind: c.kind, specialty: c.specialty })),
              specialties: internal ? ctx.organization.practiceSpecialties : [],
              colleagues,
              letters: documents
                .filter((d) => d.status === "valid" && (d.kind === "referral_letter" || d.kind === "report" || d.kind === "other"))
                .map((d) => ({ id: d.id, label: `${d.number} · ${d.title}`, kind: d.kind })),
              files: files ? files.files.map(({ file }) => ({ id: file.id, label: file.title || file.originalFilename, date: file.clinicalDate })) : null,
            }
          : null
      }
    />
  );
}
