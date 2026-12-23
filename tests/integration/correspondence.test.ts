import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  createReferral,
  listCorrespondents,
  listOpenReferrals,
  listPatientReferrals,
  recordReferralEvent,
  saveCorrespondent,
  setCorrespondentActive,
  type CorrespondentInput,
} from "@/features/correspondence/server";
import { createPatient } from "@/features/patients/server";
import { getProcedureEntrySupport } from "@/features/procedures/server";
import { addDays, todayInZone } from "@/lib/dates";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, correspondents, patientReferralEvents, patientReferrals } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const patientInput = {
  firstName: "Karim", lastName: "Orientation", firstNameAr: null, lastNameAr: null,
  sex: "male" as const, birthDate: "1972-03-02", birthDatePrecision: "exact" as const, phone: null, phoneAlt: null,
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
const actionsOf = (ctx: ClinicContext) => withDbContext({ organizationId: ctx.organizationId, actorType: "system" }, (tx) =>
  tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents).where(eq(auditEvents.organizationId, ctx.organizationId)));

const cardiologist: CorrespondentInput = {
  kind: "doctor", name: "Dr Benali Samir", specialty: "Cardiologie", wilayaCode: "16",
  address: "12 rue Didouche Mourad, Alger", phone: "0550 12 34 56", email: "cabinet.benali@example.test", notes: null,
};

describe("correspondent directory", () => {
  it("adds, edits, archives and restores correspondents; checks its fields; needs clinical write", async () => {
    const f = await setup("Cabinet annuaire");
    const id = await saveCorrespondent(f.ctx, null, cardiologist);
    await saveCorrespondent(f.ctx, id, { ...cardiologist, phone: "0661 00 00 00" });
    let list = await listCorrespondents(f.ctx);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: "Dr Benali Samir", phone: "0661 00 00 00", wilayaCode: "16", isActive: true, referrals: 0 });

    await expect(saveCorrespondent(f.ctx, null, { ...cardiologist, email: "pas-une-adresse" })).rejects.toMatchObject({ code: "emailInvalid" });
    await expect(saveCorrespondent(f.ctx, null, { ...cardiologist, wilayaCode: "99" })).rejects.toMatchObject({ code: "invalid" });
    await expect(saveCorrespondent(f.ctx, null, { ...cardiologist, name: "  " })).rejects.toMatchObject({ code: "nameRequired" });
    await expect(saveCorrespondent(f.ctx, null, { ...cardiologist, kind: "pharmacy" })).rejects.toMatchObject({ code: "invalid" });

    await setCorrespondentActive(f.ctx, id, false);
    expect(await listCorrespondents(f.ctx)).toHaveLength(0);
    expect((await listCorrespondents(f.ctx, { includeInactive: true }))[0]!.isActive).toBe(false);
    await expect(setCorrespondentActive(f.ctx, id, false)).rejects.toMatchObject({ code: "correspondentUnavailable" });
    await setCorrespondentActive(f.ctx, id, true);
    list = await listCorrespondents(f.ctx);
    expect(list[0]!.isActive).toBe(true);

    const reception = { ...contextFor({ userId: f.ctx.userId, organizationId: f.ctx.organizationId }, "receptionist") };
    await expect(saveCorrespondent(reception, null, cardiologist)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listCorrespondents(reception)).rejects.toBeInstanceOf(ForbiddenError);

    // Never deleted: referrals point to it.
    await expectDbError(
      withDbContext(asStaff(f.ctx), (tx) => tx.delete(correspondents).where(eq(correspondents.id, id))),
      /permission denied|not allowed|delete/i,
    );
    const actions = (await actionsOf(f.ctx)).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["correspondent.created", "correspondent.updated", "correspondent.archived", "correspondent.restored"]));
  });
});

