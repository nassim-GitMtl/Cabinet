CREATE TYPE "public"."alcohol_status" AS ENUM('never', 'former', 'occasional', 'regular');--> statement-breakpoint
CREATE TYPE "public"."allergy_category" AS ENUM('medication', 'food', 'environment', 'latex', 'contrast', 'other');--> statement-breakpoint
CREATE TYPE "public"."allergy_certainty" AS ENUM('suspected', 'confirmed');--> statement-breakpoint
CREATE TYPE "public"."allergy_event_kind" AS ENUM('recorded', 'corrected', 'inactivated', 'reactivated', 'entered_in_error');--> statement-breakpoint
CREATE TYPE "public"."allergy_severity" AS ENUM('unknown', 'mild', 'moderate', 'severe', 'life_threatening');--> statement-breakpoint
CREATE TYPE "public"."allergy_status" AS ENUM('active', 'inactive', 'entered_in_error');--> statement-breakpoint
CREATE TYPE "public"."allergy_type" AS ENUM('allergy', 'intolerance');--> statement-breakpoint
CREATE TYPE "public"."beneficiary_relation" AS ENUM('spouse', 'child', 'parent', 'other');--> statement-breakpoint
CREATE TYPE "public"."blood_group" AS ENUM('A', 'B', 'AB', 'O');--> statement-breakpoint
CREATE TYPE "public"."coverage_event_kind" AS ENUM('recorded', 'corrected', 'ended');--> statement-breakpoint
CREATE TYPE "public"."coverage_holder" AS ENUM('self', 'beneficiary');--> statement-breakpoint
CREATE TYPE "public"."coverage_payer" AS ENUM('cnas', 'casnos', 'military', 'private_insurer', 'company', 'other');--> statement-breakpoint
CREATE TYPE "public"."family_relative" AS ENUM('mother', 'father', 'sibling', 'child', 'grandparent', 'aunt_uncle', 'other');--> statement-breakpoint
CREATE TYPE "public"."history_category" AS ENUM('medical', 'surgical', 'family', 'implant');--> statement-breakpoint
CREATE TYPE "public"."history_event_kind" AS ENUM('recorded', 'corrected', 'removed');--> statement-breakpoint
CREATE TYPE "public"."medical_record_source" AS ENUM('patient', 'relative', 'clinician', 'other_doctor', 'document');--> statement-breakpoint
CREATE TYPE "public"."medication_event_kind" AS ENUM('recorded', 'corrected', 'stopped', 'resumed', 'entered_in_error');--> statement-breakpoint
CREATE TYPE "public"."medication_origin" AS ENUM('this_clinic', 'other_doctor', 'self_medication');--> statement-breakpoint
CREATE TYPE "public"."medication_status" AS ENUM('active', 'stopped', 'entered_in_error');--> statement-breakpoint
CREATE TYPE "public"."rh_factor" AS ENUM('positive', 'negative');--> statement-breakpoint
CREATE TYPE "public"."tobacco_status" AS ENUM('never', 'former', 'current');--> statement-breakpoint
CREATE TABLE "patient_allergy_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"allergy_id" uuid NOT NULL,
	"supersedes_id" uuid,
	"event_kind" "allergy_event_kind" NOT NULL,
	"status" "allergy_status" NOT NULL,
	"allergy_type" "allergy_type" NOT NULL,
	"category" "allergy_category" NOT NULL,
	"substance" text NOT NULL,
	"reaction" text,
	"severity" "allergy_severity" NOT NULL,
	"certainty" "allergy_certainty" NOT NULL,
	"source" "medical_record_source" NOT NULL,
	"onset_date" date,
	"note" text,
	"status_reason" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_allergy_events_text_ck" CHECK (length(trim("patient_allergy_events"."substance")) between 1 and 200 and ("patient_allergy_events"."reaction" is null or length("patient_allergy_events"."reaction") <= 500) and ("patient_allergy_events"."note" is null or length("patient_allergy_events"."note") <= 2000) and ("patient_allergy_events"."status_reason" is null or length("patient_allergy_events"."status_reason") <= 500)),
	CONSTRAINT "patient_allergy_events_reason_ck" CHECK ("patient_allergy_events"."status" = 'active' or coalesce(length(trim("patient_allergy_events"."status_reason")), 0) >= 1)
);
--> statement-breakpoint
CREATE TABLE "patient_coverage_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"coverage_id" uuid NOT NULL,
	"supersedes_id" uuid,
	"event_kind" "coverage_event_kind" NOT NULL,
	"is_active" boolean NOT NULL,
	"payer" "coverage_payer" NOT NULL,
	"payer_name" text,
	"insured_number" text,
	"chifa_card_number" text,
	"holder" "coverage_holder" NOT NULL,
	"insured_name" text,
	"beneficiary_relation" "beneficiary_relation",
	"full_coverage" boolean DEFAULT false NOT NULL,
	"full_coverage_until" date,
	"valid_until" date,
	"note" text,
	"status_reason" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_coverage_events_payer_name_ck" CHECK (("patient_coverage_events"."payer" in ('cnas', 'casnos', 'military') and "patient_coverage_events"."payer_name" is null) or coalesce(length(trim("patient_coverage_events"."payer_name")), 0) between 1 and 200),
	CONSTRAINT "patient_coverage_events_holder_ck" CHECK (("patient_coverage_events"."holder" = 'self' and "patient_coverage_events"."insured_name" is null and "patient_coverage_events"."beneficiary_relation" is null) or ("patient_coverage_events"."holder" = 'beneficiary' and coalesce(length(trim("patient_coverage_events"."insured_name")), 0) between 1 and 200 and "patient_coverage_events"."beneficiary_relation" is not null)),
	CONSTRAINT "patient_coverage_events_full_ck" CHECK ("patient_coverage_events"."full_coverage" or "patient_coverage_events"."full_coverage_until" is null),
	CONSTRAINT "patient_coverage_events_numbers_ck" CHECK (("patient_coverage_events"."insured_number" is null or "patient_coverage_events"."insured_number" ~ '^[0-9A-Za-z][0-9A-Za-z /.-]{0,39}$') and ("patient_coverage_events"."chifa_card_number" is null or "patient_coverage_events"."chifa_card_number" ~ '^[0-9A-Za-z][0-9A-Za-z /.-]{0,39}$')),
	CONSTRAINT "patient_coverage_events_text_ck" CHECK (coalesce(length("patient_coverage_events"."note"), 0) <= 1000 and coalesce(length("patient_coverage_events"."status_reason"), 0) <= 500 and ("patient_coverage_events"."is_active" or coalesce(length(trim("patient_coverage_events"."status_reason")), 0) >= 1))
);
--> statement-breakpoint
CREATE TABLE "patient_history_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"history_id" uuid NOT NULL,
	"supersedes_id" uuid,
	"event_kind" "history_event_kind" NOT NULL,
	"is_current" boolean NOT NULL,
	"category" "history_category" NOT NULL,
	"label" text NOT NULL,
	"relative" "family_relative",
	"occurred_year" smallint,
	"occurred_on" date,
	"details" text,
	"source" "medical_record_source" NOT NULL,
	"status_reason" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_history_events_text_ck" CHECK (length(trim("patient_history_events"."label")) between 1 and 300 and ("patient_history_events"."details" is null or length("patient_history_events"."details") <= 2000) and ("patient_history_events"."status_reason" is null or length("patient_history_events"."status_reason") <= 500)),
	CONSTRAINT "patient_history_events_relative_ck" CHECK (("patient_history_events"."category" = 'family') = ("patient_history_events"."relative" is not null)),
	CONSTRAINT "patient_history_events_year_ck" CHECK ("patient_history_events"."occurred_year" is null or "patient_history_events"."occurred_year" between 1900 and 2100),
	CONSTRAINT "patient_history_events_date_ck" CHECK ("patient_history_events"."occurred_on" is null or "patient_history_events"."occurred_year" is null or extract(year from "patient_history_events"."occurred_on") = "patient_history_events"."occurred_year"),
	CONSTRAINT "patient_history_events_reason_ck" CHECK ("patient_history_events"."is_current" or coalesce(length(trim("patient_history_events"."status_reason")), 0) >= 1)
);
--> statement-breakpoint
CREATE TABLE "patient_medication_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"medication_id" uuid NOT NULL,
	"supersedes_id" uuid,
	"event_kind" "medication_event_kind" NOT NULL,
	"status" "medication_status" NOT NULL,
	"name" text NOT NULL,
	"dosage" text,
	"indication" text,
	"origin" "medication_origin" NOT NULL,
	"prescriber" text,
	"prescription_item_id" uuid,
	"start_date" date,
	"stop_date" date,
	"status_reason" text,
	"note" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_medication_events_text_ck" CHECK (length(trim("patient_medication_events"."name")) between 1 and 200 and coalesce(length("patient_medication_events"."dosage"), 0) <= 300 and coalesce(length("patient_medication_events"."indication"), 0) <= 200 and coalesce(length("patient_medication_events"."prescriber"), 0) <= 200 and coalesce(length("patient_medication_events"."status_reason"), 0) <= 500 and coalesce(length("patient_medication_events"."note"), 0) <= 1000),
	CONSTRAINT "patient_medication_events_origin_ck" CHECK ("patient_medication_events"."prescription_item_id" is null or "patient_medication_events"."origin" = 'this_clinic'),
	CONSTRAINT "patient_medication_events_dates_ck" CHECK ("patient_medication_events"."stop_date" is null or "patient_medication_events"."start_date" is null or "patient_medication_events"."stop_date" >= "patient_medication_events"."start_date"),
	CONSTRAINT "patient_medication_events_status_ck" CHECK (("patient_medication_events"."status" = 'active' and "patient_medication_events"."stop_date" is null) or ("patient_medication_events"."status" = 'stopped' and "patient_medication_events"."stop_date" is not null) or ("patient_medication_events"."status" = 'entered_in_error' and coalesce(length(trim("patient_medication_events"."status_reason")), 0) >= 1))
);
--> statement-breakpoint
CREATE TABLE "patient_profile_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"supersedes_id" uuid,
	"section" text NOT NULL,
	"blood_group" "blood_group",
	"rh_factor" "rh_factor",
	"no_known_allergies" boolean DEFAULT false NOT NULL,
	"tobacco_status" "tobacco_status",
	"tobacco_pack_years" numeric(5, 1),
	"tobacco_quit_year" smallint,
	"smokeless_status" "tobacco_status",
	"alcohol_status" "alcohol_status",
	"physical_activity" text,
	"diet" text,
	"sleep" text,
	"occupation" text,
	"exposures" text,
	"lives_alone" boolean,
	"caregiver" text,
	"social_note" text,
	"gravidity" smallint,
	"parity" smallint,
	"caesareans" smallint,
	"pregnancy_losses" smallint,
	"living_children" smallint,
	"obstetric_note" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_profile_events_section_ck" CHECK ("patient_profile_events"."section" in ('blood', 'allergyStatement', 'lifestyle', 'occupation', 'social', 'obstetric')),
	CONSTRAINT "patient_profile_events_tobacco_ck" CHECK (("patient_profile_events"."tobacco_pack_years" is null or ("patient_profile_events"."tobacco_pack_years" between 0 and 200 and "patient_profile_events"."tobacco_status" in ('former', 'current'))) and ("patient_profile_events"."tobacco_quit_year" is null or ("patient_profile_events"."tobacco_quit_year" between 1900 and 2100 and "patient_profile_events"."tobacco_status" = 'former'))),
	CONSTRAINT "patient_profile_events_counts_ck" CHECK (coalesce("patient_profile_events"."gravidity", 0) between 0 and 30 and coalesce("patient_profile_events"."parity", 0) between 0 and 30 and coalesce("patient_profile_events"."caesareans", 0) between 0 and 30 and coalesce("patient_profile_events"."pregnancy_losses", 0) between 0 and 30 and coalesce("patient_profile_events"."living_children", 0) between 0 and 30),
	CONSTRAINT "patient_profile_events_text_ck" CHECK (coalesce(length("patient_profile_events"."physical_activity"), 0) <= 300 and coalesce(length("patient_profile_events"."diet"), 0) <= 300 and coalesce(length("patient_profile_events"."sleep"), 0) <= 300 and coalesce(length("patient_profile_events"."occupation"), 0) <= 200 and coalesce(length("patient_profile_events"."exposures"), 0) <= 1000 and coalesce(length("patient_profile_events"."caregiver"), 0) <= 200 and coalesce(length("patient_profile_events"."social_note"), 0) <= 1000 and coalesce(length("patient_profile_events"."obstetric_note"), 0) <= 1000)
);
--> statement-breakpoint
ALTER TABLE "patient_allergy_events" ADD CONSTRAINT "patient_allergy_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_allergy_events" ADD CONSTRAINT "patient_allergy_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_allergy_events" ADD CONSTRAINT "patient_allergy_events_supersedes_id_patient_allergy_events_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."patient_allergy_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_allergy_events" ADD CONSTRAINT "patient_allergy_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_coverage_events" ADD CONSTRAINT "patient_coverage_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_coverage_events" ADD CONSTRAINT "patient_coverage_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_coverage_events" ADD CONSTRAINT "patient_coverage_events_supersedes_id_patient_coverage_events_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."patient_coverage_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_coverage_events" ADD CONSTRAINT "patient_coverage_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_history_events" ADD CONSTRAINT "patient_history_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_history_events" ADD CONSTRAINT "patient_history_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_history_events" ADD CONSTRAINT "patient_history_events_supersedes_id_patient_history_events_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."patient_history_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_history_events" ADD CONSTRAINT "patient_history_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_medication_events" ADD CONSTRAINT "patient_medication_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_medication_events" ADD CONSTRAINT "patient_medication_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_medication_events" ADD CONSTRAINT "patient_medication_events_supersedes_id_patient_medication_events_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."patient_medication_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_medication_events" ADD CONSTRAINT "patient_medication_events_prescription_item_id_prescription_items_id_fk" FOREIGN KEY ("prescription_item_id") REFERENCES "public"."prescription_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_medication_events" ADD CONSTRAINT "patient_medication_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_profile_events" ADD CONSTRAINT "patient_profile_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_profile_events" ADD CONSTRAINT "patient_profile_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_profile_events" ADD CONSTRAINT "patient_profile_events_supersedes_id_patient_profile_events_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."patient_profile_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_profile_events" ADD CONSTRAINT "patient_profile_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_allergy_events_patient_idx" ON "patient_allergy_events" USING btree ("organization_id","patient_id","recorded_at");--> statement-breakpoint
CREATE INDEX "patient_allergy_events_series_idx" ON "patient_allergy_events" USING btree ("organization_id","allergy_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_allergy_events_one_successor_uq" ON "patient_allergy_events" USING btree ("supersedes_id") WHERE "patient_allergy_events"."supersedes_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_allergy_events_one_root_uq" ON "patient_allergy_events" USING btree ("allergy_id") WHERE "patient_allergy_events"."supersedes_id" is null;--> statement-breakpoint
CREATE INDEX "patient_coverage_events_patient_idx" ON "patient_coverage_events" USING btree ("organization_id","patient_id","recorded_at");--> statement-breakpoint
CREATE INDEX "patient_coverage_events_series_idx" ON "patient_coverage_events" USING btree ("organization_id","coverage_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_coverage_events_one_successor_uq" ON "patient_coverage_events" USING btree ("supersedes_id") WHERE "patient_coverage_events"."supersedes_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_coverage_events_one_root_uq" ON "patient_coverage_events" USING btree ("coverage_id") WHERE "patient_coverage_events"."supersedes_id" is null;--> statement-breakpoint
CREATE INDEX "patient_history_events_patient_idx" ON "patient_history_events" USING btree ("organization_id","patient_id","recorded_at");--> statement-breakpoint
CREATE INDEX "patient_history_events_series_idx" ON "patient_history_events" USING btree ("organization_id","history_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_history_events_one_successor_uq" ON "patient_history_events" USING btree ("supersedes_id") WHERE "patient_history_events"."supersedes_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_history_events_one_root_uq" ON "patient_history_events" USING btree ("history_id") WHERE "patient_history_events"."supersedes_id" is null;--> statement-breakpoint
CREATE INDEX "patient_medication_events_patient_idx" ON "patient_medication_events" USING btree ("organization_id","patient_id","recorded_at");--> statement-breakpoint
CREATE INDEX "patient_medication_events_series_idx" ON "patient_medication_events" USING btree ("organization_id","medication_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_medication_events_one_successor_uq" ON "patient_medication_events" USING btree ("supersedes_id") WHERE "patient_medication_events"."supersedes_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_medication_events_one_root_uq" ON "patient_medication_events" USING btree ("medication_id") WHERE "patient_medication_events"."supersedes_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_medication_events_item_uq" ON "patient_medication_events" USING btree ("prescription_item_id") WHERE "patient_medication_events"."prescription_item_id" is not null and "patient_medication_events"."supersedes_id" is null;--> statement-breakpoint
CREATE INDEX "patient_profile_events_patient_idx" ON "patient_profile_events" USING btree ("organization_id","patient_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_profile_events_one_successor_uq" ON "patient_profile_events" USING btree ("supersedes_id") WHERE "patient_profile_events"."supersedes_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_profile_events_one_root_uq" ON "patient_profile_events" USING btree ("patient_id") WHERE "patient_profile_events"."supersedes_id" is null;--> statement-breakpoint

-- Patient, series and prescription-line links are checked by the database even if service code is bypassed.
CREATE OR REPLACE FUNCTION app_private.validate_medical_record_links() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  record_json jsonb := to_jsonb(NEW);
  supersedes_value uuid := nullif(record_json->>'supersedes_id', '')::uuid;
  series_column text := CASE TG_TABLE_NAME
    WHEN 'patient_allergy_events' THEN 'allergy_id'
    WHEN 'patient_history_events' THEN 'history_id'
    WHEN 'patient_medication_events' THEN 'medication_id'
    WHEN 'patient_coverage_events' THEN 'coverage_id'
    ELSE 'patient_id' END;
  item_value uuid := nullif(record_json->>'prescription_item_id', '')::uuid;
  previous jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'medical record patient does not belong to organization';
  END IF;
  IF supersedes_value IS NOT NULL THEN
    EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE t.id = $1', TG_TABLE_NAME) INTO previous USING supersedes_value;
    IF previous IS NULL
      OR previous->>'organization_id' IS DISTINCT FROM NEW.organization_id::text
      OR previous->>'patient_id' IS DISTINCT FROM NEW.patient_id::text
      OR previous->>series_column IS DISTINCT FROM record_json->>series_column THEN
      RAISE EXCEPTION 'superseded medical record does not match';
    END IF;
  END IF;
  IF item_value IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.prescription_items i JOIN public.prescriptions r ON r.id = i.prescription_id
    WHERE i.id = item_value AND r.organization_id = NEW.organization_id AND r.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'prescription line does not match the patient';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER patient_allergy_events_validate BEFORE INSERT ON public.patient_allergy_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_medical_record_links();
--> statement-breakpoint
CREATE TRIGGER patient_history_events_validate BEFORE INSERT ON public.patient_history_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_medical_record_links();
--> statement-breakpoint
CREATE TRIGGER patient_profile_events_validate BEFORE INSERT ON public.patient_profile_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_medical_record_links();
--> statement-breakpoint
CREATE TRIGGER patient_medication_events_validate BEFORE INSERT ON public.patient_medication_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_medical_record_links();
--> statement-breakpoint
CREATE TRIGGER patient_coverage_events_validate BEFORE INSERT ON public.patient_coverage_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_medical_record_links();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.append_only_tables() RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'service_prices', 'credit_notes', 'payment_allocations', 'refunds', 'cash_movements',
    'treatment_plan_versions', 'treatment_plan_items', 'treatment_plan_decisions',
    'treatment_plan_conversions', 'odontogram_findings', 'clinical_note_versions',
    'questionnaire_responses', 'health_history_reviews', 'inventory_lots', 'inventory_movements',
    'inventory_purchase_order_lines', 'audit_events', 'clinical_files', 'clinical_file_comparisons',
    'patient_contacts', 'payment_schedules', 'payment_schedule_installments', 'payment_installment_receipts',
    'patient_imports', 'sync_changes', 'provider_service_term_history', 'honorarium_entries',
    'honorarium_payments', 'honorarium_period_closures', 'record_changes', 'patient_journey_access',
    'appointment_queue_events', 'finance_budget_versions', 'finance_budget_lines', 'profit_structure_versions',
    'profit_holders', 'profit_distributions', 'profit_distribution_allocations', 'profit_distribution_payments',
    'questionnaire_signatures', 'questionnaire_response_events', 'payment_schedule_agreements',
    'payment_installment_commitments', 'subscription_plan_versions', 'subscription_plan_events',
    'subscription_plan_assignments', 'vital_observations', 'patient_problem_events', 'chronic_care_events',
    'medical_documents', 'medical_document_events', 'prescriptions', 'prescription_items',
    'prescription_events', 'patient_allergy_events', 'patient_history_events', 'patient_profile_events',
    'patient_medication_events', 'patient_coverage_events'
  ]::text[] $$;
--> statement-breakpoint

SELECT app_private.apply_security();
