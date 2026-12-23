"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { parseDateOnly } from "@/lib/dates";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import {
  ALCOHOL_STATUSES,
  BLOOD_GROUPS,
  PROFILE_SECTIONS,
  RH_FACTORS,
  TOBACCO_STATUSES,
  type AllergyCategory,
  type AllergyCertainty,
  type AllergySeverity,
  type AllergyType,
  type BeneficiaryRelation,
  type CoverageHolder,
  type CoveragePayer,
  type FamilyRelative,
  type HistoryCategory,
  type MedicationOrigin,
  type ProfileSection,
  type ProfileValues,
  type RecordSource,
} from "./model";
import {
  addMedicationFromPrescription,
  changeAllergyStatus,
  changeMedicationStatus,
  correctAllergy,
  correctCoverage,
  correctHistory,
  correctMedication,
  endCoverage,
  MedicalRecordError,
  recordAllergy,
  recordCoverage,
  recordHistory,
  recordMedication,
  removeHistory,
  saveProfileSection,
  type AllergyInput,
  type CoverageInput,
  type HistoryInput,
  type MedicationInput,
} from "./server";

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof MedicalRecordError) return { error: `medicalRecord.errors.${error.code}`, values };
  throw error;
}

const refresh = (patientId: string) => {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
};
const text = (value: string | undefined) => value?.trim() ? value : null;
/** Empty → null; a typed but invalid date → undefined (reported on the field). */
const optionalDate = (value: string | undefined) => (value?.trim() ? parseDateOnly(value) ?? undefined : null);
const optionalNumber = (value: string | undefined) => {
  if (!value?.trim()) return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};
const pick = <T extends string>(list: readonly T[], value: string | undefined): T | null => (list as readonly string[]).includes(value ?? "") ? value as T : null;

/** One action for the whole form: reads it, calls the service, refreshes the patient's pages. */
async function run(patientId: string, formData: FormData, call: (values: Record<string, string>) => Promise<ActionState | void>): Promise<ActionState> {
  const values = formValues(formData);
  try {
    const result = await call(values);
    if (result) return result;
  } catch (error) {
    return fail(error, values);
  }
  refresh(patientId);
  return { ok: true };
}

function allergyInput(values: Record<string, string>): AllergyInput | ActionState {
  const onsetDate = optionalDate(values.onsetDate);
  if (onsetDate === undefined) return { fieldErrors: { onsetDate: "invalidDate" }, values };
  return {
    allergyType: (values.allergyType ?? "") as AllergyType,
    category: (values.category ?? "") as AllergyCategory,
    substance: values.substance ?? "",
    reaction: text(values.reaction),
    severity: (values.severity ?? "") as AllergySeverity,
    certainty: (values.certainty ?? "") as AllergyCertainty,
    source: (values.source ?? "") as RecordSource,
    onsetDate,
    note: text(values.note),
  };
}
const isState = (value: unknown): value is ActionState => typeof value === "object" && value !== null && ("fieldErrors" in value || "error" in value);

export async function saveAllergyAction(patientId: string, allergyId: string | null, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => {
    const input = allergyInput(values);
    if (isState(input)) return input;
    if (allergyId) await correctAllergy(ctx, allergyId, input);
    else await recordAllergy(ctx, patientId, input);
  });
}

export async function changeAllergyStatusAction(patientId: string, allergyId: string, status: "active" | "inactive" | "entered_in_error", _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => { await changeAllergyStatus(ctx, allergyId, status, text(values.reason)); });
}

export async function reactivateAllergyAction(patientId: string, allergyId: string) {
  const ctx = await requireClinicContext();
  try {
    await changeAllergyStatus(ctx, allergyId, "active", null);
  } catch (error) {
    // A double click or a colleague acting first leaves it already active: the refresh shows it.
    if (!(error instanceof MedicalRecordError && error.code === "sameState")) throw error;
  }
  refresh(patientId);
}

function historyInput(values: Record<string, string>): HistoryInput | ActionState {
  const occurredOn = optionalDate(values.occurredOn);
  if (occurredOn === undefined) return { fieldErrors: { occurredOn: "invalidDate" }, values };
  const year = optionalNumber(values.occurredYear);
  if (Number.isNaN(year)) return { fieldErrors: { occurredYear: "medicalRecord.errors.year" }, values };
  return {
    category: (values.category ?? "") as HistoryCategory,
    label: values.label ?? "",
    relative: (text(values.relative) as FamilyRelative | null),
    occurredYear: year,
    occurredOn,
    details: text(values.details),
    source: (values.source ?? "") as RecordSource,
  };
}

export async function saveHistoryAction(patientId: string, historyId: string | null, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => {
    const input = historyInput(values);
    if (isState(input)) return input;
    if (historyId) await correctHistory(ctx, historyId, input);
    else await recordHistory(ctx, patientId, input);
  });
}

export async function removeHistoryAction(patientId: string, historyId: string, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => { await removeHistory(ctx, historyId, text(values.reason)); });
}

