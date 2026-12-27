import { z } from "zod";
import { parseDateOnly } from "@/lib/dates";
import {
  APICAL_DIAGNOSES, CANAL_NAMES, ENDO_KINDS, IRRIGANTS, ISO_SIZES, isEndoTooth, LENGTH_METHODS, LENGTH_STEP_TENTHS,
  MAX_LENGTH_TENTHS, MAX_TAPER, MEDICATIONS, MIN_LENGTH_TENTHS, MIN_TAPER, OBTURATION_TECHNIQUES, PULP_DIAGNOSES, SEALERS,
  SESSION_STEPS,
} from "../endo";

/** Input contracts of the endodontic record. Values arrive as strings from forms: "" means not given. */

const E = "specialtyModules.dentistry.endo.errors";

const dateOnly = z.string().trim().transform((value, ctx) => {
  const parsed = parseDateOnly(value);
  if (!parsed) ctx.addIssue({ code: "custom", message: "invalidDate" });
  return parsed ?? value;
});

/** An optional code from a list: "" becomes null, anything outside the list is refused. */
const optionalCode = <T extends readonly [string, ...string[]]>(values: T) =>
  z.string().trim().optional().transform((value, ctx) => {
    if (!value) return null;
    if (!(values as readonly string[]).includes(value)) {
      ctx.addIssue({ code: "custom", message: "required" });
      return z.NEVER;
    }
    return value as T[number];
  });

const optionalText = (max: number) => z.string().trim().max(max, "tooLong").optional().transform((value) => value || null);

export const endoTreatmentSchema = z.object({
  toothNumber: z.string().trim().refine(isEndoTooth, "invalidTooth"),
  kind: z.enum(ENDO_KINDS, "required"),
  pulpDiagnosis: optionalCode(PULP_DIAGNOSES),
  apicalDiagnosis: optionalCode(APICAL_DIAGNOSES),
  startedOn: dateOnly,
  providerId: z.uuid("required"),
  note: optionalText(2000),
});

/** Same fields without the tooth, which never changes after creation. */
export const endoDetailsSchema = endoTreatmentSchema.omit({ toothNumber: true });

/** Working length typed in millimetres ("18,5" or "18.5"), stored in tenths, in half-millimetre steps. */
const workingLength = z.string().trim().optional().transform((value, ctx) => {
  if (!value) return null;
  const mm = Number(value.replace(",", "."));
  const tenths = Math.round(mm * 10);
  if (!Number.isFinite(mm) || Math.abs(mm * 10 - tenths) > 1e-6 || tenths < MIN_LENGTH_TENTHS || tenths > MAX_LENGTH_TENTHS
    || tenths % LENGTH_STEP_TENTHS !== 0) {
    ctx.addIssue({ code: "custom", message: `${E}.invalidLength` });
    return z.NEVER;
  }
  return tenths;
});

const fileSize = z.string().trim().optional().transform((value, ctx) => {
  if (!value) return null;
  const size = Number(value);
  if (!(ISO_SIZES as readonly number[]).includes(size)) {
    ctx.addIssue({ code: "custom", message: `${E}.invalidFile` });
    return z.NEVER;
  }
  return size;
});

const taper = z.string().trim().optional().transform((value, ctx) => {
  if (!value) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < MIN_TAPER || n > MAX_TAPER) {
    ctx.addIssue({ code: "custom", message: `${E}.invalidTaper` });
    return z.NEVER;
  }
  return n;
});

export const endoCanalSchema = z.object({
  name: z.enum(CANAL_NAMES, "required"),
  referencePoint: optionalText(60),
  workingLength,
  lengthMethod: optionalCode(LENGTH_METHODS),
  masterFileSize: fileSize,
  masterTaper: taper,
}).superRefine((canal, ctx) => {
  if (canal.masterTaper !== null && canal.masterFileSize === null) {
    ctx.addIssue({ code: "custom", path: ["masterFileSize"], message: `${E}.taperWithoutFile` });
  }
}).transform(({ workingLength: workingLengthTenths, ...canal }) => ({ ...canal, workingLengthTenths }));

const codeList = <T extends readonly [string, ...string[]]>(values: T) => z.array(z.enum(values, "required"))
  .transform((items) => values.filter((value) => items.includes(value)) as T[number][]);

export const endoSessionSchema = z.object({
  performedOn: dateOnly,
  providerId: z.uuid("required"),
  performedProcedureId: z.string().trim().optional().transform((value) => value || null)
    .refine((value) => value === null || z.uuid().safeParse(value).success, "required"),
  steps: codeList(SESSION_STEPS).refine((steps) => steps.length > 0, `${E}.stepsRequired`),
  irrigants: codeList(IRRIGANTS),
  medication: optionalCode(MEDICATIONS),
  obturationTechnique: optionalCode(OBTURATION_TECHNIQUES),
  sealer: optionalCode(SEALERS),
  note: optionalText(1000),
}).superRefine((session, ctx) => {
  const obturation = session.steps.includes("obturation");
  if (obturation && !session.obturationTechnique) {
    ctx.addIssue({ code: "custom", path: ["obturationTechnique"], message: "required" });
  }
  if (session.medication && !session.steps.includes("medication")) {
    ctx.addIssue({ code: "custom", path: ["medication"], message: `${E}.medicationStep` });
  }
}).transform((session) => {
  // Materials belong to their step: without an obturation there is no technique or sealer.
  const obturation = session.steps.includes("obturation");
  return {
    ...session,
    obturationTechnique: obturation ? session.obturationTechnique : null,
    sealer: obturation ? session.sealer : null,
  };
});

export type EndoTreatmentInput = z.infer<typeof endoTreatmentSchema>;
export type EndoDetailsInput = z.infer<typeof endoDetailsSchema>;
export type EndoCanalInput = z.infer<typeof endoCanalSchema>;
export type EndoSessionInput = z.infer<typeof endoSessionSchema>;
