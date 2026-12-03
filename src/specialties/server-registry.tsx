import "server-only";

import type { ReactNode } from "react";
import { can, type ClinicContext } from "@/server/auth/context";
import { dentalContributions } from "./dental/contributions";

/** Runtime contributions of implemented modules (manifests alone live in registry.ts). The core reads modules only here. */
const CONTRIBUTIONS = [dentalContributions] as const;

function enabled(ctx: ClinicContext) {
  return CONTRIBUTIONS.filter(({ manifest }) =>
    ctx.activeSpecialty === manifest.key && ctx.practiceSpecialties.includes(manifest.key) && can(ctx, manifest.permissions.read),
  );
}

/** Shell tools are interleaved as server-rendered slots; the shared client shell never imports a specialty. */
export function specialtyShellTools(ctx: ClinicContext): { desktop: ReactNode[]; mobile: ReactNode[] } {
  const tools = enabled(ctx).flatMap((entry) =>
    entry.manifest.navigation.some((item) => item.surface === "shell_tool") ? [entry.shellTools()] : [],
  );
  return {
    desktop: tools.map((tool) => tool.desktop),
    mobile: tools.map((tool) => tool.mobile),
  };
}

export async function patientSpecialtyExtensions(
  ctx: ClinicContext,
  patientId: string,
  options: { canWrite: boolean; today: string },
) {
  const groups = await Promise.all(enabled(ctx).map((entry) => entry.patientExtensions(ctx, patientId, options)));
  return groups.flat();
}

export async function visitSpecialtyContributions(ctx: ClinicContext, patientId: string) {
  const groups = await Promise.all(enabled(ctx).map((entry) => entry.visitContributions(ctx, patientId)));
  return groups.flat();
}
