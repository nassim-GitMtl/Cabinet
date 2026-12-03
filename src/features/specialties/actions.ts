"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { type ActionState } from "@/lib/action-state";
import { isPracticeSpecialty } from "@/lib/practice-specialties";
import { requireClinicContext } from "@/server/auth/context";
import { SPECIALTY_COOKIE } from "@/server/specialties";

/** Selects the specialty workspace on this device; it never grants a specialty the member was not assigned. */
export async function chooseSpecialtyAction(value: string): Promise<ActionState> {
  const ctx = await requireClinicContext();
  if (!isPracticeSpecialty(value) || !ctx.practiceSpecialties.includes(value)) return { error: "forbidden" };
  (await cookies()).set(SPECIALTY_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
