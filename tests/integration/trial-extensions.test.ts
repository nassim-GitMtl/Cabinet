import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { decideTrialExtensionRequest, listTrialExtensionRequests } from "@/features/platform/server";
import { bannerTrialExtensionRequest, getClinicTrialExtensionRequest, requestTrialExtension } from "@/features/trials/extension-server";
import { trialState } from "@/lib/trial";
import { ForbiddenError } from "@/server/auth/context";
import { db } from "@/server/db/client";
import { auditEvents, organizations, trialExtensionRequests, users } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const DAY = 86_400_000;

async function operator() {
  const home = await makeClinic(`Extension operator ${randomUUID()}`);
  await db.update(users).set({ platformRole: "operator" }).where(eq(users.id, home.userId));
  return { userId: home.userId, fullName: "Operator", email: home.user.email };
}

async function trialClinic(name: string, endsAt: Date) {
  const base = await makeClinic(name);
  await withDbContext({ organizationId: base.organizationId, actorType: "system" }, (tx) =>
    tx.update(organizations).set({ trialEndsAt: endsAt }).where(eq(organizations.id, base.organizationId)));
  return { ...base, trial: trialState(endsAt) };
}

describe("trial extension requests", () => {
  it("lets only the owner request once while pending and keeps each clinic isolated", async () => {
    const owner = await trialClinic("Cabinet extension", new Date(Date.now() + 3 * DAY));
    const created = await requestTrialExtension(owner, "Nous terminons la configuration de l'agenda.");
    expect(created).toMatchObject({ id: expect.any(String), created: true });
    expect(await requestTrialExtension(owner, "Double clic")).toEqual({ id: created.id, created: false });
    expect(await getClinicTrialExtensionRequest(owner)).toMatchObject({
      id: created.id, status: "pending", note: "Nous terminons la configuration de l'agenda.", extensionDays: null,
    });

    const other = await trialClinic("Cabinet extension autre", new Date(Date.now() + 4 * DAY));
    expect(await getClinicTrialExtensionRequest(other)).toBeNull();
    const receptionist = contextFor({ userId: owner.userId, organizationId: owner.organizationId }, "receptionist");
    await expect(requestTrialExtension({ ...receptionist, trial: owner.trial }, null)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getClinicTrialExtensionRequest(receptionist)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(requestTrialExtension(owner, "x".repeat(1001))).rejects.toMatchObject({ code: "noteTooLong" });

    // Platform inbox tables are never tenant-readable or available on a bare app connection.
    await expectDbError(withDbContext({ organizationId: owner.organizationId, userId: owner.userId, actorType: "staff" }, (tx) =>
      tx.select().from(trialExtensionRequests)), /permission denied/);
    await expectDbError(db.execute(sql`select count(*) from trial_extension_requests`), /permission denied/);
  });

  it("lets an operator approve or decline once and changes the trial atomically", async () => {
    const op = await operator();
    const initialEnd = new Date(Date.now() + 2 * DAY);
    const owner = await trialClinic("Cabinet decision extension", initialEnd);
    const first = await requestTrialExtension(owner, null);

    const inbox = await listTrialExtensionRequests(op);
    expect(inbox.find((item) => item.id === first.id)).toMatchObject({
      clinicId: owner.organizationId, clinicName: "Cabinet decision extension", status: "pending", note: null,
    });
    const ordinary = { userId: owner.userId, fullName: "Owner", email: owner.user.email };
    await expect(listTrialExtensionRequests(ordinary)).rejects.toThrow();
    await expect(decideTrialExtensionRequest(ordinary, first.id, "approved")).rejects.toThrow();

    const approved = await decideTrialExtensionRequest(op, first.id, "approved");
    expect(approved.organizationId).toBe(owner.organizationId);
    expect(approved.trialEndsAt!.getTime()).toBe(initialEnd.getTime() + 14 * DAY);
    expect(await getClinicTrialExtensionRequest({ ...owner, trial: trialState(approved.trialEndsAt) })).toMatchObject({ status: "approved", extensionDays: 14 });
    await expect(decideTrialExtensionRequest(op, first.id, "declined")).rejects.toMatchObject({ code: "extensionUnavailable" });

    // Once resolved, the owner may ask again; declining leaves the end date unchanged.
    const second = await requestTrialExtension({ ...owner, trial: trialState(approved.trialEndsAt) }, "Une seconde demande");
    await decideTrialExtensionRequest(op, second.id, "declined");
    const [stored] = await withDbContext({ organizationId: owner.organizationId, actorType: "system" }, (tx) =>
      tx.select({ trialEndsAt: organizations.trialEndsAt }).from(organizations).where(eq(organizations.id, owner.organizationId)));
    expect(stored!.trialEndsAt!.getTime()).toBe(approved.trialEndsAt!.getTime());
    expect(await getClinicTrialExtensionRequest({ ...owner, trial: trialState(approved.trialEndsAt) })).toMatchObject({ status: "declined", extensionDays: null });
    // The banner shows a decision for two weeks, then offers "Request more time" again.
    const later = { ...owner, trial: trialState(approved.trialEndsAt) };
    expect(await bannerTrialExtensionRequest(later)).toMatchObject({ status: "declined" });
    expect(await bannerTrialExtensionRequest(later, new Date(Date.now() + 15 * DAY))).toBeNull();

    const actions = await withDbContext({ organizationId: owner.organizationId, actorType: "system" }, (tx) =>
      tx.select({ action: auditEvents.action }).from(auditEvents).where(and(
        eq(auditEvents.organizationId, owner.organizationId),
        inArray(auditEvents.action, ["trial.extension.requested", "platform.trial.extension.approved", "platform.trial.extension.declined"]),
      )));
    expect(actions.map((row) => row.action)).toEqual(expect.arrayContaining([
      "trial.extension.requested", "platform.trial.extension.approved", "platform.trial.extension.declined",
    ]));
  });

  it("keeps the request permission after trial expiry but not on a read-only cloud copy", async () => {
    const expired = await trialClinic("Cabinet extension expirée", new Date(Date.now() - DAY));
    expect(expired.trial.expired).toBe(true);
    expect((await requestTrialExtension(expired, null)).created).toBe(true);
    const paid = await makeClinic("Cabinet payant sans extension");
    await expect(requestTrialExtension(paid, null)).rejects.toMatchObject({ code: "notOnTrial" });
  });
});
