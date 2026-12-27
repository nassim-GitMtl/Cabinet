import { z } from "zod";
import { parseDateOnly } from "@/lib/dates";
import { hasFurcation, isPerioTooth, MAX_GRADE, MAX_PROBING, MAX_RECESSION, MIN_RECESSION, SITE_COUNT } from "../perio";

/** Input contracts of the periodontal chart. Values arrive as strings from the form: "" means not measured. */

const measure = (min: number, max: number) => z.union([z.number(), z.string()]).transform((value, ctx) => {
  if (value === "" || value === null) return null;
  const n = typeof value === "number" ? value : Number(value.trim());
  if (!Number.isInteger(n) || n < min || n > max) {
    ctx.addIssue({ code: "custom", message: "outOfRange" });
    return z.NEVER;
  }
  return n;
});

const sites = <T extends z.ZodTypeAny>(item: T) => z.array(item).length(SITE_COUNT);
const grade = measure(0, MAX_GRADE).nullable().optional().transform((value) => value ?? null);

export const perioToothSchema = z.object({
  toothNumber: z.string().refine(isPerioTooth, "invalidTooth"),
  missing: z.boolean(),
  implant: z.boolean(),
  mobility: grade,
  furcationBuccal: grade,
  furcationLingual: grade,
  probing: sites(measure(0, MAX_PROBING)),
  recession: sites(measure(MIN_RECESSION, MAX_RECESSION)),
  bleeding: sites(z.boolean()),
  plaque: sites(z.boolean()),
  suppuration: sites(z.boolean()),
}).transform((tooth) => {
  // A missing tooth keeps no measurement; furcations only exist on molars.
  if (tooth.missing) {
    return {
      ...tooth, implant: false, mobility: null, furcationBuccal: null, furcationLingual: null,
      probing: Array<number | null>(SITE_COUNT).fill(null), recession: Array<number | null>(SITE_COUNT).fill(null),
      bleeding: Array<boolean>(SITE_COUNT).fill(false), plaque: Array<boolean>(SITE_COUNT).fill(false), suppuration: Array<boolean>(SITE_COUNT).fill(false),
    };
  }
  return hasFurcation(tooth.toothNumber) ? tooth : { ...tooth, furcationBuccal: null, furcationLingual: null };
});

export const perioChartSchema = z.object({
  examinedOn: z.string().trim().transform((value, ctx) => {
    const parsed = parseDateOnly(value);
    if (!parsed) ctx.addIssue({ code: "custom", message: "invalidDate" });
    return parsed ?? value;
  }),
  providerId: z.uuid("required"),
  note: z.string().trim().max(2000, "tooLong").optional().transform((value) => value || null),
});

export type PerioToothInput = z.infer<typeof perioToothSchema>;
export type PerioChartInput = z.infer<typeof perioChartSchema>;
