import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { isClinicSource, normalizeReferralCode, type ClinicSource } from "@/lib/clinic-acquisition";
import { DEFAULT_TRIAL_DAYS } from "@/lib/trial";
import { normalizePhone } from "@/lib/phone";
import { audit } from "@/server/audit";
import { consumeAuthRateLimit } from "@/server/auth/rate-limit";
import { BILLABLE_MODULES } from "@/server/authz/modules";
import { db } from "@/server/db/client";
import { staffPasswordResets } from "@/server/db/schema";
import { sendOperatorEmail } from "@/server/mail";
import { registerClinic } from "@/server/services/onboarding";
import { parsePracticeSpecialties, type PracticeSpecialty } from "@/lib/practice-specialties";

/**
 * Public "try it free" requests. They are platform data, not clinic data: written only through
 * app_private.submit_trial_request_v2 and read only by the platform operator (see src/features/platform/server.ts).
 */
export type TrialRequestInput = {
  clinicName: string; contactName: string; phone: string; email: string; city: string | null;
  practitioners: number | null; message: string | null; locale: "fr" | "en" | "ar";
  /** Specialties practised (at least one, docs/SPECIALTIES.md). */
  practiceSpecialties: PracticeSpecialty[];
  /** "How did you hear about us?" (required) and its free text for "other". */
  source: ClinicSource | null; sourceDetail: string | null;
  /** From a referral link (/essai?ref=CODE); an unknown code is ignored, never an error. */
  referralCode: string | null;
};

export class TrialRequestError extends Error {
  constructor(public readonly code: "tooMany" | "invalid", public readonly fields: Record<string, string> = {}) { super(code); }
}

export type TrialRequestSubmission = { id: string; activationToken: string | null };

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const AUTO_TRIAL_MODULES = ["core", ...BILLABLE_MODULES.filter((module) => module !== "whatsapp_reminders" && module !== "laboratory")];

/**
 * Creates a trial only when a platform operator explicitly enabled the singleton switch. The public form never chooses
 * modules, duration or actor identity. Any failure leaves the already-saved request in the manual operator inbox.
 */
async function autoProvisionTrial(requestId: string, input: TrialRequestInput, now = new Date()): Promise<string | null> {
  const [authorization] = await db.execute<{ authorized_by_user_id: string | null }>(
    sql`select app_private.auto_trial_authorizer() as authorized_by_user_id`,
  );
  const operatorId = authorization?.authorized_by_user_id;
  if (!operatorId) return null;

  const trialEndsAt = new Date(now.getTime() + DEFAULT_TRIAL_DAYS * 86_400_000);
  let activationToken = "";
  await registerClinic({
    clinicName: input.clinicName,
    kind: input.practitioners && input.practitioners > 1 ? "group" : "solo",
    ownerFullName: input.contactName,
    email: input.email,
    password: randomBytes(32).toString("base64url"),
    ownerIsDentist: true,
    locale: input.locale,
    practiceSpecialties: input.practiceSpecialties,
    enabledModules: AUTO_TRIAL_MODULES,
    createdByPlatformUserId: operatorId,
    trialEndsAt,
  }, db, async (tx, created) => {
    activationToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now.getTime() + 7 * 86_400_000);
    await tx.execute(sql`select set_config('app.user_id', ${operatorId}, true), set_config('app.actor_type', 'system', true)`);
    await tx.insert(staffPasswordResets).values({
      userId: created.userId,
      tokenHash: hash(activationToken),
      channel: "server_command",
      issuedByUserId: operatorId,
      expiresAt,
    });
    await audit(tx, {
      organizationId: created.organizationId,
      actorType: "platform",
      actorUserId: operatorId,
      action: "platform.trial.started",
      entityType: "organization",
      entityId: created.organizationId,
      metadata: { days: DEFAULT_TRIAL_DAYS, trialEndsAt: trialEndsAt.toISOString(), automatic: true },
    });
    const [updated] = await tx.execute<{ found: boolean }>(
      sql`select app_private.platform_update_trial_request(${requestId}::uuid, 'converted', ${created.organizationId}::uuid) as found`,
    );
    if (!updated?.found) throw new Error("trial request disappeared during automatic provisioning");
  });
  return activationToken;
}

