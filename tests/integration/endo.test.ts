import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getServicePickerData } from "@/features/catalog/server";
import { createPatient } from "@/features/patients/server";
import { getProcedureEntrySupport, recordPerformedProcedure } from "@/features/procedures/server";
import { addDays, todayInZone } from "@/lib/dates";
import { ForbiddenError } from "@/server/auth/context";
import { auditEvents, endoCanals, endoSessions, endoTreatments, odontogramFindings, organizations } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import type { EndoSessionInput } from "@/specialties/dental/schemas/endo";
import {
  abandonEndoTreatment, completeEndoTreatment, createEndoTreatment, getEndoTreatment, listEndoTreatments, markEndoSessionInError,
  markEndoTreatmentInError, recordEndoSession, removeEndoCanal, saveEndoCanal, updateEndoDetails,
} from "@/specialties/dental/server/endo";
import { getCurrentOdontogramFindings } from "@/specialties/dental/server/odontogram";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Nadia", lastName: "Canal", firstNameAr: null, lastNameAr: null,
  sex: undefined, birthDate: null, birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
  email: null, addressLine: null, city: null, region: null, preferredLocale: "fr" as const,
  emergencyName: null, emergencyRelationship: null, emergencyPhone: null, referralSource: null,
  referredBy: null, administrativeNotes: null, assignedProviderId: null,
};

async function setup(name: string) {
  const ctx = await makeClinic(name);
  const patient = await createPatient(ctx, patientInput, { confirmNotDuplicate: true });
  if (patient.status !== "created") throw new Error("patient fixture failed");
  const [support, picker] = await Promise.all([getProcedureEntrySupport(ctx), getServicePickerData(ctx)]);
  const today = todayInZone(ctx.organization.timezone);
  const asStaff = <T,>(fn: Parameters<typeof withDbContext<T>>[1]) =>
    withDbContext({ organizationId: ctx.organizationId, userId: ctx.userId, actorType: "staff" }, fn);
  const toothService = picker.categories.flatMap((category) => category.services).find((service) => service.anatomy === "tooth")!;
  const procedureOn = async (toothNumber: string, patientId = patient.id) => (await recordPerformedProcedure(ctx, patientId, {
    serviceId: toothService.id, branchId: support.branches[0]!.id, performingProviderId: support.providers[0]!.id,
    serviceDate: today, quantity: 1, unitPriceMinor: toothService.priceMinor, priceOverrideReason: null,
    toothNumber, surfaces: [], arch: null, quadrant: null,
  })).id;
  return { ctx, patientId: patient.id, providerId: support.providers[0]!.id, today, asStaff, procedureOn };
}

const opening = (f: { today: string; providerId: string }, toothNumber = "36") => ({
  toothNumber, kind: "initial" as const, pulpDiagnosis: "symptomatic_irreversible_pulpitis" as const, apicalDiagnosis: null,
  startedOn: f.today, providerId: f.providerId, note: null,
});
const session = (f: { today: string; providerId: string }, over: Partial<EndoSessionInput> = {}): EndoSessionInput => ({
  performedOn: f.today, providerId: f.providerId, performedProcedureId: null, steps: ["access", "shaping", "irrigation"],
  irrigants: ["sodium_hypochlorite"], medication: null, obturationTechnique: null, sealer: null, note: null, ...over,
});
const canal = (name: "MB" | "ML" | "D", workingLengthTenths: number | null) => ({
  name, referencePoint: "cuspide", workingLengthTenths, lengthMethod: "apex_locator" as const, masterFileSize: 25, masterTaper: 6,
});

