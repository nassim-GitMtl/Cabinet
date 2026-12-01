"use server";

import { headers } from "next/headers";
import { formValues, type ActionState } from "@/lib/action-state";
import { isClinicSource } from "@/lib/clinic-acquisition";
import { parsePracticeSpecialties } from "@/lib/practice-specialties";
import { clientIpFromHeaders } from "@/server/auth/client-ip";
import { submitTrialRequest, TrialRequestError, type TrialRequestInput } from "./server";

const opt = (v: string | undefined) => (v?.trim() ? v.trim() : null);

export async function submitTrialRequestAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const values = formValues(formData);
  // Hidden field only robots fill in: answer as if it worked, store nothing.
  if (values.website?.trim()) return { ok: true };
  const practitioners = opt(values.practitioners);
  const input: TrialRequestInput = {
    clinicName: values.clinicName ?? "", contactName: values.contactName ?? "", phone: values.phone ?? "", email: values.email ?? "",
    city: opt(values.city), practitioners: practitioners === null ? null : Number(practitioners), message: opt(values.message),
    locale: values.locale === "ar" || values.locale === "en" ? values.locale : "fr",
    source: isClinicSource(values.source) ? values.source : null, sourceDetail: opt(values.sourceDetail), referralCode: opt(values.ref),
    practiceSpecialties: parsePracticeSpecialties(formData.getAll("practiceSpecialties")),
  };
  // Echoed as one value so the form keeps the ticked specialties after an error.
  values.practiceSpecialties = input.practiceSpecialties.join(",");
  try {
    const submitted = await submitTrialRequest(input, clientIpFromHeaders(await headers()));
    return {
      ok: true,
      data: submitted.activationToken ? { activationPath: `/reset-password/${submitted.activationToken}` } : undefined,
    };
  } catch (error) {
    if (error instanceof TrialRequestError) {
      return error.code === "invalid" ? { fieldErrors: error.fields, values } : { error: "trial.errors.tooMany", values };
    }
    throw error;
  }
}
