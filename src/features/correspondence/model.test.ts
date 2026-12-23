import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CORRESPONDENT_KINDS,
  looksLikeEmail,
  nextReferralSteps,
  REFERRAL_DIRECTIONS,
  REFERRAL_EVENT_KINDS,
  referralStatus,
  URGENCIES,
} from "./model";

const messages = (lang: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${lang}.json`), "utf8")).correspondence as Record<string, Record<string, unknown>>;
const get = (obj: unknown, key: string) => key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);

describe("referral steps", () => {
  it("starts with every step of its direction, and a cancellation", () => {
    expect(nextReferralSteps("outgoing", [])).toEqual(["sent", "seen", "report_received", "cancelled"]);
    expect(nextReferralSteps("incoming", [])).toEqual(["seen", "report_sent", "cancelled"]);
    expect(nextReferralSteps("internal", [])).toEqual(["seen", "report_sent", "cancelled"]);
    expect(referralStatus([])).toBe("created");
  });

  it("only moves forward, may skip a step, and closes with the report", () => {
    expect(nextReferralSteps("outgoing", [{ kind: "sent" }])).toEqual(["seen", "report_received", "cancelled"]);
    expect(nextReferralSteps("outgoing", [{ kind: "seen" }])).toEqual(["report_received", "cancelled"]);
    expect(nextReferralSteps("outgoing", [{ kind: "sent" }, { kind: "report_received" }])).toEqual([]);
    expect(nextReferralSteps("internal", [{ kind: "report_sent" }])).toEqual([]);
    expect(referralStatus([{ kind: "sent" }, { kind: "seen" }])).toBe("seen");
  });

  it("stops everything once cancelled", () => {
    expect(referralStatus([{ kind: "sent" }, { kind: "cancelled" }])).toBe("cancelled");
    expect(nextReferralSteps("outgoing", [{ kind: "sent" }, { kind: "cancelled" }])).toEqual([]);
  });

  it("checks e-mail addresses lightly", () => {
    expect(looksLikeEmail("cabinet@example.dz")).toBe(true);
    expect(looksLikeEmail("cabinet@example")).toBe(false);
    expect(looksLikeEmail("pas une adresse")).toBe(false);
  });
});

describe("correspondence labels", () => {
  const server = readFileSync(path.join(process.cwd(), "src/features/correspondence/server.ts"), "utf8");
  const codes = [...new Set([...server.matchAll(/CorrespondenceError\("([a-zA-Z]+)"\)/g), ...server.matchAll(/idOf\([^,]+, "([a-zA-Z]+)"\)/g)].map((m) => m[1]!))];

  it.each(["fr", "en", "ar"])("names every kind, direction, status, step and error in %s", (lang) => {
    const m = messages(lang);
    const keys = [
      ...CORRESPONDENT_KINDS.flatMap((k) => [`kinds.${k}`, `kindsPlural.${k}`]),
      ...REFERRAL_DIRECTIONS.flatMap((d) => [`directions.${d}`, `status.created_${d}`, `referrals.directionHint.${d}`]),
      ...URGENCIES.map((u) => `urgency.${u}`),
      ...REFERRAL_EVENT_KINDS.flatMap((k) => [`status.${k}`, `events.action.${k}`, `events.done.${k}`, `events.save.${k}`, `events.title.${k}`, `events.description.${k}`]),
      ...codes.map((c) => `errors.${c}`),
    ];
    expect(codes.length).toBeGreaterThan(10);
    expect(keys.filter((k) => typeof get(m, k) !== "string")).toEqual([]);
  });
});
