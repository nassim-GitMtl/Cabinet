import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Tx } from "../db/client";
import { normalizePracticeSpecialties, type PracticeSpecialty } from "@/lib/practice-specialties";
import { branches, membershipRoles, memberships, organizations, roles, type OrganizationSettings } from "../db/schema";
import { SITE_COOKIE } from "../sites";
import { SPECIALTY_COOKIE } from "../specialties";
import { withDbContext } from "../db/tenant";
import { hasPermission, type Permission } from "../authz/permissions";
import type { TrialState } from "@/lib/trial";
import { subscriptionState, type SubscriptionState } from "@/lib/subscription";
import { normalizeSubscriptionLimits, type SubscriptionLimits } from "@/lib/subscription-limits";
import { moduleEnabled, sessionPermissions, type ProductModule } from "../authz/modules";
import { nodeRole } from "../sync/node";
import { readSession, type SessionRecord } from "./session";
import { permissionsForSpecialties } from "@/specialties/registry";

export type ClinicContext = {
  sessionId: string;
  userId: string;
  user: SessionRecord["user"];
  organizationId: string;
  /** Site picked by the user (validated again by currentSiteId); null = the clinic's main site. */
  siteId: string | null;
  /** Active sites this member can work at, main first (one entry for a single-site clinic). */
  sites: Array<{ id: string; name: string }>;
  membershipId: string;
  displayName: string;
  roleKey: string;
  roleName: string;
  /** Every assigned role. Permissions are the union; no active-role switch exists. */
  roles: Array<{ key: string; name: string }>;
  /** Clinic specialties assigned to this member. They limit specialty-module permissions. */
  practiceSpecialties: PracticeSpecialty[];
  /** Specialty selected for module navigation on this device. */
  activeSpecialty: PracticeSpecialty;
  permissions: readonly string[];
  /**
   * True on the cloud copy of a clinic whose clinic computer is in charge: `permissions` then only holds view
   * keys (see readOnlyCopyPermissions) and every staff write is refused by the database.
   */
  readOnlyCopy: boolean;
  /** May pair/unpair the clinic computer (kept even on a read-only copy, so the owner can take control back). */
  canManageClinicComputer: boolean;
  /** Free trial. Once expired, `permissions` only holds view, report and export keys (see trialExpiredPermissions). */
  trial: TrialState;
  /** Commercial period and operator access decision. Expiry/suspension are read-only; revocation removes access. */
  subscription: SubscriptionState;
  organization: {
    id: string;
    name: string;
    defaultCurrency: string;
    defaultLocale: string;
    timezone: string;
    countryCode: string;
    verificationStatus: string;
    enabledModules: string[];
    /** Specialties practised (docs/SPECIALTIES.md); dental tools show only when it includes dentistry. */
    practiceSpecialties: PracticeSpecialty[];
    settings: OrganizationSettings;
    subscriptionStartsOn: string | null;
    subscriptionPaidUntil: string | null;
    subscriptionPlanVersionId: string | null;
    subscriptionLimits: SubscriptionLimits;
  };
};

export class ForbiddenError extends Error {
  constructor(public readonly permission: Permission) {
    super(`Missing permission: ${permission}`);
  }
}

/** Session only (no clinic). Cached per request. */
export const getSession = cache(readSession);

export async function requireSession(): Promise<SessionRecord> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/**
 * Resolves the active clinic for the signed-in user and verifies an ACTIVE
 * membership on every request (deactivation takes effect immediately).
 * Returns null if there is no valid active clinic.
 */
