import "server-only";
import { sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import { sendOperatorEmail } from "@/server/mail";

export type TrialExtensionStatus = "pending" | "approved" | "declined";
export type ClinicTrialExtensionRequest = {
  id: string;
  note: string | null;
  status: TrialExtensionStatus;
  requestedAt: Date;
  decidedAt: Date | null;
  extensionDays: number | null;
};

export class TrialExtensionError extends Error {
  constructor(public readonly code: "noteTooLong" | "notOnTrial") { super(code); }
}

/** Latest commercial extension request for the active clinic. No patient or clinical data crosses this boundary. */
export async function getClinicTrialExtensionRequest(ctx: ClinicContext): Promise<ClinicTrialExtensionRequest | null> {
  requirePermission(ctx, "trial.extension.request");
  return tenantTx(ctx, async (tx) => {
    const [row] = await tx.execute<{
      id: string; note: string | null; status: TrialExtensionStatus; requested_at: Date; decided_at: Date | null; extension_days: number | null;
    }>(sql`select * from app_private.clinic_latest_trial_extension_request()`);
    return row ? {
      id: row.id, note: row.note, status: row.status, requestedAt: new Date(row.requested_at),
      decidedAt: row.decided_at ? new Date(row.decided_at) : null,
      extensionDays: row.extension_days === null ? null : Number(row.extension_days),
    } : null;
  });
}

const DECISION_SHOWN_MS = 14 * 86_400_000;

/** What the trial banner shows: a pending request, or a decision from the last two weeks (then "Request more time" again). */
export async function bannerTrialExtensionRequest(ctx: ClinicContext, now = new Date()): Promise<ClinicTrialExtensionRequest | null> {
  const latest = await getClinicTrialExtensionRequest(ctx);
  return latest && (!latest.decidedAt || now.getTime() - latest.decidedAt.getTime() < DECISION_SHOWN_MS) ? latest : null;
}

/** Idempotent while one request is pending; the optional note is commercial only and capped at 1,000 characters. */
export async function requestTrialExtension(ctx: ClinicContext, note: string | null): Promise<{ id: string; created: boolean }> {
  requirePermission(ctx, "trial.extension.request");
  const normalized = note?.trim() || null;
  if ((normalized?.length ?? 0) > 1000) throw new TrialExtensionError("noteTooLong");
  if (!ctx.trial.onTrial) throw new TrialExtensionError("notOnTrial");
  const result = await tenantTx(ctx, async (tx) => {
    const [row] = await tx.execute<{ request_id: string; created: boolean }>(
      sql`select * from app_private.clinic_request_trial_extension(${normalized})`,
    );
    if (!row?.request_id) throw new TrialExtensionError("notOnTrial");
    if (row.created) {
      await audit(tx, {
        organizationId: ctx.organizationId, actorType: "staff", actorUserId: ctx.userId,
        action: "trial.extension.requested", entityType: "trial_extension_request", entityId: row.request_id,
        metadata: { hasNote: normalized !== null },
      });
    }
    return { id: row.request_id, created: row.created };
  });
  if (result.created) {
    // Best effort, after the commit: the request is in the console inbox whatever happens to the email.
    await sendOperatorEmail(
      `Demande de prolongation d'essai : ${ctx.organization.name}`,
      [`Cabinet : ${ctx.organization.name}`, `Propriétaire : ${ctx.displayName}`, `Email : ${ctx.user.email}`,
        `Fin d'essai actuelle : ${ctx.trial.endsAt?.toISOString().slice(0, 10) ?? "-"}`, "", normalized ?? "", "",
        "Voir /platform pour accorder ou refuser."].join("\n"),
    ).catch(() => false);
  }
  return result;
}
