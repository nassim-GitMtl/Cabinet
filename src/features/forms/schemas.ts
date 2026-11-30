import { z } from "zod";
import type { Question } from "@/server/db/schema";
import type { LocalizedText } from "@/server/db/schema/_shared";

const requiredText = z.string().trim().min(1, "required").max(4_000, "tooLong");
const optionalText = z.string().trim().max(4_000, "tooLong").optional().transform((value) => value || undefined);

const fieldSchema = z.object({
  id: z.string().trim().regex(/^[a-z][a-z0-9_]{1,49}$/, "forms.errors.fieldId"),
  kind: z.enum(["yes_no", "text"]),
  labelFr: requiredText.max(500),
  labelEn: optionalText,
  labelAr: optionalText,
  detailFr: optionalText,
  detailEn: optionalText,
  detailAr: optionalText,
});

export const formTemplateDraftSchema = z.object({
  templateKey: z.string().regex(/^form_[0-9a-f]{32}$/).optional(),
  category: z.enum(["intake", "clinical", "consent"]),
  titleFr: requiredText.max(500),
  titleEn: optionalText,
  titleAr: optionalText,
  descriptionFr: requiredText.max(1_000),
  descriptionEn: optionalText,
  descriptionAr: optionalText,
  consentFr: optionalText,
  consentEn: optionalText,
  consentAr: optionalText,
  questions: z.array(fieldSchema).min(1, "forms.errors.fieldsRequired").max(50, "forms.errors.tooManyFields"),
}).superRefine((value, ctx) => {
  const ids = new Set<string>();
  value.questions.forEach((field, index) => {
    if (ids.has(field.id)) ctx.addIssue({ code: "custom", path: ["questions", index, "id"], message: "forms.errors.duplicateField" });
    ids.add(field.id);
    if (field.kind === "text" && field.detailFr) ctx.addIssue({ code: "custom", path: ["questions", index, "detailFr"], message: "forms.errors.textDetail" });
  });
  if (value.category === "consent" && !value.consentFr) {
    ctx.addIssue({ code: "custom", path: ["consentFr"], message: "forms.errors.consentRequired" });
  }
});

export const assignFormSchema = z.object({
  patientId: z.string().uuid(),
  questionnaireVersionId: z.string().uuid(),
  dueDate: z.iso.date().nullable().optional(),
  note: z.string().trim().max(1_000).nullable().optional(),
  correctsResponseId: z.string().uuid().nullable().optional(),
});

export const cancelFormAssignmentSchema = z.object({ assignmentId: z.string().uuid(), reason: requiredText.max(1_000) });
export const withdrawFormResponseSchema = z.object({ responseId: z.string().uuid(), reason: requiredText.max(1_000) });
export const signFormSchema = z.object({ responseId: z.string().uuid(), signerName: requiredText.max(200), language: z.enum(["fr", "en", "ar"]) });

export type FormTemplateDraftInput = z.infer<typeof formTemplateDraftSchema>;
export type AssignFormInput = z.infer<typeof assignFormSchema>;

const localized = (fr: string, en?: string, ar?: string): LocalizedText => ({ fr, ...(en ? { en } : {}), ...(ar ? { ar } : {}) });

export function templateDraftToRecord(input: FormTemplateDraftInput) {
  const questions: Question[] = input.questions.map((field) => ({
    id: field.id,
    kind: field.kind,
    label: localized(field.labelFr, field.labelEn, field.labelAr),
    ...(field.kind === "yes_no" && field.detailFr ? { detailPrompt: localized(field.detailFr, field.detailEn, field.detailAr) } : {}),
  }));
  return {
    title: localized(input.titleFr, input.titleEn, input.titleAr),
    description: localized(input.descriptionFr, input.descriptionEn, input.descriptionAr),
    consentText: input.category === "consent" ? localized(input.consentFr!, input.consentEn, input.consentAr) : null,
    questions,
  };
}
