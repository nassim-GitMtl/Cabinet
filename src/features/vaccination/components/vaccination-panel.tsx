import { formatDateTime } from "@/lib/dates";
import { can, type ClinicContext } from "@/server/auth/context";
import { getVaccinations, vaccinators } from "../server";
import { VaccinationView } from "./vaccination-view";

/** Vaccination record on the "Santé" tab (server component). */
export async function VaccinationPanel({ ctx, patientId, editable }: { ctx: ClinicContext; patientId: string; editable: boolean }) {
  const canWrite = editable && can(ctx, "clinical.write");
  const [data, members] = await Promise.all([getVaccinations(ctx, patientId), canWrite ? vaccinators(ctx) : Promise.resolve([])]);
  const tz = ctx.organization.timezone;
  return (
    <VaccinationView
      patientId={patientId}
      canWrite={canWrite}
      today={data.today}
      vaccinators={members}
      doses={data.doses.map((dose) => ({
        vaccinationId: dose.vaccinationId, vaccineCode: dose.vaccineCode, vaccineName: dose.vaccineName, key: dose.key, product: dose.product,
        doseNumber: dose.doseNumber, booster: dose.booster, givenOn: dose.givenOn, origin: dose.origin, administeredById: dose.administeredById,
        vaccinator: dose.vaccinator, place: dose.place, source: dose.source, lot: dose.lot, expiresOn: dose.expiresOn, route: dose.route, site: dose.site,
        nextDueOn: dose.nextDueOn, reaction: dose.reaction, note: dose.note, recordedLabel: formatDateTime(dose.recordedAt, tz), author: dose.author, corrected: dose.corrected,
      }))}
      pending={data.pending.map((p) => ({ vaccinationId: p.vaccinationId, vaccineCode: p.vaccineCode, vaccineName: p.vaccineName, nextDueOn: p.nextDueOn, state: p.state }))}
    />
  );
}
