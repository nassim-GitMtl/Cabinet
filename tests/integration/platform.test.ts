import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getStaffPasswordReset, resetStaffPassword } from "@/server/auth/password-reset";
import { verifyPassword } from "@/server/auth/password";
import { db } from "@/server/db/client";
import { organizations, subscriptionPlanVersions, users } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { createBookingLink } from "@/features/booking/server";
import { createPatient } from "@/features/patients/server";
import {
  addSubscriptionPlanVersion,
  assignSubscriptionPlan,
  createSubscriptionPlan,
  createPlatformOwnerPasswordReset,
  listPlatformClinics,
  listSubscriptionPlans,
  provisionPlatformClinic,
  setPlatformClinicModules,
  setSubscriptionPlanActive,
} from "@/features/platform/server";
import { createSite } from "@/features/sites/server";
import { expectDbError, makeClinic } from "../support/factories";

const patientInput = (firstName: string) => ({
  firstName, lastName: "Forfait", firstNameAr: null, lastNameAr: null, sex: undefined,
  birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
});

describe("platform operator clinic provisioning", () => {
  it("lists only platform metadata, provisions an owner activation link, and enforces modules", async () => {
    const operator = await makeClinic("Platform Operator Home");
    await db.update(users).set({ platformRole: "operator" }).where(eq(users.id, operator.userId));
    const ctx = { userId: operator.userId, fullName: "Operator", email: operator.user.email };

    const provisioned = await provisionPlatformClinic(ctx, {
      clinicName: "Clinic Commercial Modules",
      kind: "solo",
      ownerFullName: "New Owner",
      email: `commercial-${crypto.randomUUID()}@example.test`,
      ownerIsDentist: true,
      locale: "fr",
      practiceSpecialties: ["dentistry"],
      modules: ["billing", "online_booking"],
    });
    const reset = await getStaffPasswordReset(provisioned.token);
    expect(reset?.fullName).toBe("New Owner");

    const listed = await listPlatformClinics(ctx);
    const clinic = listed.find((row) => row.id === provisioned.organizationId)!;
    expect(clinic.ownerEmail).toContain("commercial-");
    expect(clinic.enabledModules).toEqual(["core", "online_booking", "billing"]);

    await setPlatformClinicModules(ctx, clinic.id, ["inventory"]);
    const [stored] = await withDbContext({ organizationId: clinic.id, actorType: "system" }, (tx) =>
      tx.select({ enabledModules: organizations.enabledModules }).from(organizations).where(eq(organizations.id, clinic.id)),
    );
    expect(stored!.enabledModules).toEqual(["core", "inventory"]);

    // A clinic run from its clinic computer: the online copy refuses staff writes, but not the operator's modules.
    await withDbContext({ organizationId: clinic.id, actorType: "system" }, (tx) =>
      tx.update(organizations).set({ dataHome: "clinic" }).where(eq(organizations.id, clinic.id)));
    await setPlatformClinicModules(ctx, clinic.id, ["billing", "reports"]);
    const [afterSync] = await withDbContext({ organizationId: clinic.id, actorType: "system" }, (tx) =>
      tx.select({ enabledModules: organizations.enabledModules }).from(organizations).where(eq(organizations.id, clinic.id)),
    );
    expect(afterSync!.enabledModules).toEqual(["core", "billing", "reports"]);
  });

  it("rejects a non-operator at the database boundary", async () => {
    const ordinary = await makeClinic("Ordinary Owner");
    const ctx = { userId: ordinary.userId, fullName: "Owner", email: ordinary.user.email };
    await expect(listPlatformClinics(ctx)).rejects.toThrow();
    await expect(provisionPlatformClinic(ctx, {
      clinicName: "Forbidden Clinic", kind: "solo", ownerFullName: "Owner", email: `forbidden-${crypto.randomUUID()}@example.test`,
      ownerIsDentist: true, locale: "fr", practiceSpecialties: ["dentistry"], modules: ["billing"],
    })).rejects.toMatchObject({ code: "clinicUnavailable" });
    await expect(listSubscriptionPlans(ctx)).rejects.toThrow();
    await expect(createPlatformOwnerPasswordReset(ctx, ordinary.organizationId, { resetMfa: false })).rejects.toMatchObject({ code: "clinicUnavailable" });
  });

  it("creates a one-time owner password link and revokes the previous one", async () => {
    const operator = await makeClinic("Password Operator Home");
    await db.update(users).set({ platformRole: "operator" }).where(eq(users.id, operator.userId));
    const platform = { userId: operator.userId, fullName: "Operator", email: operator.user.email };
    const target = await makeClinic("Owner Recovery Target");
    const [targetUser] = await db.select({ email: users.email }).from(users).where(eq(users.id, target.userId));

    const first = await createPlatformOwnerPasswordReset(platform, target.organizationId, { resetMfa: false });
    expect((await getStaffPasswordReset(first.token))?.email).toBe(targetUser!.email);
    const second = await createPlatformOwnerPasswordReset(platform, target.organizationId, { resetMfa: true });
    expect(await getStaffPasswordReset(first.token)).toBeNull();
    expect(await getStaffPasswordReset(second.token)).toMatchObject({ email: targetUser!.email, resetMfa: true, clinicName: null });
    await resetStaffPassword(second.token, "Owner-recovery-test-2026!");
    const [changed] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, target.userId));
    expect(await verifyPassword("Owner-recovery-test-2026!", changed!.passwordHash)).toBe(true);
    expect(await getStaffPasswordReset(second.token)).toBeNull();
  });

  it("versions commercial plans, assigns exact limits, and enforces them per clinic", async () => {
    const operator = await makeClinic("Plan Operator Home");
    await db.update(users).set({ platformRole: "operator" }).where(eq(users.id, operator.userId));
    const platform = { userId: operator.userId, fullName: "Operator", email: operator.user.email };
    const target = await makeClinic("Clinic Limited Plan");
    const unlimited = await makeClinic("Clinic Without Plan Limits");
    const code = `pro_${crypto.randomUUID().slice(0, 8)}`;

    await expect(createSubscriptionPlan(platform, `bad_${crypto.randomUUID().slice(0, 8)}`, {
      names: { fr: "Incohérent", en: "Inconsistent", ar: "غير متسق" },
      priceMinor: 100_000, currency: "DZD", billingPeriodMonths: 1, modules: ["billing"],
      limits: { sites: 2 }, reason: "Limite sans module multisite",
    })).rejects.toMatchObject({ code: "invalidPlan" });

    const created = await createSubscriptionPlan(platform, code, {
      names: { fr: "Pro clinique", en: "Clinic Pro", ar: "العيادة الاحترافية" },
      priceMinor: 1_500_000,
      currency: "DZD",
      billingPeriodMonths: 1,
      modules: ["multi_site", "online_booking", "billing"],
      limits: { patients: 1, staff: 1, sites: 1, bookingLinks: 1 },
      reason: "Création du forfait de test",
    });
    const version2 = await addSubscriptionPlanVersion(platform, created.id, {
      names: { fr: "Pro clinique 2027", en: "Clinic Pro 2027", ar: "العيادة الاحترافية 2027" },
      priceMinor: 1_700_000,
      currency: "DZD",
      billingPeriodMonths: 1,
      modules: ["multi_site", "online_booking", "billing", "reports"],
      limits: { patients: 1, staff: 1, sites: 1, bookingLinks: 1 },
      reason: "Tarif 2027",
    });
    expect(version2.version).toBe(2);
    expect((await listSubscriptionPlans(platform)).find((plan) => plan.id === created.id)).toMatchObject({
      code,
      version: 2,
      priceMinor: 1_700_000,
      limits: { patients: 1, staff: 1, sites: 1, bookingLinks: 1 },
    });

    await assignSubscriptionPlan(
      platform,
      target.organizationId,
      version2.id,
      { patients: 1, staff: 1, sites: 1, bookingLinks: 1 },
      "Forfait choisi par le cabinet",
    );
    const listed = (await listPlatformClinics(platform)).find((clinic) => clinic.id === target.organizationId)!;
    expect(listed.subscription).toMatchObject({
      plan: { versionId: version2.id, code },
      limits: { patients: 1, staff: 1, sites: 1, bookingLinks: 1 },
    });
    expect(listed.usage).toMatchObject({ patients: 0, staff: 1, sites: 1, bookingLinks: 0 });

    await createPatient(target, patientInput("Une"), { confirmNotDuplicate: true });
    await expectDbError(createPatient(target, patientInput("Deux"), { confirmNotDuplicate: true }), /subscription limit reached: patients/);
    await expectDbError(createSite(target, { name: "Deuxième site", address: null, wilaya: null, phone: null, email: null }), /subscription limit reached: sites/);
    await createBookingLink(target, "Site web");
    await expectDbError(createBookingLink(target, "Deuxième lien"), /subscription limit reached: bookingLinks/);

    // The same product limits belong to the assigned clinic only.
    await createPatient(unlimited, patientInput("Libre une"), { confirmNotDuplicate: true });
    await createPatient(unlimited, patientInput("Libre deux"), { confirmNotDuplicate: true });

    // Commercial history is neither readable nor mutable by a clinic session.
    await expectDbError(withDbContext({ organizationId: target.organizationId, userId: target.userId, actorType: "staff" }, (tx) =>
      tx.update(subscriptionPlanVersions).set({ priceMinor: 1 }).where(eq(subscriptionPlanVersions.id, version2.id))), /permission denied/);

    await setSubscriptionPlanActive(platform, created.id, false, "Forfait retiré du catalogue");
    await expect(assignSubscriptionPlan(platform, unlimited.organizationId, version2.id, {}, "Ancien forfait")).rejects.toMatchObject({ code: "planUnavailable" });
  });
});