/** Field errors keyed like the form (message keys under trial.errors). Empty = valid. */
export function trialRequestErrors(input: TrialRequestInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const len = (v: string | null | undefined) => (v ?? "").trim().length;
  if (len(input.clinicName) < 2 || len(input.clinicName) > 160) errors.clinicName = "required";
  if (len(input.contactName) < 2 || len(input.contactName) > 120) errors.contactName = "required";
  if (!normalizePhone(input.phone, "DZ")) errors.phone = "invalidPhone";
  if (!/^\S+@\S+\.\S+$/.test(input.email.trim()) || len(input.email) > 200) errors.email = "invalidEmail";
  if (len(input.city) > 120) errors.city = "tooLong";
  if (input.practitioners !== null && (!Number.isInteger(input.practitioners) || input.practitioners < 1 || input.practitioners > 100)) errors.practitioners = "invalidQuantity";
  if (len(input.message) > 1000) errors.message = "tooLong";
  if (!isClinicSource(input.source)) errors.source = "required";
  if (!parsePracticeSpecialties(input.practiceSpecialties).length) errors.practiceSpecialties = "specialtyRequired";
  if (len(input.sourceDetail) > 120) errors.sourceDetail = "tooLong";
  return errors;
}

export async function submitTrialRequest(input: TrialRequestInput, ipAddress: string | null): Promise<TrialRequestSubmission> {
  const fields = trialRequestErrors(input);
  if (Object.keys(fields).length) throw new TrialRequestError("invalid", fields);
  const rate = await consumeAuthRateLimit("trial_request", ipAddress);
  if (!rate.allowed) throw new TrialRequestError("tooMany");
  const phone = normalizePhone(input.phone, "DZ")!;
  const detail = input.source === "other" ? input.sourceDetail?.trim() || "" : "";
  const specialties = parsePracticeSpecialties(input.practiceSpecialties);
  const specialtyArray = sql`ARRAY[${sql.join(specialties.map((value) => sql`${value}`), sql`, `)}]::text[]`;
  const rows = await db.execute<{ id: string }>(sql`select app_private.submit_trial_request_v3(
    ${input.clinicName}, ${input.contactName}, ${phone}, ${input.email}, ${input.city ?? ""}, ${input.practitioners}::int,
    ${input.message ?? ""}, ${input.locale}, ${input.source}, ${detail}, ${normalizeReferralCode(input.referralCode)}, ${specialtyArray}) as id`);
  const id = rows[0]!.id;
  let activationToken: string | null = null;
  let automaticFailed = false;
  try {
    activationToken = await autoProvisionTrial(id, input);
  } catch (error) {
    if (process.env.NODE_ENV === "test") throw error;
    // Safe fallback: the request is already durable and remains "new" for manual review in /platform.
    automaticFailed = true;
  }
  // Best effort: the request is saved whatever happens to the email.
  await sendOperatorEmail(
    `Demande d'essai : ${input.clinicName.trim()}`,
    [`Cabinet : ${input.clinicName.trim()}`, `Contact : ${input.contactName.trim()}`, `Téléphone : ${phone}`, `Email : ${input.email.trim()}`,
      `Ville : ${input.city?.trim() || "-"}`, `Praticiens : ${input.practitioners ?? "-"}`, `Spécialités : ${specialties.join(", ")}`,
      `Source : ${input.source}${detail ? ` (${detail})` : ""}${normalizeReferralCode(input.referralCode) ? ` · code ${normalizeReferralCode(input.referralCode)}` : ""}`,
      "", input.message?.trim() || "", "",
      activationToken
        ? "Cabinet d'essai créé automatiquement ; la personne a reçu son lien d'activation dans la page de confirmation."
        : automaticFailed
          ? "La création automatique a échoué ; voir /platform pour traiter la demande manuellement."
          : "Voir /platform pour créer le cabinet d'essai."].join("\n"),
  ).catch(() => false);
  return { id, activationToken };
}
