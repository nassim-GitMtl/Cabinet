"use server";

import { revalidatePath } from "next/cache";
import { formValues, type ActionState } from "@/lib/action-state";
import { parseDateOnly } from "@/lib/dates";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import {
  CorrespondenceError,
  createReferral,
  recordReferralEvent,
  saveCorrespondent,
  setCorrespondentActive,
} from "./server";

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof CorrespondenceError) return { error: `correspondence.errors.${error.code}`, values };
  throw error;
}

const text = (value: string | undefined) => (value?.trim() ? value : null);
/** Empty → null; a typed but invalid date → undefined (reported on the field). */
const optionalDate = (value: string | undefined) => (value?.trim() ? parseDateOnly(value) ?? undefined : null);

const correspondentInput = (values: Record<string, string>) => ({
  kind: values.kind ?? "",
  name: values.name ?? "",
  specialty: text(values.specialty),
  wilayaCode: text(values.wilayaCode),
  address: text(values.address),
  phone: text(values.phone),
  email: text(values.email),
  notes: text(values.notes),
});

export async function saveCorrespondentAction(id: string | null, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  try {
    const savedId = await saveCorrespondent(ctx, id, correspondentInput(values));
    revalidatePath("/settings/correspondents");
    return { ok: true, data: { id: savedId, name: values.name?.trim() ?? "" } };
  } catch (error) {
    return fail(error, values);
  }
}

export async function setCorrespondentActiveAction(id: string, isActive: boolean): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    await setCorrespondentActive(ctx, id, isActive);
  } catch (error) {
    return fail(error);
  }
  revalidatePath("/settings/correspondents");
  return { ok: true };
}

const refresh = (patientId: string) => {
  revalidatePath(`/patients/${patientId}`);
  revalidatePath("/results");
};

export async function createReferralAction(patientId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const referredOn = optionalDate(values.referredOn);
  if (referredOn === undefined) return { fieldErrors: { referredOn: "invalidDate" }, values };
  try {
    await createReferral(ctx, patientId, {
      direction: values.direction ?? "",
      urgency: values.urgency || "routine",
      reason: values.reason ?? "",
      referredOn,
      correspondentId: values.correspondentId === "__typed" ? null : text(values.correspondentId),
      correspondentName: text(values.correspondentName),
      toSpecialty: text(values.toSpecialty),
      toProviderId: text(values.toProviderId),
      providerId: text(values.providerId),
      letterDocumentId: text(values.letterDocumentId),
      letterFileId: text(values.letterFileId),
    });
  } catch (error) {
    return fail(error, values);
  }
  refresh(patientId);
  return { ok: true };
}

export async function recordReferralEventAction(patientId: string, referralId: string, kind: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const occurredOn = optionalDate(values.occurredOn);
  if (occurredOn === undefined) return { fieldErrors: { occurredOn: "invalidDate" }, values };
  try {
    await recordReferralEvent(ctx, referralId, {
      kind,
      occurredOn,
      note: text(values.note),
      fileId: text(values.fileId),
      documentId: text(values.documentId),
    });
  } catch (error) {
    return fail(error, values);
  }
  refresh(patientId);
  return { ok: true };
}
