import "server-only";

import { desc, eq } from "drizzle-orm";
import { audit } from "@/server/audit";
import { tenantTx, type ClinicContext } from "@/server/auth/context";
import { educationSessions, memberships, ramadanPlans } from "@/server/db/schema";
import { EDUCATION_TOPICS, type EducationTopic, type RamadanDecision, type RamadanRiskCategory } from "../codes";
import {
  coveredTopics, currentOrNextRamadan, DIABETES_PROGRAMS, plannableRamadanYears, plansInForce, type RamadanPeriod,
} from "../diabetes";
import type { EducationSessionInput, RamadanPlanInput } from "../schemas/follow-up";
import {
  activeProvider, checkPastDate, decideAccess, FollowUpError, openPlan, readAccess, recordAccess, staff,
} from "./follow-up";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSIONS_SHOWN = 8;

/** Records an education session given on an open diabetes plan. Educators and assistants record it too. */
export async function addEducationSession(ctx: ClinicContext, patientId: string, input: EducationSessionInput, today: string) {
  recordAccess(ctx);
  checkPastDate(input.givenOn, today, "givenOn");
  return tenantTx(ctx, async (tx) => {
    const plan = await openPlan(tx, ctx, patientId, input.carePlanId);
    if (!DIABETES_PROGRAMS.includes(plan.program)) throw new FollowUpError("notDiabetesPlan");
    await activeProvider(tx, input.providerId);
    const [session] = await tx.insert(educationSessions).values({
      organizationId: ctx.organizationId,
      patientId,
      carePlanId: input.carePlanId,
      givenOn: input.givenOn,
      topics: EDUCATION_TOPICS.filter((topic) => input.topics.includes(topic)),
      otherTopic: input.otherTopic,
      note: input.note,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: educationSessions.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.education_recorded", entityType: "education_session", entityId: session!.id, patientId,
      metadata: { carePlanId: input.carePlanId, topics: input.topics.length },
    });
    return session!.id;
  });
}

export async function markEducationSessionInError(ctx: ClinicContext, sessionId: string, reason: string) {
  recordAccess(ctx);
  if (!UUID.test(sessionId)) throw new FollowUpError("entryUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [session] = await tx.select({ patientId: educationSessions.patientId, carePlanId: educationSessions.carePlanId, enteredInError: educationSessions.enteredInError })
      .from(educationSessions).where(eq(educationSessions.id, sessionId)).limit(1).for("update");
    if (!session || session.enteredInError) throw new FollowUpError("entryUnavailable");
    await tx.update(educationSessions).set({ enteredInError: true, errorReason: reason }).where(eq(educationSessions.id, sessionId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.education_entered_in_error", entityType: "education_session", entityId: sessionId,
      patientId: session.patientId, metadata: { carePlanId: session.carePlanId },
    });
    return session.patientId;
  });
}

/**
 * Records the fasting plan of a Ramadan on an open diabetes plan: a practitioner's decision. A plan already recorded for
 * that Ramadan stays in the file, replaced by this one.
 */
export async function addRamadanPlan(ctx: ClinicContext, patientId: string, input: RamadanPlanInput, today: string) {
  decideAccess(ctx);
  checkPastDate(input.discussedOn, today, "discussedOn");
  if (!plannableRamadanYears(today).includes(input.hijriYear)) throw new FollowUpError("ramadanYear", "hijriYear");
  return tenantTx(ctx, async (tx) => {
    const plan = await openPlan(tx, ctx, patientId, input.carePlanId);
    if (!DIABETES_PROGRAMS.includes(plan.program)) throw new FollowUpError("notDiabetesPlan");
    await activeProvider(tx, input.providerId);
    const [ramadan] = await tx.insert(ramadanPlans).values({
      organizationId: ctx.organizationId,
      patientId,
      carePlanId: input.carePlanId,
      hijriYear: input.hijriYear,
      discussedOn: input.discussedOn,
      riskCategory: input.riskCategory,
      riskSource: input.riskSource,
      decision: input.decision,
      treatmentChanges: input.treatmentChanges,
      monitoring: input.monitoring,
      breakFast: input.breakFast,
      providerId: input.providerId,
      createdByUserId: ctx.userId,
    }).returning({ id: ramadanPlans.id });
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.ramadan_plan_recorded", entityType: "ramadan_plan", entityId: ramadan!.id, patientId,
      metadata: { carePlanId: input.carePlanId, hijriYear: input.hijriYear },
    });
    return ramadan!.id;
  });
}

export async function markRamadanPlanInError(ctx: ClinicContext, planId: string, reason: string) {
  decideAccess(ctx);
  if (!UUID.test(planId)) throw new FollowUpError("entryUnavailable");
  return tenantTx(ctx, async (tx) => {
    const [plan] = await tx.select({ patientId: ramadanPlans.patientId, carePlanId: ramadanPlans.carePlanId, enteredInError: ramadanPlans.enteredInError })
      .from(ramadanPlans).where(eq(ramadanPlans.id, planId)).limit(1).for("update");
    if (!plan || plan.enteredInError) throw new FollowUpError("entryUnavailable");
    await tx.update(ramadanPlans).set({ enteredInError: true, errorReason: reason }).where(eq(ramadanPlans.id, planId));
    await audit(tx, {
      ...staff(ctx), action: "general_medicine.ramadan_plan_entered_in_error", entityType: "ramadan_plan", entityId: planId,
      patientId: plan.patientId, metadata: { carePlanId: plan.carePlanId },
    });
    return plan.patientId;
  });
}

