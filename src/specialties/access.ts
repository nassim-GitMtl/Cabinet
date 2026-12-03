import type { PracticeSpecialty } from "@/lib/practice-specialties";
import { ForbiddenError, requirePermission, type ClinicContext } from "@/server/auth/context";
import { moduleEnabled } from "@/server/authz/modules";
import type { Permission } from "@/server/authz/permissions";
import { getSpecialtyManifest } from "./registry";

export function hasSpecialty(ctx: ClinicContext, specialty: PracticeSpecialty): boolean {
  return ctx.organization.practiceSpecialties.includes(specialty) && ctx.practiceSpecialties.includes(specialty);
}

/** A specialty service must pass both the commercial-module and staff-permission layers before touching tenant data. */
export function requireSpecialtyPermission(
  ctx: ClinicContext,
  specialty: PracticeSpecialty,
  permission: Permission,
): void {
  const manifest = getSpecialtyManifest(specialty);
  if (!manifest || !hasSpecialty(ctx, specialty) || !moduleEnabled(ctx.organization.enabledModules, manifest.billableModuleKey)) {
    throw new ForbiddenError(permission);
  }
  requirePermission(ctx, permission);
}
