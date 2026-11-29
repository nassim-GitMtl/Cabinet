/**
 * One status per appointment line, so the agenda reads at a glance. The visit (arrived → completed) wins once the
 * patient is here; before that, lateness and then the confirmation. Colour always comes with a word.
 */
export type AppointmentTone = "positive" | "attention" | "negative" | "neutral" | "done";

export type AppointmentStatusInput = {
  confirmationStatus: "pending" | "confirmed" | "declined" | "reschedule_requested";
  visitStatus: "not_arrived" | "arrived" | "waiting" | "in_treatment" | "completed";
  late?: boolean;
};

/** `key` is a message key under `agenda`. */
export function appointmentStatus(item: AppointmentStatusInput): { key: string; tone: AppointmentTone } {
  switch (item.visitStatus) {
    case "completed": return { key: "visit.completed", tone: "done" };
    case "in_treatment": return { key: "visit.in_treatment", tone: "positive" };
    case "waiting": return { key: "visit.waiting", tone: "attention" };
    case "arrived": return { key: "visit.arrived", tone: "attention" };
    case "not_arrived": break;
  }
  if (item.confirmationStatus === "declined") return { key: "confirmation.declined", tone: "negative" };
  if (item.late) return { key: "late", tone: "negative" };
  if (item.confirmationStatus === "confirmed") return { key: "confirmation.confirmed", tone: "positive" };
  if (item.confirmationStatus === "reschedule_requested") return { key: "confirmation.reschedule_requested", tone: "attention" };
  return { key: "confirmation.pending", tone: "neutral" };
}

export const TONE_DOT: Record<AppointmentTone, string> = {
  positive: "bg-primary",
  attention: "bg-warning",
  negative: "bg-destructive",
  neutral: "border border-muted-foreground",
  done: "bg-muted-foreground/50",
};

export const TONE_TEXT: Record<AppointmentTone, string> = {
  positive: "text-primary",
  attention: "text-warning-foreground",
  negative: "text-destructive",
  neutral: "text-muted-foreground",
  done: "text-muted-foreground",
};

/** Not yet here, booked to start before `nowTime` (HH:MM, clinic time) on the clinic's today. */
export const isLate = (item: { visitStatus: string; startTime: string; date: string }, today: string, nowTime: string) =>
  item.visitStatus === "not_arrived" && item.date === today && item.startTime < nowTime;
