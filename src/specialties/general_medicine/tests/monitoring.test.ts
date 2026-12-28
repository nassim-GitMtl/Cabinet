import { describe, expect, it } from "vitest";
import { MEDICAL_STARTER_QUESTIONS, STARTER_QUESTIONS, starterQuestionsFor } from "@/features/health/starter-questionnaire";
import { CHRONIC_PROGRAMS } from "@/features/clinical-core/model";
import { PERMISSIONS, ROLE_TEMPLATES } from "@/server/authz/permissions";
import { CHECK_CODES, CHECK_INTERVALS, MAX_INTERVAL_MONTHS, MIN_INTERVAL_MONTHS } from "../codes";
import fr from "../messages/fr.json";
import { checkState, lastDone, nextDueDate, USUAL_CHECKS } from "../monitoring";
import { monitoringCheckSchema, monitoringIntervalSchema, monitoringRecordSchema } from "../schemas/monitoring";

const plan = "0190a4b2-6c1e-7d3a-9f00-4b5c6d7e8f90";
const provider = "0190a4b2-6c1e-7d3a-9f00-4b5c6d7e8f91";

describe("general medicine scheduled checks", () => {
  it("lists usual checks from the code list for every chronic programme, with a label for each code", () => {
    expect(Object.keys(USUAL_CHECKS).sort()).toEqual([...CHRONIC_PROGRAMS].sort());
    for (const codes of Object.values(USUAL_CHECKS)) {
      for (const code of codes) expect(CHECK_CODES).toContain(code);
      expect(codes).not.toContain("other");
    }
    for (const code of CHECK_CODES) expect(fr.monitoring.codes[code]).toBeTruthy();
    for (const months of CHECK_INTERVALS) expect(months >= MIN_INTERVAL_MONTHS && months <= MAX_INTERVAL_MONTHS).toBe(true);
  });

  it("dates the next check from the last valid record, or from the first date when never done", () => {
    expect(nextDueDate("2026-03-01", 3, null)).toBe("2026-03-01");
    expect(nextDueDate("2026-03-01", 3, "2026-05-10")).toBe("2026-08-10");
    // Month ends follow the calendar, as in the database.
    expect(nextDueDate("2026-01-01", 1, "2026-01-31")).toBe("2026-02-28");
    expect(lastDone([
      { doneOn: "2026-06-01", enteredInError: false },
      { doneOn: "2026-09-01", enteredInError: true },
      { doneOn: "2026-04-01", enteredInError: false },
    ])).toBe("2026-06-01");
    expect(lastDone([{ doneOn: "2026-06-01", enteredInError: true }])).toBeNull();
    expect(checkState("2026-12-27", "2026-12-28")).toBe("late");
    expect(checkState("2026-12-28", "2026-12-28")).toBe("due_soon");
    expect(checkState("2027-01-27", "2026-12-28")).toBe("due_soon");
    expect(checkState("2027-01-28", "2026-12-28")).toBe("ok");
  });

  it("requires a check, an interval chosen by the clinician and a name for any other check", () => {
    const base = { carePlanId: plan, code: "hba1c", intervalMonths: "3", startedOn: "2026-12-28", providerId: provider };
    expect(monitoringCheckSchema.parse({ ...base, customLabel: "ignoré" })).toEqual({ ...base, intervalMonths: 3, customLabel: null });
    const noInterval = monitoringCheckSchema.safeParse({ ...base, intervalMonths: "" });
    expect(noInterval.success ? null : noInterval.error.issues[0]!.message).toBe("required");
    for (const intervalMonths of ["0", "61", "2.5", "x"]) expect(monitoringCheckSchema.safeParse({ ...base, intervalMonths }).success).toBe(false);
    const unnamed = monitoringCheckSchema.safeParse({ ...base, code: "other", customLabel: "  " });
    expect(unnamed.success ? null : unnamed.error.issues.map((issue) => issue.path.join("."))).toEqual(["customLabel"]);
    expect(monitoringCheckSchema.parse({ ...base, code: "other", customLabel: " Holter " }).customLabel).toBe("Holter");
    expect(monitoringCheckSchema.safeParse({ ...base, code: "cholesterol" }).success).toBe(false);
    expect(monitoringCheckSchema.safeParse({ ...base, startedOn: "2026-02-30" }).success).toBe(false);
    expect(monitoringIntervalSchema.parse({ intervalMonths: "12" })).toEqual({ intervalMonths: 12 });
    expect(monitoringRecordSchema.parse({ doneOn: "2026-12-01", result: " ", providerId: provider })).toEqual({ doneOn: "2026-12-01", result: null, providerId: provider });
    expect(monitoringRecordSchema.safeParse({ doneOn: "2026-12-01", result: "x".repeat(501), providerId: provider }).success).toBe(false);
  });

  it("grants the module to medical practitioners and assistants only through their templates", () => {
    for (const key of ["general_medicine.read", "general_medicine.record", "general_medicine.sign", "general_medicine.manage"]) {
      expect(PERMISSIONS).toContain(key);
      expect(ROLE_TEMPLATES.practitioner.permissions).toContain(key);
    }
    expect(ROLE_TEMPLATES.clinical_assistant.permissions).toEqual(expect.arrayContaining(["general_medicine.read", "general_medicine.record"]));
    expect(ROLE_TEMPLATES.clinical_assistant.permissions).not.toContain("general_medicine.sign");
    for (const key of ["dentist", "hygienist", "assistant", "receptionist"] as const) {
      expect(ROLE_TEMPLATES[key].permissions.filter((p) => p.startsWith("general_medicine."))).toEqual([]);
    }
  });

  it("gives medical clinics a starter questionnaire without dental wording", () => {
    expect(starterQuestionsFor(["dentistry"])).toBe(STARTER_QUESTIONS);
    expect(starterQuestionsFor(["dentistry", "general_medicine"])).toBe(STARTER_QUESTIONS);
    expect(starterQuestionsFor(["general_medicine"])).toBe(MEDICAL_STARTER_QUESTIONS);
    expect(MEDICAL_STARTER_QUESTIONS.map((q) => q.id)).toEqual(STARTER_QUESTIONS.map((q) => q.id));
    for (const question of MEDICAL_STARTER_QUESTIONS) {
      for (const text of Object.values(question.label)) expect(text).not.toMatch(/dent|dental|أسنان/i);
    }
  });
});
