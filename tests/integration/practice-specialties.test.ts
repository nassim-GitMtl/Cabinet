import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createRole, updateRole } from "@/features/access/server";
import { listPlatformClinics, listTrialRequests, PlatformError, setPlatformClinicSpecialties } from "@/features/platform/server";
import { submitTrialRequest, TrialRequestError, type TrialRequestInput } from "@/features/trials/server";
import { db } from "@/server/db/client";
import { appointmentTypes, chairs, memberships, noteTemplates, organizations, roles, services, users } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { registerClinic } from "@/server/services/onboarding";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

/** What a new clinic starts with: role keys, price list codes, appointment types, chair and note template names. */
async function starterSetup(organizationId: string) {
  return withDbContext({ organizationId, actorType: "system" }, async (tx) => ({
    org: (await tx.select({ specialties: organizations.practiceSpecialties }).from(organizations).where(eq(organizations.id, organizationId)))[0]!,
    roles: (await tx.select({ key: roles.key }).from(roles).where(eq(roles.organizationId, organizationId))).map((r) => r.key).sort(),
    services: (await tx.select({ code: services.code, priceMinor: services.priceMinor }).from(services).where(eq(services.organizationId, organizationId))),
    types: (await tx.select({ code: appointmentTypes.code }).from(appointmentTypes).where(eq(appointmentTypes.organizationId, organizationId))).map((r) => r.code).sort(),
    chairs: (await tx.select({ name: chairs.name }).from(chairs).where(eq(chairs.organizationId, organizationId))).map((r) => r.name),
    notes: (await tx.select({ name: noteTemplates.name }).from(noteTemplates).where(eq(noteTemplates.organizationId, organizationId))).map((r) => r.name).sort(),
  }));
}

const register = (name: string, practiceSpecialties?: string[]) => registerClinic({
  clinicName: name, kind: "solo", ownerFullName: "Dr Spécialité", email: `specialty-${randomUUID()}@example.test`,
  password: "correct-horse-battery", ownerIsDentist: true, locale: "fr", practiceSpecialties,
});

async function operator() {
  const home = await makeClinic("Specialites Operateur");
  await db.update(users).set({ platformRole: "operator" }).where(eq(users.id, home.userId));
  return { userId: home.userId, fullName: "Operator", email: home.user.email };
}