export type EducationSessionView = {
  id: string;
  givenOn: string;
  topics: EducationTopic[];
  otherTopic: string | null;
  note: string | null;
  providerName: string;
  providerTitle: string | null;
  enteredInError: boolean;
  errorReason: string | null;
};

export type RamadanPlanView = {
  id: string;
  hijriYear: number;
  discussedOn: string;
  riskCategory: RamadanRiskCategory;
  riskSource: string;
  decision: RamadanDecision;
  treatmentChanges: string | null;
  monitoring: string | null;
  breakFast: string | null;
  providerName: string;
  providerTitle: string | null;
  enteredInError: boolean;
  errorReason: string | null;
  /** A later valid plan for the same Ramadan replaces this one. */
  replaced: boolean;
};

export type DiabetesLogsView = {
  education: {
    sessions: EducationSessionView[];
    sessionCount: number;
    /** The latest valid session. */
    last: EducationSessionView | null;
    /** Topics of the list covered by valid sessions. */
    covered: EducationTopic[];
  };
  ramadan: {
    /** The Ramadan in progress or the next one. */
    period: RamadanPeriod;
    /** The plan in force for that Ramadan. */
    current: RamadanPlanView | null;
    /** Every plan, newest Ramadan first; the current one included. */
    plans: RamadanPlanView[];
    /** Years a new plan can be made for. */
    years: number[];
  };
};

export type PatientDiabetesLogs = {
  /** Logs by follow-up plan id, for diabetes plans and any plan with a session or a Ramadan plan. */
  byPlan: Record<string, DiabetesLogsView>;
  period: RamadanPeriod;
};

/** Education sessions and Ramadan plans of the patient's open follow-up plans. */
export async function getDiabetesLogs(ctx: ClinicContext, patientId: string, today: string,
  plans: ReadonlyArray<{ carePlanId: string; program: string }>): Promise<PatientDiabetesLogs> {
  readAccess(ctx);
  const period = currentOrNextRamadan(today);
  const years = plannableRamadanYears(today);
  if (!UUID.test(patientId) || !plans.length) return { byPlan: {}, period };
  return tenantTx(ctx, async (tx) => {
    const [sessionRows, planRows] = await Promise.all([
      tx.select({ row: educationSessions, providerName: memberships.displayName, providerTitle: memberships.title })
        .from(educationSessions).innerJoin(memberships, eq(memberships.id, educationSessions.providerId))
        .where(eq(educationSessions.patientId, patientId))
        .orderBy(desc(educationSessions.givenOn), desc(educationSessions.createdAt)),
      tx.select({ row: ramadanPlans, providerName: memberships.displayName, providerTitle: memberships.title })
        .from(ramadanPlans).innerJoin(memberships, eq(memberships.id, ramadanPlans.providerId))
        .where(eq(ramadanPlans.patientId, patientId))
        .orderBy(desc(ramadanPlans.hijriYear), desc(ramadanPlans.createdAt)),
    ]);
    const byPlan: Record<string, DiabetesLogsView> = {};
    for (const plan of plans) {
      const sessions: EducationSessionView[] = sessionRows.filter(({ row }) => row.carePlanId === plan.carePlanId)
        .map(({ row, providerName, providerTitle }) => ({
          id: row.id, givenOn: row.givenOn, topics: row.topics as EducationTopic[], otherTopic: row.otherTopic, note: row.note,
          providerName, providerTitle, enteredInError: row.enteredInError, errorReason: row.errorReason,
        }));
      const own = planRows.filter(({ row }) => row.carePlanId === plan.carePlanId);
      const inForce = plansInForce(own.map(({ row }) => row));
      const ramadan: RamadanPlanView[] = own.map(({ row, providerName, providerTitle }) => ({
        id: row.id, hijriYear: row.hijriYear, discussedOn: row.discussedOn, riskCategory: row.riskCategory as RamadanRiskCategory,
        riskSource: row.riskSource, decision: row.decision as RamadanDecision, treatmentChanges: row.treatmentChanges,
        monitoring: row.monitoring, breakFast: row.breakFast, providerName, providerTitle, enteredInError: row.enteredInError,
        errorReason: row.errorReason, replaced: !row.enteredInError && inForce.get(row.hijriYear) !== row.id,
      }));
      if (!DIABETES_PROGRAMS.includes(plan.program as never) && !sessions.length && !ramadan.length) continue;
      byPlan[plan.carePlanId] = {
        education: {
          sessions: sessions.slice(0, SESSIONS_SHOWN),
          sessionCount: sessions.length,
          last: sessions.find((session) => !session.enteredInError) ?? null,
          covered: coveredTopics(sessions, EDUCATION_TOPICS),
        },
        ramadan: {
          period,
          current: ramadan.find((item) => item.id === inForce.get(period.year)) ?? null,
          plans: ramadan,
          years,
        },
      };
    }
    return { byPlan, period };
  });
}
