"use server";
import { revalidatePath } from "next/cache";
import { requireClinicContext } from "@/server/auth/context";
import { markWhatsAppReplyHandled } from "./server";

export async function handleWhatsAppReplyAction(id: string) {
  const ctx = await requireClinicContext();
  await markWhatsAppReplyHandled(ctx, id);
  revalidatePath("/follow-ups/replies");
}