describe("clinic specialties", () => {
  it("keeps dental clinics exactly as before and gives medical clinics their own roles, price list and defaults", async () => {
    const dental = await starterSetup((await register("Specialites Dentaire")).organizationId);
    expect(dental.org.specialties).toEqual(["dentistry"]);
    expect(dental.roles).toEqual(["accountant", "assistant", "dentist", "hygienist", "inventory_operator", "owner", "receptionist", "tech_admin"]);
    expect(dental.services.some((s) => s.code === "CONS-01")).toBe(true);
    expect(dental.services.some((s) => s.code.startsWith("MED-"))).toBe(false);
    expect(dental.types).toContain("HYGIENE");
    expect(dental.chairs).toEqual(["Fauteuil 1"]);
    expect(dental.notes).toContain("Extraction");

    const medical = await starterSetup((await register("Specialites Medecine", ["general_medicine"])).organizationId);
    expect(medical.org.specialties).toEqual(["general_medicine"]);
    expect(medical.roles).toEqual(["accountant", "clinical_assistant", "inventory_operator", "owner", "practitioner", "receptionist", "tech_admin"]);
    expect(medical.services.every((s) => s.code.startsWith("MED-"))).toBe(true);
    expect(medical.services.map((s) => s.code)).toContain("MED-CONS-01");
    expect(medical.types).toEqual(["CARE", "CONSULT", "FOLLOWUP", "URGENT"]);
    expect(medical.chairs).toEqual(["Salle 1"]);
    // The templates every medical specialty shares, then the general practitioner's visit and complaint templates.
    expect(medical.notes).toEqual(expect.arrayContaining(["Consultation médicale", "SOAP", "Suivi chronique", "Suivi médical", "Bilan de santé annuel", "Fièvre"]));
    expect(medical.notes).toHaveLength(4 + 15);
    expect(medical.notes).not.toContain("Extraction");

    // A clinic practising both keeps both, without code clashes (normalized order, duplicates dropped).
    const both = await starterSetup((await register("Specialites Mixte", ["pediatrics", "dentistry", "pediatrics"])).organizationId);
    expect(both.org.specialties).toEqual(["dentistry", "pediatrics"]);
    expect(both.roles).toEqual(expect.arrayContaining(["dentist", "practitioner", "assistant", "clinical_assistant"]));
    // Each specialty brings its own price list; doctors share the medical documents.
    expect(both.services.map((s) => s.code)).toEqual(expect.arrayContaining(["CONS-01", "PED-01", "MED-CONS-01", "MED-DOC-01"]));
  });

  it("refuses an unknown or empty list of specialties in the database", async () => {
    const clinic = await register("Specialites Controle");
    await expectDbError(
      withDbContext({ organizationId: clinic.organizationId, actorType: "system" }, (tx) =>
        tx.update(organizations).set({ practiceSpecialties: ["astrology" as never] }).where(eq(organizations.id, clinic.organizationId))),
      /organizations_practice_specialties_ck/,
    );
    await expectDbError(
      withDbContext({ organizationId: clinic.organizationId, actorType: "system" }, (tx) =>
        tx.update(organizations).set({ practiceSpecialties: [] }).where(eq(organizations.id, clinic.organizationId))),
      /organizations_practice_specialties_ck/,
    );
  });

  it("lets only the operator add a specialty, which brings what it needs without touching the clinic's own data", async () => {
    const clinic = await register("Specialites Ajout");
    const owner = { userId: clinic.userId, fullName: "Owner", email: "owner@example.test" };
    await expectDbError(setPlatformClinicSpecialties(owner, clinic.organizationId, ["dentistry", "general_medicine"]), /platform access denied/);

    // The clinic's own price stays as it is.
    await withDbContext({ organizationId: clinic.organizationId, actorType: "system" }, (tx) =>
      tx.update(services).set({ priceMinor: 123_400 }).where(eq(services.code, "CONS-01")));
    const ctx = await operator();
    await expect(setPlatformClinicSpecialties(ctx, clinic.organizationId, [])).rejects.toEqual(new PlatformError("specialtyRequired"));
    await expect(setPlatformClinicSpecialties(ctx, randomUUID(), ["dentistry"])).rejects.toEqual(new PlatformError("clinicUnavailable"));

    await setPlatformClinicSpecialties(ctx, clinic.organizationId, ["general_medicine", "dentistry"]);
    await setPlatformClinicSpecialties(ctx, clinic.organizationId, ["dentistry", "general_medicine"]); // twice: nothing duplicated
    const after = await starterSetup(clinic.organizationId);
    expect(after.org.specialties).toEqual(["dentistry", "general_medicine"]);
    expect(after.roles.filter((key) => key === "practitioner")).toHaveLength(1);
    expect(after.roles).toContain("dentist");
    expect(after.services.find((s) => s.code === "CONS-01")?.priceMinor).toBe(123_400);
    expect(after.services.filter((s) => s.code === "MED-CONS-01")).toHaveLength(1);
    expect(after.notes).toEqual(expect.arrayContaining(["Extraction", "Consultation médicale", "SOAP", "Suivi chronique"]));
    const [ownerScope] = await withDbContext({ organizationId: clinic.organizationId, actorType: "system" }, (tx) =>
      tx.select({ practiceSpecialties: memberships.practiceSpecialties }).from(memberships).where(eq(memberships.userId, clinic.userId)));
    expect(ownerScope!.practiceSpecialties).toEqual(["dentistry", "general_medicine"]);

    // Removing dentistry hides its tools; its roles and price list stay.
    await setPlatformClinicSpecialties(ctx, clinic.organizationId, ["general_medicine"]);
    const removed = await starterSetup(clinic.organizationId);
    expect(removed.org.specialties).toEqual(["general_medicine"]);
    expect(removed.roles).toContain("dentist");
    expect(removed.services.some((s) => s.code === "CONS-01")).toBe(true);
    const listed = (await listPlatformClinics(ctx)).find((row) => row.id === clinic.organizationId)!;
    expect(listed.practiceSpecialties).toEqual(["general_medicine"]);
  });

  it("offers custom roles only the permissions of practised specialties, and keeps hidden ones on save", async () => {
    const clinic = await register("Specialites Roles");
    const dental = contextFor({ ...clinic, name: "Specialites Roles" }, "owner");
    const medical = { ...dental, organization: { ...dental.organization, practiceSpecialties: ["general_medicine" as const] } };
    const read = (roleId: string) => withDbContext({ organizationId: clinic.organizationId, actorType: "system" }, async (tx) =>
      (await tx.select({ permissions: roles.permissions }).from(roles).where(eq(roles.id, roleId)))[0]!.permissions);

    const medicalRole = await createRole(medical, { name: "Infirmier", permissions: ["clinical.read", "dentistry.read"] });
    expect(await read(medicalRole)).toEqual(["clinical.read"]);

    // A role made while the clinic practised dentistry keeps its dental keys when edited after dentistry was removed.
    const dentalRole = await createRole(dental, { name: "Aide dentaire", permissions: ["clinical.read", "dentistry.read"] });
    await updateRole(medical, dentalRole, { name: "Aide", permissions: ["clinical.read", "clinical.write"] });
    expect((await read(dentalRole)).sort()).toEqual(["clinical.read", "clinical.write", "dentistry.read"]);
  });

  it("asks the trial form for at least one specialty and shows the choice to the operator", async () => {
    const input: TrialRequestInput = {
      clinicName: "Cabinet Specialites", contactName: "Dr Nora Specialite", phone: "0661 22 33 44", email: `trial-specialty-${randomUUID()}@example.test`,
      city: "Annaba", practitioners: 1, message: null, locale: "fr", source: "search", sourceDetail: null, referralCode: null,
      practiceSpecialties: [],
    };
    const ip = `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
    await expect(submitTrialRequest(input, ip)).rejects.toMatchObject({ code: "invalid", fields: { practiceSpecialties: "specialtyRequired" } });
    await expect(submitTrialRequest(input, ip)).rejects.toBeInstanceOf(TrialRequestError);
    const { id } = await submitTrialRequest({ ...input, practiceSpecialties: ["pediatrics", "general_medicine"] }, ip);
    const request = (await listTrialRequests(await operator())).find((row) => row.id === id)!;
    expect(request.practiceSpecialties).toEqual(["general_medicine", "pediatrics"]);
  });
});
