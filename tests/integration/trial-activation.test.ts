import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createStaffInvitation, listRoles } from "@/features/access/server";
import { createAppointment, getAgendaSetup } from "@/features/agenda/server";
import { createInvoiceFromProcedures } from "@/features/billing/server";
import { getServicePickerData } from "@/features/catalog/server";
import { getSetupChecklist } from "@/features/clinic-identity/server";
import { createPatient } from "@/features/patients/server";
import { listPlatformClinics } from "@/features/platform/server";
import { getProcedureEntrySupport, recordPerformedProcedure } from "@/features/procedures/server";
import { trialState } from "@/lib/trial";
import { db } from "@/server/db/client";
import { organizations, patientImports, services, users } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { makeClinic } from "../support/factories";

const activationKeys = ["pricesReviewed", "staffInvited", "firstAppointment", "firstInvoice", "patientsImported"] as const;

describe("trial activation checklist", () => {
  it("derives all five clinic steps from real rows and exposes aggregates only to the platform operator", async () => {
    const base = await makeClinic("Activation Trial");
    const endsAt = new Date(Date.now() + 30 * 86_400_000);
    await db.update(users).set({ platformRole: "operator" }).where(eq(users.id, base.userId));
    await withDbContext({ organizationId: base.organizationId, userId: base.userId, actorType: "system" }, (tx) =>
      tx.update(organizations).set({ trialEndsAt: endsAt }).where(eq(organizations.id, base.organizationId)));
    const ctx = { ...base, trial: trialState(endsAt) };
    const platformCtx = { userId: base.userId, fullName: "Operator", email: base.user.email };

    const initial = await getSetupChecklist(ctx);
    expect(Object.fromEntries(initial.filter((item) => activationKeys.includes(item.key as typeof activationKeys[number])).map((item) => [item.key, item.done])))
      .toEqual(Object.fromEntries(activationKeys.map((key) => [key, false])));
    expect((await listPlatformClinics(platformCtx)).find((clinic) => clinic.id === base.organizationId)!.activation)
      .toEqual({ pricesReviewed: false, staffInvited: false, firstAppointment: false, firstInvoice: false, patientsImported: false });

    const roles = await listRoles(ctx);
    await createStaffInvitation(ctx, {
      email: `invite-${randomUUID()}@example.test`, fullName: "Trial Assistant",
      roleId: roles.find((role) => role.key === "receptionist")!.id, title: null, isProvider: false, practiceSpecialties: ["dentistry"],
    });

    const created = await createPatient(ctx, {
      firstName: "Patient", lastName: "Activation", firstNameAr: null, lastNameAr: null,
      sex: undefined, birthDate: null, birthDatePrecision: "exact", phone: null, phoneAlt: null, email: null,
      addressLine: null, city: null, region: null, preferredLocale: "fr", emergencyName: null,
      emergencyRelationship: null, emergencyPhone: null, referralSource: null, referredBy: null,
      administrativeNotes: null, assignedProviderId: null,
    }, { confirmNotDuplicate: true });
    if (created.status !== "created") throw new Error("patient fixture failed");

    const agenda = await getAgendaSetup(ctx);
    await createAppointment(ctx, {
      patientId: created.id, providerId: agenda.providers[0]!.id, chairId: null, appointmentTypeId: null,
      date: "2099-01-15", time: "09:00", durationMin: 30, notes: null, outsideHoursOverride: true,
    });

    const [picker, procedureSupport] = await Promise.all([getServicePickerData(ctx), getProcedureEntrySupport(ctx)]);
    const service = picker.categories.flatMap((category) => category.services)[0]!;
    const procedure = await recordPerformedProcedure(ctx, created.id, {
      serviceId: service.id, branchId: procedureSupport.branches[0]!.id,
      performingProviderId: procedureSupport.providers[0]!.id, serviceDate: "2026-11-28",
      quantity: 1, unitPriceMinor: service.priceMinor, priceOverrideReason: null,
      toothNumber: null, surfaces: [], arch: null, quadrant: null,
    });
    await createInvoiceFromProcedures(ctx, created.id, { procedureIds: [procedure.id], issueNow: true });

    await withDbContext({ organizationId: base.organizationId, userId: base.userId, actorType: "staff" }, async (tx) => {
      await tx.update(services).set({ isDemoPrice: false });
      await tx.insert(patientImports).values({
        organizationId: base.organizationId, fileName: "patients.csv", fileSha256: "a".repeat(64),
        totalRows: 1, importedCount: 1, skippedDuplicates: 0, skippedInvalid: 0, createdByUserId: base.userId,
      });
    });

    const completed = await getSetupChecklist(ctx);
    expect(Object.fromEntries(completed.filter((item) => activationKeys.includes(item.key as typeof activationKeys[number])).map((item) => [item.key, item.done])))
      .toEqual(Object.fromEntries(activationKeys.map((key) => [key, true])));
    expect((await listPlatformClinics(platformCtx)).find((clinic) => clinic.id === base.organizationId)!.activation)
      .toEqual({ pricesReviewed: true, staffInvited: true, firstAppointment: true, firstInvoice: true, patientsImported: true });
  });
});
