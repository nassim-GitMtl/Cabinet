"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import { KIND_FIELDS, MEDICAL_DOCUMENT_KINDS, MEDICAL_DOCUMENT_LANGUAGES } from "./model";
import { cancelDocument, issueDocument, MedicalDocumentError, saveTemplate, type DocumentFields } from "./server";

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof MedicalDocumentError) return { error: `medicalDocuments.errors.${error.code}`, values };
  throw error;
}

function revalidatePatient(patientId: string) {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath(`/patients/${patientId}/visit`);
}

export async function issueDocumentAction(patientId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const kind = MEDICAL_DOCUMENT_KINDS.find((item) => item === values.kind);
  const language = MEDICAL_DOCUMENT_LANGUAGES.find((item) => item === values.language);
  if (!kind || !language) return { error: "fixErrors", values };
  const fields: DocumentFields = {};
  for (const key of KIND_FIELDS[kind]) if (values[key] !== undefined) fields[key] = values[key];
  let issued: { id: string; number: string };
  try {
    issued = await issueDocument(ctx, patientId, {
      kind,
      language,
      templateId: values.templateId ?? "",
      title: values.title ?? "",
      body: values.body ?? "",
      fields,
      appointmentId: values.appointmentId || null,
      replacesId: values.replacesId || null,
      replaceReason: values.replaceReason || null,
    });
  } catch (error) {
    return fail(error, values);
  }
  revalidatePatient(patientId);
  return { ok: true, data: issued };
}

export async function cancelDocumentAction(documentId: string, patientId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  try {
    await cancelDocument(ctx, documentId, values.reason ?? "");
  } catch (error) {
    return fail(error, values);
  }
  revalidatePatient(patientId);
  return { ok: true };
}

export async function saveTemplateAction(templateId: string | null, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const kind = MEDICAL_DOCUMENT_KINDS.find((item) => item === values.kind);
  const language = MEDICAL_DOCUMENT_LANGUAGES.find((item) => item === values.language);
  if (!kind || !language) return { error: "fixErrors", values };
  try {
    await saveTemplate(ctx, templateId, {
      kind,
      language,
      name: values.name ?? "",
      title: values.title ?? "",
      body: values.body ?? "",
      isActive: values.isActive !== "false",
    });
  } catch (error) {
    return fail(error, values);
  }
  revalidatePath("/settings/medical-documents");
  return { ok: true };
}
