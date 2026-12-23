import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { saveCorrespondent } from "@/features/correspondence/server";
import {
  correctResult,
  countResultsToReviewIn,
  getPatientDiagnostics,
  getResultsWorklist,
  markResultInError,
  recordOrderEvent,
  recordResult,
  recordResultEvent,
  type ResultInput,
} from "@/features/diagnostics/server";
import { createPatient } from "@/features/patients/server";
import { cancelPrescription, getPrescriptionForPrint, issuePrescription } from "@/features/prescriptions/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { addDays, todayInZone } from "@/lib/dates";
import { ForbiddenError, tenantTx, type ClinicContext } from "@/server/auth/context";
import { auditEvents, diagnosticResults, diagnosticResultValues, prescriptions } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Salima", lastName: "Bilan", firstNameAr: null, lastNameAr: null,
  sex: "female" as const, birthDate: "1965-09-20", birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string) {
  const base = await makeClinic(name);
  const created = await createPatient(base, patientInput, { confirmNotDuplicate: true });
  if (created.status !== "created") throw new Error("patient fixture failed");
  const support = await getProcedureEntrySupport(base);
  const ctx: ClinicContext = { ...base, membershipId: support.providers[0]!.id };
  return { ctx, patientId: created.id, today: todayInZone(ctx.organization.timezone) };
}
const asStaff = (ctx: ClinicContext) => ({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" as const });
const auditOf = (ctx: ClinicContext) => withDbContext({ organizationId: ctx.organizationId, actorType: "system" }, (tx) =>
  tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents).where(eq(auditEvents.organizationId, ctx.organizationId)));

const labOrder = (ctx: ClinicContext, patientId: string, performerId: string | null = null) =>
  issuePrescription(ctx, patientId, {
    kind: "laboratory", language: "fr", urgency: "urgent", clinicalInfo: "Asthénie, bilan avant extraction", performerId,
    lines: [{ label: "FNS (formule numération sanguine)" }, { label: "Glycémie à jeun" }],
  });

const report = (patch: Partial<ResultInput> = {}): ResultInput => ({
  kind: "laboratory", title: "Bilan du jour", reportedOn: null,
  values: [
    { analyteCode: "hb", analyte: "Hémoglobine", value: "10,9", unit: "g/dL", refLow: "12", refHigh: "16" },
    { analyteCode: "glucose_fasting", analyte: "Glycémie à jeun", value: "0.92", unit: "g/L", refLow: "0,70", refHigh: "1,10" },
    { analyte: "Recherche de sang", value: "positif", abnormal: true },
  ],
  ...patch,
});

describe("laboratory and imaging orders", () => {
  it("prints urgency, clinical information and the laboratory on the order, and only on lab or imaging orders", async () => {
    const f = await setup("Cabinet demandes");
    const lab = await saveCorrespondent(f.ctx, null, { kind: "laboratory", name: "Laboratoire El Amel", wilayaCode: "09" });
    const order = await labOrder(f.ctx, f.patientId, lab);
    const print = await getPrescriptionForPrint(f.ctx, order.id);
    expect(print!.prescription).toMatchObject({ urgency: "urgent", clinicalInfo: "Asthénie, bilan avant extraction", performerId: lab, performerName: "Laboratoire El Amel" });

    // A medicine prescription ignores order details.
    const meds = await issuePrescription(f.ctx, f.patientId, { kind: "medication", language: "fr", urgency: "urgent", clinicalInfo: "x", performerId: lab, lines: [{ label: "Paracétamol 1 g" }] });
    expect((await getPrescriptionForPrint(f.ctx, meds.id))!.prescription).toMatchObject({ urgency: null, clinicalInfo: null, performerId: null });
    await expect(issuePrescription(f.ctx, f.patientId, { kind: "imaging", language: "fr", performerId: "not-an-id", lines: [{ label: "IRM" }] }))
      .rejects.toMatchObject({ code: "performerUnavailable" });
    // The database refuses order details on another kind of prescription.
    await expectDbError(
      withDbContext(asStaff(f.ctx), (tx) => tx.insert(prescriptions).values({
        organizationId: f.ctx.organizationId, patientId: f.patientId, providerId: f.ctx.membershipId, kind: "medication", language: "fr",
        sequence: 999, number: "X-999", patient: { name: "x", age: null, weightKg: null, weighedOn: null }, doctor: { name: "x", title: null, specialty: null },
        issuedOn: f.today, verificationToken: "t".repeat(40), createdByUserId: f.ctx.userId, urgency: "urgent",
      })),
      /prescriptions_order_ck/,
    );

    let { orders } = await getPatientDiagnostics(f.ctx, f.patientId);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ kind: "laboratory", status: "ordered", urgency: "urgent", overdue: false, performerName: "Laboratoire El Amel" });
    expect(orders[0]!.lines).toHaveLength(2);

    await recordOrderEvent(f.ctx, order.id, { kind: "performed" });
    await expect(recordOrderEvent(f.ctx, order.id, { kind: "performed" })).rejects.toMatchObject({ code: "stepUnavailable" });
    await expect(recordOrderEvent(f.ctx, order.id, { kind: "closed" })).rejects.toMatchObject({ code: "reasonRequired" });
    await expect(recordOrderEvent(f.ctx, meds.id, { kind: "performed" })).rejects.toMatchObject({ code: "orderUnavailable" });
    ({ orders } = await getPatientDiagnostics(f.ctx, f.patientId));
    expect(orders[0]).toMatchObject({ status: "performed", performedOn: f.today });

    await recordOrderEvent(f.ctx, order.id, { kind: "closed", note: "Le patient a perdu l’ordonnance" });
    ({ orders } = await getPatientDiagnostics(f.ctx, f.patientId));
    expect(orders[0]).toMatchObject({ status: "closed", closedReason: "Le patient a perdu l’ordonnance" });

    // A cancelled order cannot be followed.
    const second = await labOrder(f.ctx, f.patientId);
    await cancelPrescription(f.ctx, second.id, "Doublon");
    await expect(recordOrderEvent(f.ctx, second.id, { kind: "performed" })).rejects.toMatchObject({ code: "orderCancelled" });
    await expect(recordResult(f.ctx, f.patientId, report({ prescriptionId: second.id }))).rejects.toMatchObject({ code: "orderCancelled" });
  });

  it("lists orders without a result as overdue after the usual delay", async () => {
    const f = await setup("Cabinet retards");
    // Orders are frozen once issued: back-dated ones are written directly, as an older order would be.
    const backdated = (kind: "laboratory" | "imaging", days: number, n: number) =>
      withDbContext(asStaff(f.ctx), (tx) => tx.insert(prescriptions).values({
        organizationId: f.ctx.organizationId, patientId: f.patientId, providerId: f.ctx.membershipId, kind, language: "fr",
        sequence: 900 + n, number: `T-${n}`, patient: { name: "x", age: null, weightKg: null, weighedOn: null },
        doctor: { name: "Test", title: "Dr", specialty: null }, issuedOn: addDays(f.today, -days),
        verificationToken: `${"t".repeat(39)}${n}`, createdByUserId: f.ctx.userId,
      }).returning({ id: prescriptions.id }));
    const [late] = await backdated("laboratory", 20, 1);
    await backdated("laboratory", 10, 2); // within the 14 days of a laboratory test
    await backdated("imaging", 20, 3); // within the 30 days of an imaging exam
    const [closed] = await backdated("laboratory", 40, 4);
    await recordOrderEvent(f.ctx, closed!.id, { kind: "closed", note: "Fait ailleurs" });

    const worklist = await getResultsWorklist(f.ctx, "mine");
    expect(worklist.overdue.map((o) => [o.id, o.patientName, o.overdue])).toEqual([[late!.id, "BILAN Salima", true]]);
    expect((await getPatientDiagnostics(f.ctx, f.patientId)).orders.filter((o) => o.overdue).map((o) => o.id)).toEqual([late!.id]);
    // Someone else's orders appear under "whole clinic" only.
    const colleague: ClinicContext = { ...f.ctx, membershipId: crypto.randomUUID() };
    expect((await getResultsWorklist(colleague, "mine")).overdue).toHaveLength(0);
    expect((await getResultsWorklist(colleague, "all")).overdue).toHaveLength(1);
  });
});

