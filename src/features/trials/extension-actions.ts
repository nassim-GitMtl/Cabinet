"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { requireClinicContext } from "@/server/auth/context";
import { requestTrialExtension, TrialExtensionError } from "./extension-server";

export async function requestTrialExtensionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    await requestTrialExtension(ctx, String(formData.get("note") ?? "") || null);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof TrialExtensionError) return { error: `trial.extension.errors.${error.code}` };
    throw error;
  }
}
