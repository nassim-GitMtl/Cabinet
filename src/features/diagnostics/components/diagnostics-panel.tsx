import "server-only";

import { listClinicalFiles } from "@/features/clinical-files/server";
import { listCorrespondents } from "@/features/correspondence/server";
import { todayInZone } from "@/lib/dates";
import { can, type ClinicContext } from "@/server/auth/context";
import { getPatientDiagnostics } from "../server";
import { DiagnosticsView } from "./diagnostics-view";

/** Laboratory and imaging orders of one patient, the results received and their curves. */
export async function DiagnosticsPanel({ ctx, patient }: { ctx: ClinicContext; patient: { id: string; status: string } }) {
  const editable = can(ctx, "clinical.write") && patient.status !== "archived";
  const [data, performers, files] = await Promise.all([
    getPatientDiagnostics(ctx, patient.id),
    editable ? listCorrespondents(ctx) : [],
    editable && can(ctx, "clinical.images.read") ? listClinicalFiles(ctx, patient.id) : null,
  ]);
  return (
    <DiagnosticsView
      patientId={patient.id}
      data={data}
      today={todayInZone(ctx.organization.timezone)}
      canWrite={editable}
      canReview={editable && can(ctx, "clinical.sign")}
      support={{
        performers: performers.map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
        files: files ? files.files.map(({ file }) => ({ id: file.id, label: file.title || file.originalFilename, date: file.clinicalDate })) : null,
      }}
    />
  );
}
