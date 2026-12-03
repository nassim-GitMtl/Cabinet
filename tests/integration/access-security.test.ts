import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { acceptStaffInvitation, getStaffInvitation } from "@/features/access/invitation";
import { createRole, createStaffInvitation, getAccessSettings, updateMembership } from "@/features/access/server";
import { ForbiddenError } from "@/server/auth/context";
import { createMfaChallenge, beginMfaEnrollment, confirmMfaEnrollment, verifyMfaChallenge } from "@/server/auth/mfa";
import { listUserSessions, revokeUserSession } from "@/server/auth/session";
import { totpCode } from "@/server/auth/totp";
import { membershipRoles, memberships, organizations, roles, sessions, staffInvitations, users } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { authenticate } from "@/server/services/auth";
import type { PracticeSpecialty } from "@/lib/practice-specialties";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

describe("staff access and account security", () => {
  it("invites a new staff member into one tenant with an assigned custom role", async () => {
    const owner = await makeClinic("Cabinet Access A");
    const roleId = await createRole(owner, { name: "Accueil limité", permissions: ["patient.read", "appointment.read"] });
    const email = `staff-${randomUUID()}@example.test`;
    const invite = await createStaffInvitation(owner, { email, fullName: "Nora Staff", roleId, title: null, isProvider: false, practiceSpecialties: ["dentistry"] });
    expect(await getStaffInvitation(invite.token)).toMatchObject({ email, organizationName: "Cabinet Access A", existingUser: false });
    const accepted = await acceptStaffInvitation(invite.token, "staff-secure-password");
    expect(await getStaffInvitation(invite.token)).toBeNull();
    expect(await authenticate(email, "staff-secure-password", null)).toMatchObject({ ok: true, userId: accepted.userId });
    const access = await getAccessSettings(owner);
    expect(access.staff.find((member) => member.userId === accepted.userId)).toMatchObject({ roleId, status: "active", practiceSpecialties: ["dentistry"] });

    const other = await makeClinic("Cabinet Access B");
    const hidden = await withDbContext({ organizationId: other.organizationId, userId: other.userId, actorType: "staff" }, (tx) => tx.select().from(staffInvitations).where(eq(staffInvitations.email, email)));
    expect(hidden).toEqual([]);
  });

  it("enforces role permissions, protects owners, and revokes sessions on deactivation", async () => {
    const owner = await makeClinic("Cabinet Access C");
    const roleId = await createRole(owner, { name: "Temporaire", permissions: ["catalog.read"] });
    const email = `temp-${randomUUID()}@example.test`;
    const invite = await createStaffInvitation(owner, { email, fullName: "Temp User", roleId, title: null, isProvider: false, practiceSpecialties: ["dentistry"] });
    const accepted = await acceptStaffInvitation(invite.token, "temporary-password");
    const [membership] = await withDbContext({ organizationId: owner.organizationId, userId: owner.userId, actorType: "staff" }, (tx) => tx.select().from(memberships).where(eq(memberships.userId, accepted.userId)));
    await withDbContext({ organizationId: owner.organizationId, userId: owner.userId, actorType: "staff" }, (tx) => tx.insert(sessions).values({ id: `test-${randomUUID()}`, userId: accepted.userId, activeOrganizationId: owner.organizationId, expiresAt: new Date(Date.now() + 60_000) }));
    await updateMembership(owner, membership!.id, [roleId], "deactivated");
    expect(await listUserSessions(accepted.userId)).toEqual([]);
    const ownerMembership = (await withDbContext({ organizationId: owner.organizationId, userId: owner.userId, actorType: "staff" }, (tx) => tx.select({ id: memberships.id }).from(memberships).innerJoin(roles, eq(roles.id, memberships.roleId)).where(eq(roles.key, "owner"))))[0]!;
    await expect(updateMembership(owner, ownerMembership.id, [roleId], "deactivated")).rejects.toMatchObject({ code: "ownerProtected" });
    await expect(createRole(contextFor(owner, "tech_admin"), { name: "Forbidden", permissions: [] })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("combines several roles for one member without an active-role switch", async () => {
    const owner = await makeClinic("Cabinet Access Roles");
    const patientRoleId = await createRole(owner, { name: "Dossiers", permissions: ["patient.read"] });
    const agendaRoleId = await createRole(owner, { name: "Agenda", permissions: ["appointment.read", "appointment.manage"] });
    const email = `multi-${randomUUID()}@example.test`;
    const invite = await createStaffInvitation(owner, { email, fullName: "Lina Multi", roleId: patientRoleId, title: null, isProvider: false, practiceSpecialties: ["dentistry"] });
    const accepted = await acceptStaffInvitation(invite.token, "multi-role-password");
    const before = await getAccessSettings(owner);
    const member = before.staff.find((row) => row.userId === accepted.userId)!;
    expect(member.roles.map((role) => role.id)).toEqual([patientRoleId]);

    await updateMembership(owner, member.id, [patientRoleId, agendaRoleId], "active");
    const after = await getAccessSettings(owner);
    const updated = after.staff.find((row) => row.id === member.id)!;
    expect(updated.roles.map((role) => role.id).sort()).toEqual([agendaRoleId, patientRoleId].sort());

    const assigned = await withDbContext({ organizationId: owner.organizationId, userId: owner.userId, actorType: "staff" }, (tx) =>
      tx.select({ roleId: membershipRoles.roleId }).from(membershipRoles).where(eq(membershipRoles.membershipId, member.id)));
    expect(assigned.map((role) => role.roleId).sort()).toEqual([agendaRoleId, patientRoleId].sort());

    const ownerRoleId = after.roles.find((role) => role.key === "owner")!.id;
    await expect(updateMembership(owner, member.id, [patientRoleId, ownerRoleId], "active")).rejects.toMatchObject({ code: "ownerProtected" });
  });

  it("assigns several clinic specialties, copies them on acceptance, and refuses another clinic's scope", async () => {
    const dentalOwner = await makeClinic("Cabinet Access Spécialités");
    await withDbContext({ organizationId: dentalOwner.organizationId, userId: dentalOwner.userId, actorType: "system" }, (tx) =>
      tx.update(organizations).set({ practiceSpecialties: ["dentistry", "general_medicine"] }).where(eq(organizations.id, dentalOwner.organizationId)));
    const owner = {
      ...dentalOwner,
      practiceSpecialties: ["dentistry", "general_medicine"] as PracticeSpecialty[],
      organization: { ...dentalOwner.organization, practiceSpecialties: ["dentistry", "general_medicine"] as PracticeSpecialty[] },
    };
    const roleId = await createRole(owner, { name: "Clinique mixte", permissions: ["patient.read", "dentistry.read"] });
    const email = `mixed-${randomUUID()}@example.test`;
    const invite = await createStaffInvitation(owner, {
      email, fullName: "Dr Lina Mixte", roleId, title: "Dr", isProvider: true,
      practiceSpecialties: ["dentistry", "general_medicine"],
    });
    const accepted = await acceptStaffInvitation(invite.token, "mixed-specialty-password");
    const access = await getAccessSettings(owner);
    const member = access.staff.find((row) => row.userId === accepted.userId)!;
    expect(member.practiceSpecialties).toEqual(["dentistry", "general_medicine"]);

    await updateMembership(owner, member.id, [roleId], "active", ["general_medicine"]);
    expect((await getAccessSettings(owner)).staff.find((row) => row.id === member.id)!.practiceSpecialties).toEqual(["general_medicine"]);
    await expect(createStaffInvitation(owner, {
      email: `outside-${randomUUID()}@example.test`, fullName: "Hors périmètre", roleId, title: null,
      isProvider: false, practiceSpecialties: ["pediatrics"],
    })).rejects.toMatchObject({ code: "specialtyUnavailable" });
    await expectDbError(withDbContext({ organizationId: owner.organizationId, userId: owner.userId, actorType: "staff" }, (tx) =>
      tx.update(memberships).set({ practiceSpecialties: ["pediatrics"] }).where(eq(memberships.id, member.id))), /staff specialty unavailable/);

    const other = await makeClinic("Cabinet Access Spécialités B");
    const otherRole = (await getAccessSettings(other)).roles.find((role) => role.key === "receptionist")!;
    await expect(updateMembership(other, member.id, [otherRole.id], "active", ["dentistry"]))
      .rejects.toMatchObject({ code: "memberUnavailable" });
  });

  it("keeps role assignments inside their clinic", async () => {
    const first = await makeClinic("Cabinet Access Tenant A");
    const second = await makeClinic("Cabinet Access Tenant B");
    const firstOwner = (await getAccessSettings(first)).staff.find((member) => member.userId === first.userId)!;
    const secondOwnerRole = (await getAccessSettings(second)).roles.find((role) => role.key === "owner")!;

    await expectDbError(withDbContext({ organizationId: first.organizationId, userId: first.userId, actorType: "staff" }, (tx) =>
      tx.insert(membershipRoles).values({
        organizationId: first.organizationId,
        membershipId: firstOwner.id,
        roleId: secondOwnerRole.id,
        assignedByUserId: first.userId,
      })), /foreign key|violates row-level security/);
  });

  it("enables TOTP, requires a short-lived challenge, and supports session revocation", async () => {
    const owner = await makeClinic("Cabinet Access D");
    const [account] = await withDbContext({ organizationId: owner.organizationId, userId: owner.userId, actorType: "staff" }, (tx) => tx.select({ email: users.email }).from(users).where(eq(users.id, owner.userId)));
    const enrollment = await beginMfaEnrollment(owner);
    const recovery = await confirmMfaEnrollment(owner, totpCode(enrollment.secret));
    expect(recovery).toHaveLength(8);
    expect(await authenticate(account!.email, "correct-horse-battery", null)).toMatchObject({ ok: true, mfaRequired: true });
    const challenge = await createMfaChallenge(owner.userId);
    expect(await verifyMfaChallenge(challenge, "000000", null)).toBeNull();
    expect(await verifyMfaChallenge(challenge, totpCode(enrollment.secret), null)).toBe(owner.userId);
    expect(await verifyMfaChallenge(challenge, totpCode(enrollment.secret), null)).toBeNull();

    const id = `session-${randomUUID()}`;
    await withDbContext({ organizationId: owner.organizationId, userId: owner.userId, actorType: "staff" }, (tx) => tx.insert(sessions).values({ id, userId: owner.userId, activeOrganizationId: owner.organizationId, expiresAt: new Date(Date.now() + 60_000) }));
    expect((await listUserSessions(owner.userId)).some((session) => session.id === id)).toBe(true);
    expect(await revokeUserSession(owner.userId, id)).toBe(true);
    expect((await listUserSessions(owner.userId)).some((session) => session.id === id)).toBe(false);
  });
});