describe("endodontic record", () => {
  it("records canals and sessions, completes on the obturation, marks the tooth chart and freezes the record", async () => {
    const f = await setup("Cabinet Endo A");
    const id = await createEndoTreatment(f.ctx, f.patientId, { ...opening(f), startedOn: addDays(f.today, -14) });
    await expect(createEndoTreatment(f.ctx, f.patientId, opening(f))).rejects.toMatchObject({ code: "alreadyOpen" });

    await saveEndoCanal(f.ctx, id, canal("MB", 205));
    await saveEndoCanal(f.ctx, id, canal("ML", null));
    await saveEndoCanal(f.ctx, id, canal("D", 210));
    await saveEndoCanal(f.ctx, id, { ...canal("MB", 200), masterFileSize: 30 });
    await recordEndoSession(f.ctx, id, session(f, { performedOn: addDays(f.today, -14), steps: ["access", "medication"], medication: "calcium_hydroxide" }));
    await expect(recordEndoSession(f.ctx, id, session(f, { performedOn: addDays(f.today, -20) }))).rejects.toMatchObject({ code: "sessionBeforeStart" });
    await expect(updateEndoDetails(f.ctx, id, { ...opening(f), startedOn: addDays(f.today, -7) })).rejects.toMatchObject({ code: "sessionBeforeStart" });
    await expect(completeEndoTreatment(f.ctx, id, true)).rejects.toMatchObject({ code: "incomplete" });

    let record = (await getEndoTreatment(f.ctx, id))!;
    expect(record.usualCanals).toEqual(["MB", "ML", "D"]);
    expect(record.canals.map((c) => [c.name, c.workingLengthTenths, c.masterFileSize])).toEqual([["MB", 200, 30], ["ML", null, 25], ["D", 210, 25]]);
    expect(record.gaps).toEqual(["noWorkingLength", "noObturation"]);

    await removeEndoCanal(f.ctx, id, "ML");
    const procedureId = await f.procedureOn("36");
    const wrongTooth = await f.procedureOn("46");
    await expect(recordEndoSession(f.ctx, id, session(f, { performedProcedureId: wrongTooth }))).rejects.toMatchObject({ code: "procedureUnavailable" });
    const mistaken = await recordEndoSession(f.ctx, id, session(f, { steps: ["obturation"], obturationTechnique: "single_cone", sealer: "bioceramic", performedOn: addDays(f.today, -3) }));
    expect(mistaken).toBe(f.patientId);
    record = (await getEndoTreatment(f.ctx, id))!;
    const wrong = record.sessions.find((s) => s.performedOn === addDays(f.today, -3))!;
    await markEndoSessionInError(f.ctx, wrong.id, "Mauvaise dent");
    expect((await getEndoTreatment(f.ctx, id))!.gaps).toEqual(["noObturation"]);
    await recordEndoSession(f.ctx, id, session(f, { steps: ["irrigation", "obturation"], obturationTechnique: "warm_vertical", sealer: "resin", performedProcedureId: procedureId }));
    record = (await getEndoTreatment(f.ctx, id))!;
    expect(record.gaps).toEqual([]);
    expect(record.procedures.map((p) => p.id).sort()).toEqual([procedureId].sort());

    await expect(completeEndoTreatment(f.ctx, id, false)).rejects.toMatchObject({ code: "attestationRequired" });
    await completeEndoTreatment(f.ctx, id, true);
    record = (await getEndoTreatment(f.ctx, id))!;
    expect(record.treatment).toMatchObject({ status: "completed", completedOn: f.today, completedByUserId: f.ctx.userId });
    const findings = await f.asStaff((tx) => tx.select().from(odontogramFindings).where(eq(odontogramFindings.patientId, f.patientId)));
    expect(findings.filter((x) => x.toothNumber === "36").map((x) => [x.kind, x.performedProcedureId, x.observedOn])).toEqual([["root_canal", procedureId, f.today]]);

    // Completed: neither the service nor the database changes it, its canals or its sessions.
    await expect(saveEndoCanal(f.ctx, id, canal("MB", 190))).rejects.toMatchObject({ code: "notOpen" });
    await expect(recordEndoSession(f.ctx, id, session(f))).rejects.toMatchObject({ code: "notOpen" });
    await expectDbError(f.asStaff((tx) => tx.update(endoCanals).set({ workingLengthTenths: 190 }).where(eq(endoCanals.treatmentId, id))), /endodontic treatment is not open/);
    await expectDbError(f.asStaff((tx) => tx.update(endoSessions).set({ enteredInError: true, errorReason: "x" }).where(eq(endoSessions.treatmentId, id))), /endodontic treatment is not open/);
    await expectDbError(f.asStaff((tx) => tx.update(endoTreatments).set({ note: "réécrit" }).where(eq(endoTreatments.id, id))), /completed endodontic treatment cannot change/);
    await expectDbError(f.asStaff((tx) => tx.update(endoTreatments).set({ status: "open" }).where(eq(endoTreatments.id, id))), /completed endodontic treatment cannot change/);
    for (const table of [endoSessions, endoCanals] as const) {
      await expectDbError(f.asStaff((tx) => tx.delete(table).where(eq(table.treatmentId, id))), /permission denied/);
    }
    await expectDbError(f.asStaff((tx) => tx.delete(endoTreatments).where(eq(endoTreatments.id, id))), /permission denied/);

    await expect(markEndoTreatmentInError(f.ctx, id, " ")).rejects.toMatchObject({ code: "reasonRequired" });
    await markEndoTreatmentInError(f.ctx, id, "Mauvais patient");
    expect((await getEndoTreatment(f.ctx, id))!.treatment).toMatchObject({ status: "entered_in_error", closingReason: "Mauvais patient" });
    await expectDbError(f.asStaff((tx) => tx.update(endoTreatments).set({ closingReason: "autre" }).where(eq(endoTreatments.id, id))), /closed endodontic treatment cannot change/);

    const audits = await f.asStaff((tx) => tx.select({ action: auditEvents.action }).from(auditEvents)
      .where(and(eq(auditEvents.organizationId, f.ctx.organizationId), eq(auditEvents.patientId, f.patientId))));
    const actions = audits.map((a) => a.action);
    for (const action of ["endodontic.treatment_opened", "endodontic.session_recorded", "endodontic.session_entered_in_error",
      "endodontic.treatment_completed", "endodontic.treatment_entered_in_error", "odontogram.finding_created"]) {
      expect(actions).toContain(action);
    }
  });

  it("keeps sessions immutable, abandons with a reason, and lists treatments with their progress", async () => {
    const f = await setup("Cabinet Endo B");
    const first = await createEndoTreatment(f.ctx, f.patientId, opening(f, "11"));
    await saveEndoCanal(f.ctx, first, { ...canal("MB", 230), name: "MB" });
    await recordEndoSession(f.ctx, first, session(f));
    const [row] = await f.asStaff((tx) => tx.select().from(endoSessions).where(eq(endoSessions.treatmentId, first)));
    await expectDbError(f.asStaff((tx) => tx.update(endoSessions).set({ note: "réécrit" }).where(eq(endoSessions.id, row!.id))), /endodontic session cannot change/);
    await expectDbError(f.asStaff((tx) => tx.update(endoCanals).set({ name: "D" }).where(eq(endoCanals.treatmentId, first))), /endodontic canal cannot move/);
    await expectDbError(f.asStaff((tx) => tx.insert(endoTreatments).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, toothNumber: "21", kind: "initial", startedOn: f.today,
      providerId: f.providerId, status: "completed", completedOn: f.today, completedByUserId: f.ctx.userId, completedAt: new Date(), createdByUserId: f.ctx.userId,
    })), /endodontic treatment starts open/);

    await expect(abandonEndoTreatment(f.ctx, first, "")).rejects.toMatchObject({ code: "reasonRequired" });
    await abandonEndoTreatment(f.ctx, first, "Extraction");
    await expect(markEndoTreatmentInError(f.ctx, first, "x")).rejects.toMatchObject({ code: "notCompleted" });
    // Once stopped, the same tooth can be treated again.
    const second = await createEndoTreatment(f.ctx, f.patientId, { ...opening(f, "11"), kind: "retreatment" });
    const list = await listEndoTreatments(f.ctx, f.patientId);
    expect(list.map((t) => [t.id, t.status, t.canalCount, t.sessionCount])).toEqual(expect.arrayContaining([
      [first, "abandoned", 1, 1], [second, "open", 0, 0],
    ]));
    // A retreatment on a tooth already shown as treated adds no second finding.
    await saveEndoCanal(f.ctx, second, { ...canal("MB", 230) });
    await recordEndoSession(f.ctx, second, session(f, { steps: ["removal", "obturation"], obturationTechnique: "cold_lateral" }));
    await f.asStaff((tx) => tx.insert(odontogramFindings).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, toothNumber: "11", kind: "root_canal", observedOn: f.today,
      providerId: f.providerId, createdByUserId: f.ctx.userId,
    }));
    await completeEndoTreatment(f.ctx, second, true);
    const findings = await getCurrentOdontogramFindings(f.ctx, f.patientId);
    expect(findings.filter((x) => x.toothNumber === "11" && x.kind === "root_canal")).toHaveLength(1);
  });

  it("follows the dental roles and keeps every clinic's records apart", async () => {
    const f = await setup("Cabinet Endo C");
    const assistant = { ...contextFor(f.ctx, "assistant"), membershipId: f.providerId };
    const id = await createEndoTreatment(assistant, f.patientId, opening(f));
    await saveEndoCanal(assistant, id, canal("MB", 200));
    await recordEndoSession(assistant, id, session(f, { steps: ["obturation"], obturationTechnique: "single_cone" }));
    await expect(completeEndoTreatment(assistant, id, true)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listEndoTreatments(contextFor(f.ctx, "receptionist"), f.patientId)).rejects.toBeInstanceOf(ForbiddenError);
    const medical = { ...f.ctx, organization: { ...f.ctx.organization, practiceSpecialties: ["general_medicine" as const] } };
    await expect(createEndoTreatment(medical, f.patientId, opening(f, "11"))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createEndoTreatment(f.ctx, f.patientId, { ...opening(f, "11"), startedOn: addDays(f.today, 1) })).rejects.toMatchObject({ code: "futureDate" });

    const other = await setup("Cabinet Endo D");
    expect(await getEndoTreatment(other.ctx, id)).toBeNull();
    expect(await listEndoTreatments(other.ctx, f.patientId)).toEqual([]);
    await expect(createEndoTreatment(other.ctx, f.patientId, opening(other))).rejects.toMatchObject({ code: "patientUnavailable" });
    await expect(saveEndoCanal(other.ctx, id, canal("D", 200))).rejects.toMatchObject({ code: "treatmentUnavailable" });
    await expectDbError(other.asStaff((tx) => tx.insert(endoTreatments).values({
      organizationId: other.ctx.organizationId, patientId: f.patientId, toothNumber: "11", kind: "initial", startedOn: other.today,
      providerId: other.providerId, createdByUserId: other.ctx.userId,
    })), /endodontic treatment patient does not belong to organization/);
    await expectDbError(f.asStaff((tx) => tx.insert(endoTreatments).values({
      organizationId: f.ctx.organizationId, patientId: f.patientId, toothNumber: "11", kind: "initial", startedOn: f.today,
      providerId: other.providerId, createdByUserId: f.ctx.userId,
    })), /endodontic treatment practitioner does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(endoCanals).values({
      organizationId: other.ctx.organizationId, treatmentId: id, name: "D", updatedByUserId: other.ctx.userId,
    })), /endodontic treatment does not belong to organization/);
    await expectDbError(other.asStaff((tx) => tx.insert(endoSessions).values({
      organizationId: other.ctx.organizationId, treatmentId: id, performedOn: other.today, providerId: other.providerId,
      steps: ["access"], createdByUserId: other.ctx.userId,
    })), /endodontic treatment does not belong to organization/);
    // A session cannot name another patient's procedure, even in the same clinic.
    const otherPatient = await createPatient(f.ctx, { ...patientInput, firstName: "Samir" }, { confirmNotDuplicate: true }) as { id: string };
    const foreignProcedure = await f.procedureOn("36", otherPatient.id);
    await expect(recordEndoSession(f.ctx, id, session(f, { performedProcedureId: foreignProcedure }))).rejects.toMatchObject({ code: "procedureUnavailable" });
    await expectDbError(f.asStaff((tx) => tx.insert(endoSessions).values({
      organizationId: f.ctx.organizationId, treatmentId: id, performedOn: f.today, providerId: f.providerId,
      performedProcedureId: foreignProcedure, steps: ["access"], createdByUserId: f.ctx.userId,
    })), /endodontic session procedure does not belong to the patient/);

    // Without dentistry the database hides the records.
    await f.asStaff((tx) => tx.update(organizations).set({ practiceSpecialties: ["general_medicine"] }).where(eq(organizations.id, f.ctx.organizationId)));
    expect(await f.asStaff((tx) => tx.select().from(endoTreatments))).toEqual([]);
    expect(await f.asStaff((tx) => tx.select().from(endoSessions))).toEqual([]);
  });
});