const bool = (value: string | undefined) => (value === "yes" ? true : value === "no" ? false : null);

export async function saveProfileAction(patientId: string, section: ProfileSection, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  if (!PROFILE_SECTIONS.includes(section)) return { error: "medicalRecord.errors.section" };
  return run(patientId, formData, async (values) => {
    const numbers: (keyof ProfileValues)[] = ["tobaccoPackYears", "tobaccoQuitYear", "gravidity", "parity", "caesareans", "pregnancyLosses", "livingChildren"];
    const parsed: Partial<ProfileValues> = {
      bloodGroup: pick(BLOOD_GROUPS, values.bloodGroup),
      rhFactor: pick(RH_FACTORS, values.rhFactor),
      noKnownAllergies: values.noKnownAllergies === "yes",
      tobaccoStatus: pick(TOBACCO_STATUSES, values.tobaccoStatus),
      smokelessStatus: pick(TOBACCO_STATUSES, values.smokelessStatus),
      alcoholStatus: pick(ALCOHOL_STATUSES, values.alcoholStatus),
      physicalActivity: text(values.physicalActivity), diet: text(values.diet), sleep: text(values.sleep),
      occupation: text(values.occupation), exposures: text(values.exposures),
      livesAlone: bool(values.livesAlone), caregiver: text(values.caregiver), socialNote: text(values.socialNote),
      obstetricNote: text(values.obstetricNote),
    };
    for (const field of numbers) {
      const value = optionalNumber(values[field]);
      if (Number.isNaN(value)) return { fieldErrors: { [field]: "medicalRecord.errors.number" }, values };
      (parsed as Record<string, unknown>)[field] = value;
    }
    await saveProfileSection(ctx, patientId, section, parsed);
  });
}

function medicationInput(values: Record<string, string>): MedicationInput | ActionState {
  const startDate = optionalDate(values.startDate);
  if (startDate === undefined) return { fieldErrors: { startDate: "invalidDate" }, values };
  return {
    name: values.name ?? "",
    dosage: text(values.dosage),
    indication: text(values.indication),
    origin: (values.origin ?? "") as MedicationOrigin,
    prescriber: text(values.prescriber),
    startDate,
    note: text(values.note),
  };
}

export async function saveMedicationAction(patientId: string, medicationId: string | null, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => {
    const input = medicationInput(values);
    if (isState(input)) return input;
    if (medicationId) await correctMedication(ctx, medicationId, input);
    else await recordMedication(ctx, patientId, input);
  });
}

export async function addMedicationFromPrescriptionAction(patientId: string, prescriptionItemId: string) {
  const ctx = await requireClinicContext();
  try {
    await addMedicationFromPrescription(ctx, patientId, prescriptionItemId);
  } catch (error) {
    if (!(error instanceof MedicalRecordError && error.code === "alreadyListed")) throw error;
  }
  refresh(patientId);
}

export async function changeMedicationStatusAction(patientId: string, medicationId: string, status: "active" | "stopped" | "entered_in_error", _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => {
    const stopDate = optionalDate(values.stopDate);
    if (stopDate === undefined) return { fieldErrors: { stopDate: "invalidDate" }, values };
    await changeMedicationStatus(ctx, medicationId, { status, stopDate, reason: text(values.reason) });
  });
}

export async function resumeMedicationAction(patientId: string, medicationId: string) {
  const ctx = await requireClinicContext();
  try {
    await changeMedicationStatus(ctx, medicationId, { status: "active" });
  } catch (error) {
    if (!(error instanceof MedicalRecordError && error.code === "sameState")) throw error;
  }
  refresh(patientId);
}

function coverageInput(values: Record<string, string>): CoverageInput | ActionState {
  const fullCoverageUntil = optionalDate(values.fullCoverageUntil);
  if (fullCoverageUntil === undefined) return { fieldErrors: { fullCoverageUntil: "invalidDate" }, values };
  const validUntil = optionalDate(values.validUntil);
  if (validUntil === undefined) return { fieldErrors: { validUntil: "invalidDate" }, values };
  return {
    payer: (values.payer ?? "") as CoveragePayer,
    payerName: text(values.payerName),
    insuredNumber: text(values.insuredNumber),
    chifaCardNumber: text(values.chifaCardNumber),
    holder: (values.holder ?? "") as CoverageHolder,
    insuredName: text(values.insuredName),
    beneficiaryRelation: text(values.beneficiaryRelation) as BeneficiaryRelation | null,
    fullCoverage: values.fullCoverage === "on",
    fullCoverageUntil,
    validUntil,
    note: text(values.note),
  };
}

export async function saveCoverageAction(patientId: string, coverageId: string | null, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => {
    const input = coverageInput(values);
    if (isState(input)) return input;
    if (coverageId) await correctCoverage(ctx, coverageId, input);
    else await recordCoverage(ctx, patientId, input);
  });
}

export async function endCoverageAction(patientId: string, coverageId: string, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => { await endCoverage(ctx, coverageId, text(values.reason)); });
}
