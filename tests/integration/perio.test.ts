import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createPatient } from "@/features/patients/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { addDays, todayInZone } from "@/lib/dates";
import { ForbiddenError } from "@/server/auth/context";
import { auditEvents, organizations, perioCharts, perioTeeth } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { createOdontogramFinding } from "@/specialties/dental/server/odontogram";
import {
  createPerioChart, discardPerioDraft, getPerioChart, getPerioPair, listPerioCharts, markPerioChartInError, savePerioTooth,
  signPerioChart, updatePerioDraft,
} from "@/specialties/dental/server/perio";
import type { PerioToothInput } from "@/specialties/dental/schemas/perio";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Karim", lastName: "Parodonte", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string) {
  const ctx = await makeClinic(name);
  const patient = await createPatient(ctx, patientInput, { confirmNotDuplicate: true });
  if (patient.status !== "created") throw new Error("patient fixture failed");
  const support = await getProcedureEntrySupport(ctx);
  const today = todayInZone(ctx.organization.timezone);
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" }, fn);
  return { ctx, patientId: patient.id, providerId: support.providers[0]!.id, today, asStaff };
}

const tooth = (toothNumber: string, probing: (number | null)[], extra: Partial<PerioToothInput> = {}): PerioToothInput => ({
  toothNumber, missing: false, implant: false, mobility: null, furcationBuccal: null, furcationLingual: null,
  probing, recession: probing.map((p) => (p === null ? null : 0)),
  bleeding: probing.map((p) => (p ?? 0) >= 4), plaque: Array(6).fill(false), suppuration: Array(6).fill(false), ...extra,
});

