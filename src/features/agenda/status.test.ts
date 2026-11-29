import { describe, expect, it } from "vitest";
import { appointmentStatus, isLate } from "./status";

describe("appointment line status", () => {
  it("shows the visit once the patient is here, otherwise lateness then confirmation", () => {
    expect(appointmentStatus({ confirmationStatus: "confirmed", visitStatus: "completed" })).toEqual({ key: "visit.completed", tone: "done" });
    expect(appointmentStatus({ confirmationStatus: "pending", visitStatus: "waiting", late: true })).toEqual({ key: "visit.waiting", tone: "attention" });
    expect(appointmentStatus({ confirmationStatus: "confirmed", visitStatus: "not_arrived", late: true })).toEqual({ key: "late", tone: "negative" });
    expect(appointmentStatus({ confirmationStatus: "declined", visitStatus: "not_arrived", late: true })).toEqual({ key: "confirmation.declined", tone: "negative" });
    expect(appointmentStatus({ confirmationStatus: "reschedule_requested", visitStatus: "not_arrived" }).tone).toBe("attention");
    expect(appointmentStatus({ confirmationStatus: "pending", visitStatus: "not_arrived" })).toEqual({ key: "confirmation.pending", tone: "neutral" });
  });

  it("is late only today, before arrival, after the start time", () => {
    const item = { visitStatus: "not_arrived", startTime: "09:00", date: "2026-11-29" };
    expect(isLate(item, "2026-11-29", "09:05")).toBe(true);
    expect(isLate(item, "2026-11-29", "08:55")).toBe(false);
    expect(isLate(item, "2026-11-30", "09:05")).toBe(false);
    expect(isLate({ ...item, visitStatus: "arrived" }, "2026-11-29", "09:05")).toBe(false);
  });
});
