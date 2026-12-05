ALTER TABLE "service_categories" ADD COLUMN "practice_specialty" text;--> statement-breakpoint
ALTER TABLE "service_categories" ADD CONSTRAINT "service_categories_practice_specialty_ck" CHECK ("service_categories"."practice_specialty" is null or "service_categories"."practice_specialty" in ('dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other'));--> statement-breakpoint
-- Existing price lists: the dental starter categories belong to dentistry; the generic medical consultations and care
-- go to general medicine (or "other", or the clinic's single medical specialty); certificates and reports stay shared.
UPDATE "service_categories" SET "practice_specialty" = 'dentistry'
WHERE "code" IN ('CONS','RAD','PREV','REST','ENDO','SURG','PERIO','PROS','IMPL','ORTHO','ESTH','PEDO');--> statement-breakpoint
UPDATE "service_categories" AS c SET "practice_specialty" = CASE
    WHEN 'general_medicine' = ANY(o.practice_specialties) THEN 'general_medicine'
    WHEN 'other' = ANY(o.practice_specialties) THEN 'other'
    WHEN cardinality(array_remove(o.practice_specialties, 'dentistry')) = 1 THEN (array_remove(o.practice_specialties, 'dentistry'))[1]
    ELSE NULL
  END
FROM "organizations" AS o
WHERE o.id = c.organization_id AND c."code" IN ('MED-CONS','MED-CARE');--> statement-breakpoint
SELECT app_private.apply_security();
