"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import { PRESCRIPTION_KINDS, PRESCRIPTION_LANGUAGES } from "./model";
import { cancelPrescription, issuePrescription, PrescriptionError, saveFavourite, setFavouriteActive } from "./server";

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof PrescriptionError) return { error: `prescriptions.errors.${error.code}`, values };
  throw error;
}

function revalidatePatient(patientId: string) {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
}

/** Lines travel as JSON from the dialog; the service checks every value again. */
function parseLines(raw: string | undefined): unknown {
  try {
    return JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
}

export async function issuePrescriptionAction(patientId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const kind = PRESCRIPTION_KINDS.find((item) => item === values.kind);
  const language = PRESCRIPTION_LANGUAGES.find((item) => item === values.language);
  if (!kind || !language) return { error: "fixErrors", values };
  let issued: { id: string; number: string };
  try {
    issued = await issuePrescription(ctx, patientId, {
      kind,
      language,
      lines: parseLines(values.lines),
      notes: values.notes || null,
      appointmentId: values.appointmentId || null,
      renewsId: values.renewsId || null,
      urgency: values.urgency || null,
      clinicalInfo: values.clinicalInfo || null,
      performerId: values.performerId || null,
    });
  } catch (error) {
    return fail(error, values);
  }
  revalidatePatient(patientId);
  return { ok: true, data: issued };
}

export async function cancelPrescriptionAction(prescriptionId: string, patientId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  try {
    await cancelPrescription(ctx, prescriptionId, values.reason ?? "");
  } catch (error) {
    return fail(error, values);
  }
  revalidatePatient(patientId);
  return { ok: true };
}

export async function saveFavouriteAction(patientId: string, input: { name: string; kind: string; lines: unknown; notes: string | null }): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const kind = PRESCRIPTION_KINDS.find((item) => item === input.kind);
  if (!kind) return { error: "prescriptions.errors.invalid" };
  try {
    const id = await saveFavourite(ctx, null, { name: String(input.name ?? ""), kind, lines: input.lines, notes: input.notes, isActive: true });
    revalidatePatient(patientId);
    return { ok: true, data: { id } };
  } catch (error) {
    return fail(error);
  }
}

export async function switchOffFavouriteAction(patientId: string, favouriteId: string): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    await setFavouriteActive(ctx, favouriteId, false);
  } catch (error) {
    return fail(error);
  }
  revalidatePatient(patientId);
  return { ok: true };
}
