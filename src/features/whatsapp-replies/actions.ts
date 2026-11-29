"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { fieldErrorsOf, formValues, type ActionState } from "@/lib/action-state";
import { requireClinicContext } from "@/server/auth/context";
import { markWhatsAppReplyHandled, sendStaffWhatsAppReply, WhatsAppReplyError } from "./server";

export async function handleWhatsAppReplyAction(id: string) {
  const ctx = await requireClinicContext();
  await markWhatsAppReplyHandled(ctx, id);
  revalidatePath("/follow-ups/replies");
}

const replySchema = z.object({
  replyId: z.string().uuid("notFound"),
  body: z.string().trim().min(1, "required").max(2000, "whatsappReplies.errors.tooLong"),
});

export async function sendStaffWhatsAppReplyAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const values = formValues(formData);
  const parsed = replySchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error), values };
  const ctx = await requireClinicContext();
  try {
    await sendStaffWhatsAppReply(ctx, parsed.data);
  } catch (error) {
    if (error instanceof WhatsAppReplyError) return { error: `whatsappReplies.errors.${error.code}`, values };
    throw error;
  }
  revalidatePath("/follow-ups/replies");
  revalidatePath("/settings/activity");
  return { ok: true };
}
