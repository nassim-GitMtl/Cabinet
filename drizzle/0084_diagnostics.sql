CREATE TYPE "public"."diagnostic_kind" AS ENUM('laboratory', 'imaging');--> statement-breakpoint
CREATE TYPE "public"."diagnostic_order_event_kind" AS ENUM('performed', 'closed');--> statement-breakpoint
CREATE TYPE "public"."diagnostic_result_event_kind" AS ENUM('reviewed', 'patient_informed');--> statement-breakpoint
CREATE TYPE "public"."diagnostic_result_status" AS ENUM('final', 'entered_in_error');--> statement-breakpoint
CREATE TABLE "diagnostic_order_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"prescription_id" uuid NOT NULL,
	"kind" "diagnostic_order_event_kind" NOT NULL,
	"occurred_on" date NOT NULL,
	"note" text,
	"created_by_user_id" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "diagnostic_order_events_note_ck" CHECK (coalesce(length("diagnostic_order_events"."note"), 0) <= 1000),
	CONSTRAINT "diagnostic_order_events_reason_ck" CHECK ("diagnostic_order_events"."kind" <> 'closed' or coalesce(length(trim("diagnostic_order_events"."note")), 0) >= 1)
);
--> statement-breakpoint
CREATE TABLE "diagnostic_result_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"result_version_id" uuid NOT NULL,
	"kind" "diagnostic_result_event_kind" NOT NULL,
	"note" text,
	"membership_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "diagnostic_result_events_note_ck" CHECK (coalesce(length("diagnostic_result_events"."note"), 0) <= 1000)
);
--> statement-breakpoint
CREATE TABLE "diagnostic_result_values" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"result_version_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"analyte_code" text,
	"analyte" text NOT NULL,
	"value_numeric" numeric,
	"value_text" text,
	"unit" text,
	"ref_low" numeric,
	"ref_high" numeric,
	"ref_text" text,
	"flag" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "diagnostic_result_values_analyte_ck" CHECK (length(trim("diagnostic_result_values"."analyte")) between 1 and 120),
	CONSTRAINT "diagnostic_result_values_value_ck" CHECK ("diagnostic_result_values"."value_numeric" is not null or coalesce(length(trim("diagnostic_result_values"."value_text")), 0) >= 1),
	CONSTRAINT "diagnostic_result_values_text_ck" CHECK (coalesce(length("diagnostic_result_values"."value_text"), 0) <= 120 and coalesce(length("diagnostic_result_values"."unit"), 0) <= 40 and coalesce(length("diagnostic_result_values"."ref_text"), 0) <= 80),
	CONSTRAINT "diagnostic_result_values_flag_ck" CHECK ("diagnostic_result_values"."flag" is null or "diagnostic_result_values"."flag" in ('low', 'high', 'abnormal')),
	CONSTRAINT "diagnostic_result_values_position_ck" CHECK ("diagnostic_result_values"."position" between 1 and 60)
);
--> statement-breakpoint
CREATE TABLE "diagnostic_results" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"result_id" uuid NOT NULL,
	"supersedes_id" uuid,
	"kind" "diagnostic_kind" NOT NULL,
	"prescription_id" uuid,
	"performer_id" uuid,
	"performer_name" text,
	"title" text NOT NULL,
	"collected_on" date,
	"reported_on" date NOT NULL,
	"conclusion" text,
	"file_id" uuid,
	"status" "diagnostic_result_status" DEFAULT 'final' NOT NULL,
	"status_reason" text,
	"recorded_by_user_id" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "diagnostic_results_title_ck" CHECK (length(trim("diagnostic_results"."title")) between 1 and 160),
	CONSTRAINT "diagnostic_results_text_ck" CHECK (coalesce(length("diagnostic_results"."conclusion"), 0) <= 4000 and coalesce(length("diagnostic_results"."performer_name"), 0) <= 160 and coalesce(length("diagnostic_results"."status_reason"), 0) <= 500),
	CONSTRAINT "diagnostic_results_dates_ck" CHECK ("diagnostic_results"."collected_on" is null or "diagnostic_results"."collected_on" <= "diagnostic_results"."reported_on"),
	CONSTRAINT "diagnostic_results_error_ck" CHECK ("diagnostic_results"."status" = 'final' or coalesce(length(trim("diagnostic_results"."status_reason")), 0) >= 1)
);
--> statement-breakpoint
ALTER TABLE "prescriptions" ADD COLUMN "urgency" text;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD COLUMN "clinical_info" text;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD COLUMN "performer_id" uuid;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD COLUMN "performer_name" text;--> statement-breakpoint
ALTER TABLE "diagnostic_order_events" ADD CONSTRAINT "diagnostic_order_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_order_events" ADD CONSTRAINT "diagnostic_order_events_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_order_events" ADD CONSTRAINT "diagnostic_order_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_result_events" ADD CONSTRAINT "diagnostic_result_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_result_events" ADD CONSTRAINT "diagnostic_result_events_result_version_id_diagnostic_results_id_fk" FOREIGN KEY ("result_version_id") REFERENCES "public"."diagnostic_results"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_result_events" ADD CONSTRAINT "diagnostic_result_events_membership_id_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_result_events" ADD CONSTRAINT "diagnostic_result_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_result_values" ADD CONSTRAINT "diagnostic_result_values_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_result_values" ADD CONSTRAINT "diagnostic_result_values_result_version_id_diagnostic_results_id_fk" FOREIGN KEY ("result_version_id") REFERENCES "public"."diagnostic_results"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_results" ADD CONSTRAINT "diagnostic_results_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_results" ADD CONSTRAINT "diagnostic_results_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_results" ADD CONSTRAINT "diagnostic_results_supersedes_id_diagnostic_results_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."diagnostic_results"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_results" ADD CONSTRAINT "diagnostic_results_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_results" ADD CONSTRAINT "diagnostic_results_performer_id_correspondents_id_fk" FOREIGN KEY ("performer_id") REFERENCES "public"."correspondents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_results" ADD CONSTRAINT "diagnostic_results_file_id_clinical_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."clinical_files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnostic_results" ADD CONSTRAINT "diagnostic_results_recorded_by_user_id_users_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "diagnostic_order_events_once_uq" ON "diagnostic_order_events" USING btree ("prescription_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "diagnostic_result_events_once_uq" ON "diagnostic_result_events" USING btree ("result_version_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "diagnostic_result_values_position_uq" ON "diagnostic_result_values" USING btree ("result_version_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "diagnostic_results_one_successor_uq" ON "diagnostic_results" USING btree ("supersedes_id") WHERE "diagnostic_results"."supersedes_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "diagnostic_results_one_root_uq" ON "diagnostic_results" USING btree ("result_id") WHERE "diagnostic_results"."supersedes_id" is null;--> statement-breakpoint
CREATE INDEX "diagnostic_results_patient_idx" ON "diagnostic_results" USING btree ("organization_id","patient_id","reported_on");--> statement-breakpoint
CREATE INDEX "diagnostic_results_order_idx" ON "diagnostic_results" USING btree ("prescription_id") WHERE "diagnostic_results"."prescription_id" is not null;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_performer_id_correspondents_id_fk" FOREIGN KEY ("performer_id") REFERENCES "public"."correspondents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_order_ck" CHECK (("prescriptions"."urgency" is null or "prescriptions"."urgency" in ('routine', 'urgent')) and coalesce(length("prescriptions"."clinical_info"), 0) <= 1000 and coalesce(length("prescriptions"."performer_name"), 0) <= 160
        and (("prescriptions"."urgency" is null and "prescriptions"."clinical_info" is null and "prescriptions"."performer_id" is null and "prescriptions"."performer_name" is null) or "prescriptions"."kind" in ('laboratory', 'imaging')));--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_prescription_performer() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.performer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.correspondents c WHERE c.id = NEW.performer_id AND c.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'order performer does not belong to organization';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER prescriptions_performer_validate BEFORE INSERT ON public.prescriptions FOR EACH ROW EXECUTE FUNCTION app_private.validate_prescription_performer();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_diagnostic_order_event() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.prescriptions p
    WHERE p.id = NEW.prescription_id AND p.organization_id = NEW.organization_id AND p.kind IN ('laboratory', 'imaging')
  ) THEN
    RAISE EXCEPTION 'order does not belong to organization';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER diagnostic_order_events_validate BEFORE INSERT ON public.diagnostic_order_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_diagnostic_order_event();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_diagnostic_result() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  previous public.diagnostic_results%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'result patient does not belong to organization';
  END IF;
  IF NEW.supersedes_id IS NOT NULL THEN
    SELECT * INTO previous FROM public.diagnostic_results r WHERE r.id = NEW.supersedes_id;
    IF NOT FOUND OR previous.organization_id <> NEW.organization_id OR previous.patient_id <> NEW.patient_id
      OR previous.result_id <> NEW.result_id OR previous.kind <> NEW.kind THEN
      RAISE EXCEPTION 'superseded result does not match';
    END IF;
  END IF;
  IF NEW.prescription_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.prescriptions p
    WHERE p.id = NEW.prescription_id AND p.organization_id = NEW.organization_id AND p.patient_id = NEW.patient_id
      AND p.kind::text = NEW.kind::text
  ) THEN
    RAISE EXCEPTION 'result order does not match the patient';
  END IF;
  IF NEW.performer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.correspondents c WHERE c.id = NEW.performer_id AND c.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'result performer does not belong to organization';
  END IF;
  IF NEW.file_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clinical_files f
    WHERE f.id = NEW.file_id AND f.organization_id = NEW.organization_id AND f.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'result file does not match the patient';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER diagnostic_results_validate BEFORE INSERT ON public.diagnostic_results FOR EACH ROW EXECUTE FUNCTION app_private.validate_diagnostic_result();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_diagnostic_result_child() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  record_json jsonb := to_jsonb(NEW);
  member_value uuid := nullif(record_json->>'membership_id', '')::uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.diagnostic_results r WHERE r.id = NEW.result_version_id AND r.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'result does not belong to organization';
  END IF;
  IF member_value IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.memberships m WHERE m.id = member_value AND m.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'result reader does not belong to organization';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER diagnostic_result_values_validate BEFORE INSERT ON public.diagnostic_result_values FOR EACH ROW EXECUTE FUNCTION app_private.validate_diagnostic_result_child();
--> statement-breakpoint
CREATE TRIGGER diagnostic_result_events_validate BEFORE INSERT ON public.diagnostic_result_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_diagnostic_result_child();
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
    'patient_medication_events', 'patient_coverage_events', 'patient_referrals', 'patient_referral_events',
    'diagnostic_order_events', 'diagnostic_results', 'diagnostic_result_values', 'diagnostic_result_events'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
