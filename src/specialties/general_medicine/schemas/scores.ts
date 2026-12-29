import { z } from "zod";
import { SORE_THROAT_AGE_BANDS } from "../codes";

/** Input contract of a McIsaac score. Form values arrive as strings; a ticked sign sends "on". */

const flag = z.string().optional().transform((value) => value === "on");

export const soreThroatScoreSchema = z.object({
  /** The appointment of the visit the score is taken in; blank from the patient file. */
  appointmentId: z.union([z.uuid(), z.literal("")]).optional().transform((value) => value || null),
  fever: flag,
  noCough: flag,
  tenderNodes: flag,
  tonsils: flag,
  /** Chosen by the clinician only when the file has no exact birth date; otherwise the birth date decides. */
  ageBand: z.union([z.enum(SORE_THROAT_AGE_BANDS), z.literal("")]).optional().transform((value) => value || null),
  providerId: z.uuid("required"),
});

export type SoreThroatScoreInput = z.infer<typeof soreThroatScoreSchema>;