describe("periodontal chart", () => {
  it("drafts tooth by tooth from the odontogram, signs, then freezes the chart for good", async () => {
    const f = await setup("Cabinet Paro A");
    await createOdontogramFinding(f.ctx, f.patientId, { toothNumber: "18", kind: "missing", surfaces: [], note: null, observedOn: f.today, providerId: f.providerId, treatmentPlanItemId: null, performedProcedureId: null });
    await createOdontogramFinding(f.ctx, f.patientId, { toothNumber: "36", kind: "implant", surfaces: [], note: null, observedOn: f.today, providerId: f.providerId, treatmentPlanItemId: null, performedProcedureId: null });

    const chartId = await createPerioChart(f.ctx, f.patientId, { examinedOn: f.today, providerId: f.providerId, note: null });
    let chart = (await getPerioChart(f.ctx, chartId))!;
    expect(chart.teeth).toHaveLength(32);
    expect(chart.teeth.find((t) => t.toothNumber === "18")).toMatchObject({ missing: true });
    expect(chart.teeth.find((t) => t.toothNumber === "36")).toMatchObject({ implant: true, missing: false });

    await expect(signPerioChart(f.ctx, chartId, true)).rejects.toMatchObject({ code: "emptyChart" });
    await savePerioTooth(f.ctx, chartId, tooth("16", [3, 2, 5, 4, 2, 6], { mobility: 1, furcationBuccal: 2 }));
    await savePerioTooth(f.ctx, chartId, tooth("16", [3, 2, 4, 4, 2, 6], { mobility: 1, furcationBuccal: 2 }));
    await savePerioTooth(f.ctx, chartId, tooth("11", [2, 2, 2, 2, 2, 2]));
    await updatePerioDraft(f.ctx, chartId, { examinedOn: addDays(f.today, -1), providerId: f.providerId, note: "Contrôle annuel" });
    chart = (await getPerioChart(f.ctx, chartId))!;
    expect(chart.teeth.find((t) => t.toothNumber === "16")).toMatchObject({ probing: [3, 2, 4, 4, 2, 6], mobility: 1, furcationBuccal: 2 });
    expect(chart.summary).toMatchObject({ measuredSites: 12, pocketSites: 3, deepPocketSites: 1, missingTeeth: 1 });
    expect(chart.chart).toMatchObject({ examinedOn: addDays(f.today, -1), note: "Contrôle annuel", status: "draft" });

    await expect(signPerioChart(f.ctx, chartId, false)).rejects.toMatchObject({ code: "attestationRequired" });
    await signPerioChart(f.ctx, chartId, true);
    chart = (await getPerioChart(f.ctx, chartId))!;
    expect(chart.chart).toMatchObject({ status: "signed", signedByUserId: f.ctx.userId });

    // Signed: neither the service nor the database changes it.
    await expect(savePerioTooth(f.ctx, chartId, tooth("21", [2, 2, 2, 2, 2, 2]))).rejects.toMatchObject({ code: "notDraft" });
    await expectDbError(f.asStaff((tx) => tx.update(perioTeeth).set({ mobility: 3 }).where(eq(perioTeeth.chartId, chartId))), /perio chart is not a draft/);
    await expectDbError(f.asStaff((tx) => tx.insert(perioTeeth).values({ organizationId: f.ctx.organizationId, chartId, toothNumber: "21", updatedByUserId: f.ctx.userId })), /perio chart is not a draft/);
    await expectDbError(f.asStaff((tx) => tx.update(perioCharts).set({ note: "réécrit" }).where(eq(perioCharts.id, chartId))), /signed perio chart cannot change/);
    await expectDbError(f.asStaff((tx) => tx.update(perioCharts).set({ status: "draft" }).where(eq(perioCharts.id, chartId))), /signed perio chart cannot change/);
    await expectDbError(f.asStaff((tx) => tx.delete(perioTeeth).where(eq(perioTeeth.chartId, chartId))), /permission denied/);
    await expectDbError(f.asStaff((tx) => tx.delete(perioCharts).where(eq(perioCharts.id, chartId))), /permission denied/);

    await expect(markPerioChartInError(f.ctx, chartId, " ")).rejects.toMatchObject({ code: "reasonRequired" });
    await markPerioChartInError(f.ctx, chartId, "Mauvais patient");
    expect((await getPerioChart(f.ctx, chartId))!.chart).toMatchObject({ status: "entered_in_error", errorReason: "Mauvais patient" });
    await expectDbError(f.asStaff((tx) => tx.update(perioCharts).set({ errorReason: "autre" }).where(eq(perioCharts.id, chartId))), /closed perio chart cannot change/);

    const audits = await f.asStaff((tx) => tx.select({ action: auditEvents.action }).from(auditEvents)
      .where(and(eq(auditEvents.entityType, "perio_chart"), eq(auditEvents.entityId, chartId))));
    expect(audits.map((a) => a.action).sort()).toEqual(["periodontal.chart_created", "periodontal.chart_entered_in_error", "periodontal.chart_signed"]);
  });

  it("lists charts with figures, hides discarded drafts and compares two signed charts", async () => {
    const f = await setup("Cabinet Paro B");
    const first = await createPerioChart(f.ctx, f.patientId, { examinedOn: addDays(f.today, -180), providerId: f.providerId, note: null });
    await savePerioTooth(f.ctx, first, tooth("46", [5, 4, 6, 3, 3, 3]));
    await signPerioChart(f.ctx, first, true);
    const second = await createPerioChart(f.ctx, f.patientId, { examinedOn: f.today, providerId: f.providerId, note: null });
    await savePerioTooth(f.ctx, second, tooth("46", [3, 4, 4, 3, 3, 3]));
    await signPerioChart(f.ctx, second, true);
    const dropped = await createPerioChart(f.ctx, f.patientId, { examinedOn: f.today, providerId: f.providerId, note: null });
    await discardPerioDraft(f.ctx, dropped);
    await expect(savePerioTooth(f.ctx, dropped, tooth("11", [2, 2, 2, 2, 2, 2]))).rejects.toMatchObject({ code: "chartUnavailable" });

    const list = await listPerioCharts(f.ctx, f.patientId);
    expect(list.map((c) => c.id)).toEqual([second, first]);
    expect(list[1]!.summary).toMatchObject({ pocketSites: 3, deepPocketSites: 1, bleedingPercent: 50 });
    expect(await getPerioChart(f.ctx, dropped)).toBeNull();
    expect((await getPerioChart(f.ctx, second))!.comparable.map((c) => c.id)).toEqual([first]);

    const pair = (await getPerioPair(f.ctx, second, first))!;
    expect(pair.earlier.id).toBe(first);
    expect(pair.later.teeth.find((t) => t.toothNumber === "46")!.probing).toEqual([3, 4, 4, 3, 3, 3]);
    expect(await getPerioPair(f.ctx, first, dropped)).toBeNull();
    expect(await getPerioPair(f.ctx, first, first)).toBeNull();
  });

  it("follows the dental roles: assistants draft, signers sign; other roles and clinics are refused", async () => {
    const f = await setup("Cabinet Paro C");
    const assistant = { ...contextFor(f.ctx, "assistant"), membershipId: f.providerId };
    const chartId = await createPerioChart(assistant, f.patientId, { examinedOn: f.today, providerId: f.providerId, note: null });
    await savePerioTooth(assistant, chartId, tooth("21", [2, 3, 2, 2, 2, 2]));
    await expect(signPerioChart(assistant, chartId, true)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPerioCharts(contextFor(f.ctx, "receptionist"), f.patientId)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPerioCharts(contextFor(f.ctx, "practitioner"), f.patientId)).rejects.toBeInstanceOf(ForbiddenError);
    const medical = { ...f.ctx, organization: { ...f.ctx.organization, practiceSpecialties: ["general_medicine" as const] } };
    await expect(createPerioChart(medical, f.patientId, { examinedOn: f.today, providerId: f.providerId, note: null })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createPerioChart(f.ctx, f.patientId, { examinedOn: addDays(f.today, 1), providerId: f.providerId, note: null })).rejects.toMatchObject({ code: "futureDate" });
    await signPerioChart(f.ctx, chartId, true);

    // Another clinic sees nothing and cannot write into this clinic's chart.
    const other = await setup("Cabinet Paro D");
    expect(await getPerioChart(other.ctx, chartId)).toBeNull();
    expect(await listPerioCharts(other.ctx, f.patientId)).toEqual([]);
    await expect(createPerioChart(other.ctx, f.patientId, { examinedOn: other.today, providerId: other.providerId, note: null })).rejects.toMatchObject({ code: "patientUnavailable" });
    await expectDbError(other.asStaff((tx) => tx.insert(perioCharts).values({
      organizationId: other.ctx.organizationId, patientId: f.patientId, examinedOn: other.today, providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /perio chart patient does not belong to organization/);
    await expectDbError(f.asStaff((tx) => tx.insert(perioCharts).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, examinedOn: f.today, providerId: other.providerId, createdByUserId: f.ctx.userId,
    })), /perio chart practitioner does not belong to organization/);
    const otherDraft = await createPerioChart(other.ctx, (await createPatient(other.ctx, patientInput, { confirmNotDuplicate: true }) as { id: string }).id, { examinedOn: other.today, providerId: other.providerId, note: null });
    await expectDbError(f.asStaff((tx) => tx.insert(perioTeeth).values({
      organizationId: f.ctx.organizationId, chartId: otherDraft, toothNumber: "11", updatedByUserId: f.ctx.userId,
    })), /perio chart does not belong to organization/);

    // Without dentistry the database hides the charts.
    await f.asStaff((tx) => tx.update(organizations).set({ practiceSpecialties: ["general_medicine"] }).where(eq(organizations.id, f.ctx.organizationId)));
    expect(await f.asStaff((tx) => tx.select().from(perioCharts))).toEqual([]);
  });
});
