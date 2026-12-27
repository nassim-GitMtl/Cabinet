"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { ForbiddenError, requireClinicContext } from "@/server/auth/context";
import { closeVisit, VisitClosingError } from "./server";

export async function closeVisitAction(patientId: string, appointmentId: string, attested: boolean): Promise<ActionState> {
  const ctx = await requireClinicContext();
  try {
    await closeVisit(ctx, patientId, appointmentId, attested);
  } catch (e) {
    if (e instanceof ForbiddenError) return { error: "forbidden" };
    if (e instanceof VisitClosingError) return { error: `visitCockpit.closing.errors.${e.code}` };
    throw e;
  }
  revalidatePath(`/patients/${patientId}/visit`);
  revalidatePath(`/patients/${patientId}`);
  return { ok: true };
}