describe("patient referrals", () => {
  it("follows an outgoing referral forward only, from sent to report received", async () => {
    const f = await setup("Cabinet orientation sortante");
    const correspondentId = await saveCorrespondent(f.ctx, null, cardiologist);
    const referralId = await createReferral(f.ctx, f.patientId, {
      direction: "outgoing", urgency: "urgent", reason: "Souffle systolique à explorer", correspondentId,
    });
    let [row] = await listPatientReferrals(f.ctx, f.patientId);
    expect(row).toMatchObject({
      direction: "outgoing", urgency: "urgent", status: "created", referredOn: f.today, nextSteps: ["sent", "seen", "report_received", "cancelled"],
      correspondent: { id: correspondentId, name: "Dr Benali Samir", specialty: "Cardiologie", kind: "doctor" },
    });
    expect((await listOpenReferrals(f.ctx)).awaitingReport).toHaveLength(0);

    await recordReferralEvent(f.ctx, referralId, { kind: "sent" });
    expect((await listOpenReferrals(f.ctx)).awaitingReport.map((r) => r.id)).toEqual([referralId]);
    // A step may be skipped, never undone or repeated.
    await recordReferralEvent(f.ctx, referralId, { kind: "report_received", note: "Échographie cardiaque normale" });
    await expect(recordReferralEvent(f.ctx, referralId, { kind: "seen" })).rejects.toMatchObject({ code: "stepUnavailable" });
    await expect(recordReferralEvent(f.ctx, referralId, { kind: "cancelled", note: "Erreur" })).rejects.toMatchObject({ code: "stepUnavailable" });
    [row] = await listPatientReferrals(f.ctx, f.patientId);
    expect(row).toMatchObject({ status: "report_received", nextSteps: [] });
    expect(row!.events.map((e) => e.kind)).toEqual(["sent", "report_received"]);
    expect((await listOpenReferrals(f.ctx)).awaitingReport).toHaveLength(0);
    expect((await listCorrespondents(f.ctx))[0]!.referrals).toBe(1);

    // The directory entry may be renamed; the referral keeps the name of its day.
    await saveCorrespondent(f.ctx, correspondentId, { ...cardiologist, name: "Dr S. Benali" });
    expect((await listPatientReferrals(f.ctx, f.patientId))[0]!.correspondent!.name).toBe("Dr Benali Samir");

    // Rows are append-only.
    await expectDbError(
      withDbContext(asStaff(f.ctx), (tx) => tx.update(patientReferrals).set({ reason: "x" }).where(eq(patientReferrals.id, referralId))),
      /append-only|permission denied|not allowed/i,
    );
    await expectDbError(
      withDbContext(asStaff(f.ctx), (tx) => tx.delete(patientReferralEvents).where(eq(patientReferralEvents.referralId, referralId))),
      /append-only|permission denied|not allowed/i,
    );
    const audit = await actionsOf(f.ctx);
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["patient_referral.created", "patient_referral.sent", "patient_referral.report_received"]));
    // No clinical content in the audit trail.
    expect(JSON.stringify(audit)).not.toContain("Souffle");
    expect(JSON.stringify(audit)).not.toContain("Échographie");
  });

  it("records an incoming referral from a typed name, checks dates and reasons, and cancels with a reason", async () => {
    const f = await setup("Cabinet orientation entrante");
    await expect(createReferral(f.ctx, f.patientId, { direction: "incoming", reason: "Avis" })).rejects.toMatchObject({ code: "correspondentRequired" });
    await expect(createReferral(f.ctx, f.patientId, { direction: "incoming", reason: " ", correspondentName: "Dr Haddad" })).rejects.toMatchObject({ code: "reasonRequired" });
    await expect(
      createReferral(f.ctx, f.patientId, { direction: "incoming", reason: "Avis", correspondentName: "Dr Haddad", referredOn: addDays(f.today, 1) }),
    ).rejects.toMatchObject({ code: "dateInvalid" });

    const referralId = await createReferral(f.ctx, f.patientId, {
      direction: "incoming", reason: "Douleurs thoraciques atypiques", correspondentName: "Dr Haddad (médecin traitant)",
      referredOn: addDays(f.today, -3), providerId: f.ctx.membershipId,
    });
    await expect(recordReferralEvent(f.ctx, referralId, { kind: "sent" })).rejects.toMatchObject({ code: "stepUnavailable" });
    await expect(recordReferralEvent(f.ctx, referralId, { kind: "seen", occurredOn: addDays(f.today, -5) })).rejects.toMatchObject({ code: "dateBeforeReferral" });
    await recordReferralEvent(f.ctx, referralId, { kind: "seen", occurredOn: addDays(f.today, -1) });
    await expect(recordReferralEvent(f.ctx, referralId, { kind: "cancelled" })).rejects.toMatchObject({ code: "reasonRequired" });
    await recordReferralEvent(f.ctx, referralId, { kind: "cancelled", note: "Le patient a choisi un autre cabinet" });
    const [row] = await listPatientReferrals(f.ctx, f.patientId);
    expect(row).toMatchObject({ direction: "incoming", status: "cancelled", nextSteps: [], correspondent: { id: null, name: "Dr Haddad (médecin traitant)" } });
    expect(row!.provider).toContain("Test");
  });

  it("sends an internal referral to another specialty of the clinic, answered by that specialty", async () => {
    const f = await setup("Polyclinique interne");
    const poly: ClinicContext = { ...f.ctx, organization: { ...f.ctx.organization, practiceSpecialties: ["dentistry", "general_medicine"] } };
    await expect(createReferral(f.ctx, f.patientId, { direction: "internal", reason: "Bilan", toSpecialty: "general_medicine" }))
      .rejects.toMatchObject({ code: "specialtyRequired" });
    await expect(createReferral(poly, f.patientId, { direction: "internal", reason: "Bilan", toSpecialty: "general_medicine", toProviderId: poly.membershipId }))
      .rejects.toMatchObject({ code: "selfReferral" });
    const referralId = await createReferral(poly, f.patientId, {
      direction: "internal", reason: "Bilan avant extraction sous anticoagulant", toSpecialty: "general_medicine",
    });
    // The referring dentist does not see it as something to answer; a general practitioner does.
    expect((await listOpenReferrals(poly)).toAnswer).toHaveLength(0);
    const doctor: ClinicContext = { ...poly, membershipId: crypto.randomUUID(), practiceSpecialties: ["general_medicine"], activeSpecialty: "general_medicine" };
    const open = await listOpenReferrals(doctor);
    expect(open.toAnswer.map((r) => [r.id, r.patientName])).toEqual([[referralId, "ORIENTATION Karim"]]);

    await recordReferralEvent(doctor, referralId, { kind: "seen" });
    await recordReferralEvent(doctor, referralId, { kind: "report_sent", note: "INR à 2,4 : extraction possible" });
    expect((await listOpenReferrals(doctor)).toAnswer).toHaveLength(0);
    const [row] = await listPatientReferrals(poly, f.patientId);
    expect(row).toMatchObject({ direction: "internal", toSpecialty: "general_medicine", status: "report_sent", correspondent: null });
  });

  it("keeps each clinic's directory and referrals to itself", async () => {
    const a = await setup("Cabinet A orientations");
    const b = await setup("Cabinet B orientations");
    const correspondentId = await saveCorrespondent(a.ctx, null, cardiologist);
    const referralId = await createReferral(a.ctx, a.patientId, { direction: "outgoing", reason: "Avis", correspondentId });

    expect(await listCorrespondents(b.ctx)).toHaveLength(0);
    expect(await listPatientReferrals(b.ctx, a.patientId)).toHaveLength(0);
    await expect(createReferral(b.ctx, b.patientId, { direction: "outgoing", reason: "Avis", correspondentId })).rejects.toMatchObject({ code: "correspondentUnavailable" });
    await expect(recordReferralEvent(b.ctx, referralId, { kind: "sent" })).rejects.toMatchObject({ code: "referralUnavailable" });
    await expect(saveCorrespondent(b.ctx, correspondentId, cardiologist)).rejects.toMatchObject({ code: "correspondentUnavailable" });

    // The database refuses links across clinics even when the service is bypassed.
    await expectDbError(
      withDbContext(asStaff(b.ctx), (tx) => tx.insert(patientReferrals).values({
        organizationId: b.ctx.organizationId, patientId: b.patientId, direction: "outgoing", correspondentId,
        correspondentName: "x", reason: "x", referredOn: b.today, createdByUserId: b.ctx.userId,
      })),
      /correspondent does not belong|violates foreign key|row-level security/i,
    );
    await expectDbError(
      withDbContext(asStaff(b.ctx), (tx) => tx.insert(patientReferrals).values({
        organizationId: b.ctx.organizationId, patientId: a.patientId, direction: "incoming",
        correspondentName: "x", reason: "x", referredOn: b.today, createdByUserId: b.ctx.userId,
      })),
      /patient does not belong|violates foreign key|row-level security/i,
    );
    const [count] = await withDbContext(asStaff(b.ctx), (tx) =>
      tx.select({ n: sql<number>`count(*)::int` }).from(patientReferrals).where(and(eq(patientReferrals.id, referralId))));
    expect(Number(count!.n)).toBe(0);
  });
});