export const getClinicContext = cache(async (): Promise<ClinicContext | null> => {
  const session = await getSession();
  if (!session?.activeOrganizationId) return null;
  const orgId = session.activeOrganizationId;

  const row = await withDbContext(
    { organizationId: orgId, userId: session.userId, actorType: "staff" },
    async (tx) => {
      const rows = await tx
        .select({
          membershipId: memberships.id,
          displayName: memberships.displayName,
          roleKey: roles.key,
          roleName: roles.name,
          permissions: roles.permissions,
          branchIds: memberships.branchIds,
          practiceSpecialties: memberships.practiceSpecialties,
          org: organizations,
        })
        .from(memberships)
        .innerJoin(roles, eq(roles.id, memberships.roleId))
        .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
        .where(
          and(
            eq(memberships.organizationId, orgId),
            eq(memberships.userId, session.userId),
            eq(memberships.status, "active"),
          ),
        )
        .limit(1);
      if (!rows[0]) return undefined;
      const assignedRoles = await tx
        .select({ key: roles.key, name: roles.name, permissions: roles.permissions })
        .from(membershipRoles)
        .innerJoin(roles, eq(roles.id, membershipRoles.roleId))
        .where(eq(membershipRoles.membershipId, rows[0].membershipId))
        .orderBy(asc(roles.name));
      // The primary role first, then the other assigned roles; role keys are unique within a clinic.
      const allRoles = [
        { key: rows[0].roleKey, name: rows[0].roleName, permissions: rows[0].permissions },
        ...assignedRoles,
      ].filter((role, index, values) => values.findIndex((candidate) => candidate.key === role.key) === index);
      const sites = rows[0]
        ? await tx
          .select({ id: branches.id, name: branches.name })
          .from(branches)
          .where(and(eq(branches.isActive, true), rows[0].branchIds ? inArray(branches.id, rows[0].branchIds) : undefined))
          .orderBy(asc(branches.createdAt), asc(branches.id))
        : [];
      return {
        ...rows[0],
        sites,
        assignedRoles: allRoles,
        permissions: [...new Set(allRoles.flatMap((role) => role.permissions))],
      };
    },
  );
  if (!row || row.org.status === "suspended" || row.org.status === "closed") return null;
  const cookieStore = await cookies();
  const picked = cookieStore.get(SITE_COOKIE)?.value;
  const readOnlyCopy = row.org.dataHome === "clinic" && (await nodeRole()) === "cloud";

  const subscription = subscriptionState({
    access: row.org.subscriptionAccess,
    startsOn: row.org.subscriptionStartsOn,
    paidUntil: row.org.subscriptionPaidUntil,
    trialEndsAt: row.org.trialEndsAt,
    timeZone: row.org.timezone,
  });
  if (subscription.revoked) return null;
  const trial = subscription.trial;
  const organizationSpecialties = normalizePracticeSpecialties(row.org.practiceSpecialties);
  const assigned = normalizePracticeSpecialties(row.practiceSpecialties).filter((key) => organizationSpecialties.includes(key));
  // Owners always cover the clinic's complete scope; if an old or externally changed row has no remaining match,
  // fall back to the clinic scope so a specialty removal cannot lock the member out of the shared core.
  const practiceSpecialties = row.roleKey === "owner" || !assigned.length ? organizationSpecialties : assigned;
  const requestedSpecialty = cookieStore.get(SPECIALTY_COOKIE)?.value;
  const activeSpecialty = practiceSpecialties.find((key) => key === requestedSpecialty) ?? practiceSpecialties[0]!;
  // A specialty's permissions apply only while both the clinic and this member practise it (docs/SPECIALTIES.md).
  const permissions = permissionsForSpecialties(sessionPermissions({
    roleKey: row.roleKey, rolePermissions: row.permissions, enabledModules: row.org.enabledModules,
    readOnlyCopy, trialExpired: subscription.readOnly,
  }) as Permission[], practiceSpecialties);
  return {
    sessionId: session.sessionId,
    userId: session.userId,
    user: session.user,
    organizationId: orgId,
    membershipId: row.membershipId,
    siteId: row.sites.find((b) => b.id === picked)?.id ?? row.sites[0]?.id ?? null,
    sites: row.sites,
    displayName: row.displayName,
    roleKey: row.roleKey,
    roleName: row.roleName,
    roles: row.assignedRoles.map(({ key, name }) => ({ key, name })),
    practiceSpecialties,
    activeSpecialty,
    permissions,
    readOnlyCopy,
    canManageClinicComputer: hasPermission(row.permissions, "org.settings.manage"),
    trial,
    subscription,
    organization: {
      id: row.org.id,
      name: row.org.name,
      defaultCurrency: row.org.defaultCurrency,
      defaultLocale: row.org.defaultLocale,
      timezone: row.org.timezone,
      countryCode: row.org.countryCode,
      verificationStatus: row.org.verificationStatus,
      enabledModules: row.org.enabledModules,
      practiceSpecialties: organizationSpecialties,
      settings: row.org.settings,
      subscriptionStartsOn: row.org.subscriptionStartsOn,
      subscriptionPaidUntil: row.org.subscriptionPaidUntil,
      subscriptionPlanVersionId: row.org.subscriptionPlanVersionId,
      subscriptionLimits: normalizeSubscriptionLimits(row.org.subscriptionLimits),
    },
  };
});

export async function requireClinicContext(): Promise<ClinicContext> {
  const session = await requireSession();
  const ctx = await getClinicContext();
  if (!ctx) redirect(session.activeOrganizationId ? "/select-clinic?invalid=1" : "/select-clinic");
  return ctx;
}

export function can(ctx: ClinicContext, permission: Permission): boolean {
  return hasPermission(ctx.permissions, permission);
}

export function requirePermission(ctx: ClinicContext, permission: Permission): void {
  if (!can(ctx, permission)) throw new ForbiddenError(permission);
}

export function hasModule(ctx: ClinicContext, module: ProductModule): boolean {
  return moduleEnabled(ctx.organization.enabledModules, module);
}

export function requireModule(ctx: ClinicContext, module: ProductModule): void {
  if (!hasModule(ctx, module)) throw new ForbiddenError("org.modules.manage");
}

/** Tenant-scoped transaction for staff actions in the active clinic. */
export function tenantTx<T>(ctx: ClinicContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withDbContext(
    { organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" },
    fn,
  );
}
