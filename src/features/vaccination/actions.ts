"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { parseDateOnly } from "@/lib/dates";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import {
  correctVaccination,
  markVaccinationInError,
  recordVaccination,
  recordVaccinationReaction,
  VaccinationError,
  type VaccinationInput,
} from "./server";

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof VaccinationError) return { error: `vaccination.errors.${error.code}`, values };
  throw error;
}

const refresh = (patientId: string) => {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
  revalidatePath(`/print/vaccinations/${patientId}`);
  revalidatePath("/follow-ups");
};
const text = (value: string | undefined) => (value?.trim() ? value : null);
/** Empty → null; a typed but invalid date → undefined (reported on the field). */
const optionalDate = (value: string | undefined) => (value?.trim() ? parseDateOnly(value) ?? undefined : null);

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

function doseInput(values: Record<string, string>): VaccinationInput | ActionState {
  const fieldErrors: Record<string, string> = {};
  const dates = Object.fromEntries((["givenOn", "expiresOn", "nextDueOn"] as const).map((name) => {
    const value = optionalDate(values[name]);
    if (value === undefined) fieldErrors[name] = "invalidDate";
    return [name, value ?? null];
  })) as Record<"givenOn" | "expiresOn" | "nextDueOn", string | null>;
  const dose = values.doseNumber?.trim();
  const doseNumber = dose ? Number(dose) : null;
  if (doseNumber !== null && !Number.isInteger(doseNumber)) fieldErrors.doseNumber = "invalidQuantity";
  if (Object.keys(fieldErrors).length) return { fieldErrors, values };
  return {
    vaccineCode: values.vaccineCode ?? "",
    vaccineName: text(values.vaccineName),
    product: text(values.product),
    doseNumber,
    booster: values.booster === "yes",
    givenOn: dates.givenOn,
    origin: values.origin ?? "",
    administeredById: text(values.administeredById),
    place: text(values.place),
    source: text(values.source),
    lot: text(values.lot),
    expiresOn: dates.expiresOn,
    route: text(values.route),
    site: text(values.site),
    nextDueOn: dates.nextDueOn,
    note: text(values.note),
  };
}
const isState = (value: unknown): value is ActionState => typeof value === "object" && value !== null && ("fieldErrors" in value || "error" in value);

export async function saveVaccinationAction(patientId: string, vaccinationId: string | null, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => {
    const input = doseInput(values);
    if (isState(input)) return input;
    if (vaccinationId) await correctVaccination(ctx, vaccinationId, input);
    else await recordVaccination(ctx, patientId, input);
  });
}

export async function vaccinationReactionAction(patientId: string, vaccinationId: string, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => {
    await recordVaccinationReaction(ctx, vaccinationId, values.reaction ?? null);
  });
}

export async function vaccinationErrorAction(patientId: string, vaccinationId: string, _previous: ActionState, formData: FormData) {
  const ctx = await requireClinicContext();
  return run(patientId, formData, async (values) => {
    await markVaccinationInError(ctx, vaccinationId, values.reason ?? null);
  });
}
