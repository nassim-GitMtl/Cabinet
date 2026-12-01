import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { FunnelSummary } from "@/features/platform/funnel";
import { convertPlatformClinicToPaid, getConversionFunnel, provisionPlatformClinic } from "@/features/platform/server";
import { submitTrialRequest, type TrialRequestInput } from "@/features/trials/server";
import { db } from "@/server/db/client";
import { auditEvents, users } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { expectDbError, makeClinic } from "../support/factories";

const DAY = 86_400_000;
const randomIp = () => `192.0.2.${Math.floor(Math.random() * 250) + 1}`;
const request = (source: TrialRequestInput["source"]): TrialRequestInput => ({
  clinicName: "Cabinet Entonnoir", contactName: "Dr Lina Entonnoir", phone: "0770 11 22 33", email: `funnel-${randomUUID()}@example.test`,
  city: "Blida", practitioners: 1, message: null, locale: "fr", source, sourceDetail: null, referralCode: null, practiceSpecialties: ["dentistry"],
});

async function operator() {
  const home = await makeClinic("Entonnoir Operateur");
  await db.update(users).set({ platformRole: "operator" }).where(eq(users.id, home.userId));
  return { userId: home.userId, fullName: "Operator", email: home.user.email };
}

/** Staff work on the given days back from now (0 = today). */
const workOn = (organizationId: string, userId: string, daysAgo: number[], action = "patient.created") =>
  withDbContext({ organizationId, actorType: "system" }, (tx) => tx.insert(auditEvents).values(daysAgo.map((d) => ({
    organizationId, actorType: "staff" as const, actorUserId: userId, action, occurredAt: new Date(Date.now() - d * DAY),
  }))));

const month = (funnel: FunnelSummary) => funnel.byMonth[0]!;
const source = (funnel: FunnelSummary, key: string) =>
  funnel.bySource.find((s) => s.source === key) ?? { requests: 0, created: 0, active: 0, paying: 0 };
const delta = (after: { requests: number; created: number; active: number; paying: number }, before: typeof after) => ({
  requests: after.requests - before.requests, created: after.created - before.created,
  active: after.active - before.active, paying: after.paying - before.paying,
});

describe("conversion funnel", () => {
  it("follows each request to a clinic, real staff activity and payment, by source", async () => {
    const op = await operator();
    const before = await getConversionFunnel(op);

    const { id: onTrialId } = await submitTrialRequest(request("event"), randomIp());
    const { id: paidId } = await submitTrialRequest(request("event"), randomIp());
    await submitTrialRequest(request("search"), randomIp());
    const provision = (requestId: string, trialDays: number | null) => provisionPlatformClinic(op, {
      clinicName: "Cabinet Entonnoir", kind: "solo", ownerFullName: "Dr Lina Entonnoir", email: `owner-${randomUUID()}@example.test`,
      ownerIsDentist: true, locale: "fr", practiceSpecialties: ["dentistry"], modules: ["billing"], trialDays, requestId,
    });
    const onTrial = await provision(onTrialId, 30);
    const paid = await provision(paidId, null);
    // Active: staff work on three different days. Two days of work plus sign-ins on other days is not enough.
    await workOn(onTrial.organizationId, onTrial.userId, [0, 1, 2]);
    await workOn(paid.organizationId, paid.userId, [0, 1]);
    await workOn(paid.organizationId, paid.userId, [3, 4], "auth.login.succeeded");

    // A clinic created without a request counts as "direct"; another operator's own clinic does not count.
    await operator();
    await makeClinic("Cabinet Direct Entonnoir");

    let after = await getConversionFunnel(op);
    expect(month(after).month).toBe(month(before).month);
    expect(delta(month(after), month(before))).toEqual({ requests: 3, created: 2, active: 1, paying: 1 });
    expect(delta(source(after, "event"), source(before, "event"))).toEqual({ requests: 2, created: 2, active: 1, paying: 1 });
    expect(delta(source(after, "search"), source(before, "search"))).toEqual({ requests: 1, created: 0, active: 0, paying: 0 });
    expect(delta(source(after, "direct"), source(before, "direct"))).toEqual({ requests: 0, created: 1, active: 0, paying: 1 });
    expect(after.bySource.at(-1)!.source).toBe("direct");
    expect(delta(after.total, before.total)).toEqual({ requests: 3, created: 2, active: 1, paying: 1 });

    // The trial clinic that starts paying moves to "paying".
    await convertPlatformClinicToPaid(op, onTrial.organizationId);
    after = await getConversionFunnel(op);
    expect(delta(source(after, "event"), source(before, "event"))).toEqual({ requests: 2, created: 2, active: 1, paying: 2 });
  });

  it("is for the platform operator only", async () => {
    const clinic = await makeClinic("Entonnoir Curieux");
    await expect(getConversionFunnel({ userId: clinic.userId, fullName: "Owner", email: clinic.user.email })).rejects.toThrow();
    await expectDbError(db.execute(sql`select * from app_private.platform_conversion_funnel(12, 3)`), /platform access denied/);
    const op = await operator();
    await expectDbError(withDbContext({ userId: op.userId, actorType: "staff" }, (tx) =>
      tx.execute(sql`select * from app_private.platform_conversion_funnel(0, 3)`)), /invalid funnel window/);
  });
});
