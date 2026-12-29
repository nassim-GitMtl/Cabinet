import "server-only";

import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { can, type ClinicContext } from "@/server/auth/context";
import { dentalContributions } from "./dental/contributions";
import { generalMedicineContributions } from "./general_medicine/contributions";
import type { SpecialtyManifest, VisitContext } from "./types";

/** Runtime contributions of implemented modules (manifests alone live in registry.ts). The core reads modules only here. */
const CONTRIBUTIONS = [dentalContributions, generalMedicineContributions] as const;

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

/** Sidebar links to the pages of the active specialty module that this person may open. */
export async function specialtyPages(ctx: ClinicContext) {
  const entries = enabled(ctx);
  if (!entries.length) return [];
  const t = await getTranslations();
  return entries.flatMap((entry) => {
    const manifest: SpecialtyManifest = entry.manifest;
    return manifest.navigation.flatMap((item) => item.surface === "page" && item.href && can(ctx, item.permission) ? [{
      key: `${manifest.key}.${item.key}`,
      href: item.href,
      label: t(`${manifest.translationNamespace}.nav.${item.key}` as never),
      icon: item.icon ?? "stethoscope" as const,
    }] : []);
  });
}

export async function patientSpecialtyExtensions(
  ctx: ClinicContext,
  patientId: string,
  options: { canWrite: boolean; today: string },
) {
  const groups = await Promise.all(enabled(ctx).map((entry) => entry.patientExtensions(ctx, patientId, options)));
  return groups.flat();
}

/** Sections of the active specialty module on the clinic dashboard, in manifest order. */
export async function specialtyDashboardSections(ctx: ClinicContext, today: string): Promise<{ key: string; node: ReactNode }[]> {
  const groups = await Promise.all(enabled(ctx).map((entry) => {
    const manifest: SpecialtyManifest = entry.manifest;
    return manifest.dashboard.some((item) => can(ctx, item.permission)) ? entry.dashboardSections(ctx, today) : [];
  }));
  return groups.flat();
}

/** Sections of the active specialty module in the visit screen, for today's visit of the patient. */
export async function visitSpecialtyContributions(ctx: ClinicContext, visit: VisitContext) {
  const groups = await Promise.all(enabled(ctx).map((entry) => entry.visitContributions(ctx, visit)));
  return groups.flat();
}