describe("results", () => {
  it("records a report against its order, marks values out of range, and asks the ordering doctor to review it", async () => {
    const f = await setup("Cabinet résultats");
    const order = await labOrder(f.ctx, f.patientId);
    const resultId = await recordResult(f.ctx, f.patientId, report({ prescriptionId: order.id, collectedOn: addDays(f.today, -1) }));

    let data = await getPatientDiagnostics(f.ctx, f.patientId);
    expect(data.orders[0]).toMatchObject({ status: "result_received", resultIds: [resultId] });
    const [result] = data.results;
    expect(result).toMatchObject({ resultId, orderNumber: order.number, reviewed: null, patientInformed: null, collectedOn: addDays(f.today, -1) });
    expect(result!.values.map((v) => [v.analyte, v.valueNumeric ?? v.valueText, v.flag])).toEqual([
      ["Hémoglobine", 10.9, "low"],
      ["Glycémie à jeun", 0.92, null],
      ["Recherche de sang", "positif", "abnormal"],
    ]);

    expect((await getResultsWorklist(f.ctx, "mine")).toReview.map((r) => [r.resultId, r.patientName])).toEqual([[resultId, "BILAN Salima"]]);
    expect(await tenantTx(f.ctx, (tx) => countResultsToReviewIn(tx, f.ctx))).toBe(1);

    // Reading needs a practitioner; telling the patient does not.
    const assistant = contextFor({ userId: f.ctx.userId, organizationId: f.ctx.organizationId }, "clinical_assistant");
    await expect(recordResultEvent(assistant, resultId, "reviewed")).rejects.toBeInstanceOf(ForbiddenError);
    await recordResultEvent(f.ctx, resultId, "reviewed", "Anémie modérée, contrôle dans 1 mois");
    await expect(recordResultEvent(f.ctx, resultId, "reviewed")).rejects.toMatchObject({ code: "stepUnavailable" });
    await recordResultEvent(f.ctx, resultId, "patient_informed", "Appel téléphonique");
    data = await getPatientDiagnostics(f.ctx, f.patientId);
    expect(data.orders[0]!.status).toBe("reviewed");
    expect(data.results[0]!.reviewed).toMatchObject({ note: "Anémie modérée, contrôle dans 1 mois" });
    expect(data.results[0]!.patientInformed).not.toBeNull();
    expect((await getResultsWorklist(f.ctx, "mine")).toReview).toHaveLength(0);
    await expect(recordOrderEvent(f.ctx, order.id, { kind: "closed", note: "x" })).rejects.toMatchObject({ code: "orderHasResult" });

    // A correction is a new version: read again, the old one kept.
    await correctResult(f.ctx, resultId, report({ prescriptionId: order.id, values: [{ analyteCode: "hb", analyte: "Hémoglobine", value: "11.9", unit: "g/dL", refLow: "12", refHigh: "16" }] }));
    data = await getPatientDiagnostics(f.ctx, f.patientId);
    expect(data.results).toHaveLength(1);
    expect(data.results[0]).toMatchObject({ corrected: true, reviewed: null });
    expect(data.results[0]!.values).toHaveLength(1);
    const versions = await tenantTx(f.ctx, (tx) => tx.select({ id: diagnosticResults.id }).from(diagnosticResults).where(eq(diagnosticResults.resultId, resultId)));
    expect(versions).toHaveLength(2);

    // Marked as an error: gone from the lists, kept in the history.
    await expect(markResultInError(f.ctx, resultId, " ")).rejects.toMatchObject({ code: "reasonRequired" });
    await markResultInError(f.ctx, resultId, "Résultat d’un autre patient");
    data = await getPatientDiagnostics(f.ctx, f.patientId);
    expect(data.results).toHaveLength(0);
    expect(data.orders[0]!.status).toBe("ordered");
    await expect(correctResult(f.ctx, resultId, report())).rejects.toMatchObject({ code: "resultUnavailable" });

    // Rows are append-only; the audit trail carries no values or comments.
    await expectDbError(
      withDbContext(asStaff(f.ctx), (tx) => tx.update(diagnosticResultValues).set({ valueText: "x" }).where(eq(diagnosticResultValues.organizationId, f.ctx.organizationId))),
      /append-only|permission denied|not allowed/i,
    );
    const audit = JSON.stringify(await auditOf(f.ctx));
    for (const action of ["diagnostic_result.recorded", "diagnostic_result.reviewed", "diagnostic_result.patient_informed", "diagnostic_result.corrected", "diagnostic_result.entered_in_error"]) {
      expect(audit).toContain(action);
    }
    expect(audit).not.toContain("Anémie");
    expect(audit).not.toContain("10.9");
    expect(audit).not.toContain("positif");
  });

  it("checks reports, draws curves from two reports or more, and keeps a standalone report", async () => {
    const f = await setup("Cabinet courbes");
    await expect(recordResult(f.ctx, f.patientId, report({ title: " " }))).rejects.toMatchObject({ code: "titleRequired" });
    await expect(recordResult(f.ctx, f.patientId, report({ values: [], conclusion: null }))).rejects.toMatchObject({ code: "contentRequired" });
    await expect(recordResult(f.ctx, f.patientId, report({ values: [{ analyte: "Hb", value: "" }] }))).rejects.toMatchObject({ code: "valueRequired" });
    await expect(recordResult(f.ctx, f.patientId, report({ values: [{ analyte: "Hb", value: "12", refLow: "16", refHigh: "12" }] }))).rejects.toMatchObject({ code: "rangeInvalid" });
    await expect(recordResult(f.ctx, f.patientId, report({ reportedOn: addDays(f.today, 1) }))).rejects.toMatchObject({ code: "dateInvalid" });
    await expect(recordResult(f.ctx, f.patientId, report({ collectedOn: f.today, reportedOn: addDays(f.today, -1) }))).rejects.toMatchObject({ code: "collectedAfterReport" });
    await expect(recordResult(f.ctx, f.patientId, report({ kind: "imaging", prescriptionId: (await labOrder(f.ctx, f.patientId)).id, values: [], conclusion: "x" })))
      .rejects.toMatchObject({ code: "orderUnavailable" });

    await recordResult(f.ctx, f.patientId, report({ reportedOn: addDays(f.today, -60), values: [{ analyteCode: "hba1c", analyte: "HbA1c", value: "8.1", unit: "%", refHigh: "6.5" }] }));
    await recordResult(f.ctx, f.patientId, report({ reportedOn: addDays(f.today, -30), values: [{ analyteCode: "hba1c", analyte: "HbA1c", value: "7,4", unit: "%", refHigh: "6.5" }] }));
    // Typed by hand in another language: same code, same curve.
    await recordResult(f.ctx, f.patientId, report({ values: [{ analyteCode: "hba1c", analyte: "Glycated haemoglobin", value: "6.4", unit: "%", refHigh: "6.5" }] }));
    await recordResult(f.ctx, f.patientId, { kind: "imaging", title: "Radiographie panoramique", conclusion: "Pas de lésion osseuse visible", values: [] });

    const data = await getPatientDiagnostics(f.ctx, f.patientId);
    expect(data.results).toHaveLength(4);
    expect(data.trends).toHaveLength(1);
    expect(data.trends[0]).toMatchObject({ analyteCode: "hba1c", unit: "%", refHigh: 6.5 });
    expect(data.trends[0]!.points.map((p) => [p.value, p.flag])).toEqual([[8.1, "high"], [7.4, "high"], [6.4, null]]);
    // Reports brought by the patient (no order) are every practitioner's to read.
    expect((await getResultsWorklist(f.ctx, "mine")).toReview).toHaveLength(4);
  });

  it("keeps each clinic's orders and results to itself", async () => {
    const a = await setup("Cabinet A examens");
    const b = await setup("Cabinet B examens");
    const order = await labOrder(a.ctx, a.patientId);
    const resultId = await recordResult(a.ctx, a.patientId, report({ prescriptionId: order.id }));

    expect(await getPatientDiagnostics(b.ctx, a.patientId)).toEqual({ orders: [], results: [], trends: [] });
    expect((await getResultsWorklist(b.ctx, "all")).toReview).toHaveLength(0);
    await expect(recordOrderEvent(b.ctx, order.id, { kind: "performed" })).rejects.toMatchObject({ code: "orderUnavailable" });
    await expect(recordResult(b.ctx, b.patientId, report({ prescriptionId: order.id }))).rejects.toMatchObject({ code: "orderUnavailable" });
    await expect(recordResultEvent(b.ctx, resultId, "reviewed")).rejects.toMatchObject({ code: "resultUnavailable" });
    await expect(recordResult(b.ctx, a.patientId, report())).rejects.toMatchObject({ code: "patientUnavailable" });

    await expectDbError(
      withDbContext(asStaff(b.ctx), (tx) => tx.insert(diagnosticResults).values({
        organizationId: b.ctx.organizationId, patientId: b.patientId, resultId: crypto.randomUUID(), kind: "laboratory",
        prescriptionId: order.id, title: "x", reportedOn: b.today, recordedByUserId: b.ctx.userId,
      })),
      /order does not match|violates foreign key|row-level security/i,
    );
    const [own] = await withDbContext(asStaff(a.ctx), (tx) =>
      tx.select({ id: diagnosticResults.id }).from(diagnosticResults).where(and(eq(diagnosticResults.resultId, resultId))));
    await expectDbError(
      withDbContext(asStaff(b.ctx), (tx) => tx.insert(diagnosticResultValues).values({
        organizationId: b.ctx.organizationId, resultVersionId: own!.id, position: 1, analyte: "x", valueText: "x",
      })),
      /result does not belong|violates foreign key|row-level security/i,
    );
  });
});
