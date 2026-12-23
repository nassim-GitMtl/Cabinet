import { formatDateTime, todayInZone } from "@/lib/dates";
import { can, type ClinicContext } from "@/server/auth/context";
import { getMedicalRecord } from "../server";
import { MedicalRecordView } from "./medical-record-view";

/** Structured record on the "Santé" tab: allergies, current treatments, history, profile (server component). */
export async function MedicalRecordPanel({ ctx, patientId, editable }: { ctx: ClinicContext; patientId: string; editable: boolean }) {
  const record = await getMedicalRecord(ctx, patientId);
  const tz = ctx.organization.timezone;
  const recorded = (at: Date) => formatDateTime(at, tz);
  return (
    <MedicalRecordView
      patientId={patientId}
      canWrite={editable && can(ctx, "clinical.write")}
      today={todayInZone(tz)}
      sex={record.sex}
      profile={record.profile}
      profileUpdated={record.profileUpdated ? `${recorded(record.profileUpdated.at)} · ${record.profileUpdated.by}` : null}
      allergies={record.allergies.map((a) => ({
        allergyId: a.allergyId, status: a.status, allergyType: a.allergyType, category: a.category, substance: a.substance,
        reaction: a.reaction, severity: a.severity, certainty: a.certainty, source: a.source, onsetDate: a.onsetDate, note: a.note,
        statusReason: a.statusReason, recordedLabel: recorded(a.recordedAt), author: a.authorName,
      }))}
      history={record.history.map((h) => ({
        historyId: h.historyId, category: h.category, label: h.label, relative: h.relative, occurredYear: h.occurredYear,
        occurredOn: h.occurredOn, details: h.details, source: h.source, recordedLabel: recorded(h.recordedAt), author: h.authorName,
      }))}
      medications={record.medications.map((m) => ({
        medicationId: m.medicationId, status: m.status, name: m.name, dosage: m.dosage, indication: m.indication, origin: m.origin,
        prescriber: m.prescriber, fromPrescription: m.prescriptionItemId !== null, startDate: m.startDate, stopDate: m.stopDate,
        statusReason: m.statusReason, note: m.note, recordedLabel: recorded(m.recordedAt), author: m.authorName,
      }))}
      suggestions={record.suggestions.map((s) => ({ id: s.id, label: s.label, text: s.text, issuedOn: s.issuedOn, number: s.number }))}
    />
  );
}
