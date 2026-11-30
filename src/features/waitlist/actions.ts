"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formValues, type ActionState } from "@/lib/action-state";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import {
  acceptWaitlistOffer,
  createWaitlistEntry,
  createWaitlistOffer,
  WaitlistError,
  withdrawWaitlistEntry,
} from "./server";

const entrySchema = z.object({
  patientId: z.uuid("required"),
  preferredProviderId: z.union([z.uuid(), z.literal("")]),
  preferredBranchId: z.union([z.uuid(), z.literal("")]),
  appointmentTypeId: z.union([z.uuid(), z.literal("")]),
  windowStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "required"),
  windowEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "required"),
  durationMin: z.coerce.number().int().min(5, "invalidDuration").max(480, "invalidDuration"),
  priority: z.enum(["low", "standard", "high"]),
  expiresOn: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "invalidDate"), z.literal("")]),
  note: z.string().max(500, "tooLong"),
});

function fail(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ForbiddenError) return { error: "forbidden", values };
  if (error instanceof WaitlistError) return { error: `waitlist.errors.${error.code}`, values };
  throw error;
}

function refresh() {
  revalidatePath("/agenda");
  revalidatePath("/agenda/waitlist");
  revalidatePath("/reports");
  revalidatePath("/api/notifications");
}

export async function createWaitlistEntryAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const preferredWeekdays = formData.getAll("preferredWeekdays").map(Number).filter(Number.isInteger);
  values.preferredWeekdays = preferredWeekdays.join(",");
  const parsed = entrySchema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, values };
  }
  try {
    await createWaitlistEntry(ctx, {
      ...parsed.data,
      preferredProviderId: parsed.data.preferredProviderId || null,
      preferredBranchId: parsed.data.preferredBranchId || null,
      appointmentTypeId: parsed.data.appointmentTypeId || null,
      preferredWeekdays,
      expiresOn: parsed.data.expiresOn || null,
      note: parsed.data.note.trim() || null,
    });
  } catch (error) {
    return fail(error, values);
  }
  refresh();
  return { ok: true };
}

export async function withdrawWaitlistEntryAction(id: string): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    await withdrawWaitlistEntry(ctx, id);
  } catch (error) {
    return fail(error);
  }
  refresh();
  return { ok: true };
}

const offerSchema = z.object({
  entryId: z.uuid("required"),
  slotId: z.uuid("required"),
  channel: z.enum(["whatsapp", "sms"]),
  expiresInHours: z.coerce.number().int().min(1, "invalidOfferExpiry").max(72, "invalidOfferExpiry"),
});

export async function createWaitlistOfferAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  const values = formValues(formData);
  const parsed = offerSchema.safeParse(values);
  if (!parsed.success) return { error: `waitlist.errors.${parsed.error.issues[0]?.message ?? "matchUnavailable"}`, values };
  try {
    const token = await createWaitlistOffer(ctx, parsed.data);
    refresh();
    return { ok: true, data: { token, channel: parsed.data.channel } };
  } catch (error) {
    return fail(error, values);
  }
}

export async function acceptWaitlistOfferAction(token: string): Promise<ActionState> {
  try {
    await acceptWaitlistOffer(token);
  } catch (error) {
    return fail(error);
  }
  revalidatePath(`/waitlist/${token}`);
  revalidatePath("/agenda/waitlist");
  revalidatePath("/agenda");
  return { ok: true };
}
