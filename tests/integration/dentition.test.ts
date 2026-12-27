import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createPatient } from "@/features/patients/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { todayInZone } from "@/lib/dates";
import { ForbiddenError } from "@/server/auth/context";
import { auditEvents, odontogramFindings, organizations, patientDentitions } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { createOdontogramFinding, getOdontogram, setPatientDentition } from "@/specialties/dental/server/odontogram";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Inès", lastName: "Denture", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null as string | null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string, birthYearsAgo: number | null) {
  const ctx = await makeClinic(name);
  const today = todayInZone(ctx.organization.timezone);
  // Born on 1 January: the birthday has always passed, so the age is exact whatever day the suite runs.
  const birthDate = birthYearsAgo === null ? null : `${Number(today.slice(0, 4)) - birthYearsAgo}-01-01`;
  const patient = await createPatient(ctx, { ...patientInput, birthDate }, { confirmNotDuplicate: true });
  if (patient.status !== "created") throw new Error("patient fixture failed");
  const support = await getProcedureEntrySupport(ctx);
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" }, fn);
  return { ctx, patientId: patient.id, providerId: support.providers[0]!.id, today, asStaff };
}

const finding = (toothNumber: string, kind: "exfoliated" | "erupting" | "caries", providerId: string, observedOn: string) => ({
  toothNumber, kind, surfaces: [], note: null, observedOn, providerId, treatmentPlanItemId: null, performedProcedureId: null,
});

describe("primary and mixed dentition", () => {
  it("shows the chart from the age, then the practitioner's choice, audited", async () => {
    const child = await setup("Cabinet Denture A", 8);
    expect((await getOdontogram(child.ctx, child.patientId)).dentition).toEqual({ value: "mixed", source: "age", age: 8 });

    await setPatientDentition(child.ctx, child.patientId, "primary");
    expect((await getOdontogram(child.ctx, child.patientId)).dentition).toEqual({ value: "primary", source: "practitioner", age: 8 });
    await setPatientDentition(child.ctx, child.patientId, "permanent");
    expect((await getOdontogram(child.ctx, child.patientId)).dentition).toMatchObject({ value: "permanent", source: "practitioner" });

    const rows = await child.asStaff((tx) => tx.select().from(patientDentitions).where(eq(patientDentitions.patientId, child.patientId)));
    expect(rows).toHaveLength(1);
    const audits = await child.asStaff((tx) => tx.select({ metadata: auditEvents.metadata }).from(auditEvents)
      .where(and(eq(auditEvents.action, "odontogram.dentition_changed"), eq(auditEvents.patientId, child.patientId))));
    expect(audits.map((a) => a.metadata)).toEqual(expect.arrayContaining([{ dentition: "primary" }, { dentition: "permanent" }]));
    // The choice is never deleted, only changed.
    await expectDbError(child.asStaff((tx) => tx.delete(patientDentitions).where(eq(patientDentitions.patientId, child.patientId))), /permission denied/);

    const toddler = await setup("Cabinet Denture B", 3);
    expect((await getOdontogram(toddler.ctx, toddler.patientId)).dentition).toMatchObject({ value: "primary", source: "age" });
    const unknown = await setup("Cabinet Denture C", null);
    expect((await getOdontogram(unknown.ctx, unknown.patientId)).dentition).toMatchObject({ value: "permanent", source: "unknownAge" });
  });

  it("charts primary teeth, eruption and shedding; a shed tooth is always a primary tooth", async () => {
    const f = await setup("Cabinet Denture D", 9);
    await createOdontogramFinding(f.ctx, f.patientId, finding("74", "exfoliated", f.providerId, f.today));
    await createOdontogramFinding(f.ctx, f.patientId, finding("36", "erupting", f.providerId, f.today));
    await createOdontogramFinding(f.ctx, f.patientId, finding("55", "caries", f.providerId, f.today));
    expect((await getOdontogram(f.ctx, f.patientId)).findings.map((x) => [x.toothNumber, x.kind]).sort())
      .toEqual([["36", "erupting"], ["55", "caries"], ["74", "exfoliated"]]);

    await expect(createOdontogramFinding(f.ctx, f.patientId, finding("46", "exfoliated", f.providerId, f.today)))
      .rejects.toMatchObject({ fieldErrors: { kind: "primaryToothOnly" } });
    await expectDbError(f.asStaff((tx) => tx.insert(odontogramFindings).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, toothNumber: "46", kind: "exfoliated",
      observedOn: f.today, providerId: f.providerId, createdByUserId: f.ctx.userId,
    })), /odontogram_findings_exfoliated_primary/);
  });

  it("is limited to dental practitioners of the clinic and kept apart per clinic", async () => {
    const f = await setup("Cabinet Denture E", 7);
    const other = await setup("Cabinet Denture F", 7);
    await expect(setPatientDentition(contextFor(f.ctx, "receptionist"), f.patientId, "mixed")).rejects.toBeInstanceOf(ForbiddenError);
    const readOnly = { ...f.ctx, permissions: f.ctx.permissions.filter((p) => p !== "dentistry.record") };
    await expect(setPatientDentition(readOnly, f.patientId, "mixed")).rejects.toBeInstanceOf(ForbiddenError);
    const medical = { ...f.ctx, organization: { ...f.ctx.organization, practiceSpecialties: ["general_medicine" as const] } };
    await expect(setPatientDentition(medical, f.patientId, "mixed")).rejects.toBeInstanceOf(ForbiddenError);

    // Another clinic cannot reach the patient, by the service or the database.
    await expect(setPatientDentition(other.ctx, f.patientId, "mixed")).rejects.toMatchObject({ code: "patientUnavailable" });
    await expectDbError(other.asStaff((tx) => tx.insert(patientDentitions).values({
      organizationId: other.ctx.organizationId, patientId: f.patientId, dentition: "mixed", setByUserId: other.ctx.userId,
    })), /dentition patient does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(patientDentitions).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, dentition: "mixed", setByUserId: other.ctx.userId,
    })), /row-level security|does not belong to organization/);
    await expectDbError(f.asStaff((tx) => tx.insert(patientDentitions).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, dentition: "mixed", setByUserId: other.ctx.userId,
    })), /dentition author does not belong to organization/);

    await setPatientDentition(f.ctx, f.patientId, "mixed");
    expect(await other.asStaff((tx) => tx.select().from(patientDentitions).where(eq(patientDentitions.patientId, f.patientId)))).toEqual([]);
    // Once dentistry is removed from the clinic the database hides the choice too.
    await f.asStaff((tx) => tx.update(organizations).set({ practiceSpecialties: ["general_medicine"] }).where(eq(organizations.id, f.ctx.organizationId)));
    expect(await f.asStaff((tx) => tx.select().from(patientDentitions))).toEqual([]);
  });
});
