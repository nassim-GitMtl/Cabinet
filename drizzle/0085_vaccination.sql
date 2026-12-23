CREATE TYPE "public"."vaccination_event_kind" AS ENUM('recorded', 'corrected', 'reaction', 'entered_in_error');--> statement-breakpoint
CREATE TYPE "public"."vaccination_origin" AS ENUM('this_clinic', 'elsewhere');--> statement-breakpoint
CREATE TYPE "public"."vaccination_route" AS ENUM('intramuscular', 'subcutaneous', 'intradermal', 'oral', 'nasal');--> statement-breakpoint
CREATE TYPE "public"."vaccination_site" AS ENUM('left_deltoid', 'right_deltoid', 'left_thigh', 'right_thigh', 'left_forearm', 'right_forearm', 'other');--> statement-breakpoint
CREATE TYPE "public"."vaccination_status" AS ENUM('given', 'entered_in_error');--> statement-breakpoint
CREATE TYPE "public"."vaccine_code" AS ENUM('bcg', 'hepatitis_b', 'polio_oral', 'polio_inactivated', 'pentavalent', 'hexavalent', 'pneumococcal', 'rotavirus', 'mmr', 'dtp', 'td', 'tetanus', 'influenza', 'covid19', 'meningococcal_acwy', 'yellow_fever', 'typhoid', 'hepatitis_a', 'hpv', 'varicella', 'rabies', 'other');--> statement-breakpoint
ALTER TYPE "public"."follow_up_reason" ADD VALUE 'vaccination_due';--> statement-breakpoint
CREATE TABLE "vaccination_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"vaccination_id" uuid NOT NULL,
	"supersedes_id" uuid,
	"event_kind" "vaccination_event_kind" NOT NULL,
	"status" "vaccination_status" NOT NULL,
	"vaccine_code" "vaccine_code" NOT NULL,
	"vaccine_name" text,
	"product" text,
	"dose_number" smallint,
	"booster" boolean DEFAULT false NOT NULL,
	"given_on" date NOT NULL,
	"origin" "vaccination_origin" NOT NULL,
	"administered_by_id" uuid,
	"place" text,
	"source" "medical_record_source",
	"lot" text,
	"expires_on" date,
	"route" "vaccination_route",
	"site" "vaccination_site",
	"next_due_on" date,
	"reaction" text,
	"note" text,
	"status_reason" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vaccination_events_name_ck" CHECK (("vaccination_events"."vaccine_code" = 'other') = (coalesce(length(trim("vaccination_events"."vaccine_name")), 0) between 1 and 120)),
	CONSTRAINT "vaccination_events_text_ck" CHECK (coalesce(length("vaccination_events"."product"), 0) <= 120 and coalesce(length("vaccination_events"."lot"), 0) <= 60 and coalesce(length("vaccination_events"."place"), 0) <= 200 and coalesce(length("vaccination_events"."reaction"), 0) <= 1000 and coalesce(length("vaccination_events"."note"), 0) <= 1000 and coalesce(length("vaccination_events"."status_reason"), 0) <= 500),
	CONSTRAINT "vaccination_events_dose_ck" CHECK ("vaccination_events"."dose_number" is null or "vaccination_events"."dose_number" between 1 and 20),
	CONSTRAINT "vaccination_events_origin_ck" CHECK (("vaccination_events"."origin" = 'this_clinic' and "vaccination_events"."administered_by_id" is not null and "vaccination_events"."place" is null and "vaccination_events"."source" is null) or ("vaccination_events"."origin" = 'elsewhere' and "vaccination_events"."administered_by_id" is null and "vaccination_events"."source" is not null)),
	CONSTRAINT "vaccination_events_next_ck" CHECK ("vaccination_events"."next_due_on" is null or "vaccination_events"."next_due_on" > "vaccination_events"."given_on"),
	CONSTRAINT "vaccination_events_site_ck" CHECK ("vaccination_events"."site" is null or "vaccination_events"."route" is null or "vaccination_events"."route" not in ('oral', 'nasal')),
	CONSTRAINT "vaccination_events_reaction_ck" CHECK ("vaccination_events"."event_kind" <> 'reaction' or coalesce(length(trim("vaccination_events"."reaction")), 0) >= 1),
	CONSTRAINT "vaccination_events_status_ck" CHECK (("vaccination_events"."status" = 'entered_in_error') = ("vaccination_events"."event_kind" = 'entered_in_error') and ("vaccination_events"."status" = 'given' or coalesce(length(trim("vaccination_events"."status_reason")), 0) >= 1))
);
--> statement-breakpoint
ALTER TABLE "patient_contacts" DROP CONSTRAINT "patient_contacts_reference";--> statement-breakpoint
ALTER TABLE "vaccination_events" ADD CONSTRAINT "vaccination_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vaccination_events" ADD CONSTRAINT "vaccination_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vaccination_events" ADD CONSTRAINT "vaccination_events_supersedes_id_vaccination_events_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."vaccination_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vaccination_events" ADD CONSTRAINT "vaccination_events_administered_by_id_memberships_id_fk" FOREIGN KEY ("administered_by_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vaccination_events" ADD CONSTRAINT "vaccination_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vaccination_events_patient_idx" ON "vaccination_events" USING btree ("organization_id","patient_id","given_on");--> statement-breakpoint
CREATE INDEX "vaccination_events_series_idx" ON "vaccination_events" USING btree ("organization_id","vaccination_id","recorded_at");--> statement-breakpoint
CREATE INDEX "vaccination_events_due_idx" ON "vaccination_events" USING btree ("organization_id","next_due_on") WHERE "vaccination_events"."next_due_on" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "vaccination_events_one_successor_uq" ON "vaccination_events" USING btree ("supersedes_id") WHERE "vaccination_events"."supersedes_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "vaccination_events_one_root_uq" ON "vaccination_events" USING btree ("vaccination_id") WHERE "vaccination_events"."supersedes_id" is null;--> statement-breakpoint
ALTER TABLE "patient_contacts" ADD CONSTRAINT "patient_contacts_reference" CHECK ((("patient_contacts"."reason"::text in ('appointment_reminder', 'no_show') and "patient_contacts"."appointment_id" is not null and "patient_contacts"."treatment_plan_id" is null and "patient_contacts"."visit_date" is null)
       or ("patient_contacts"."reason"::text in ('treatment_followup', 'estimate_followup') and "patient_contacts"."treatment_plan_id" is not null and "patient_contacts"."appointment_id" is null and "patient_contacts"."visit_date" is null)
       or ("patient_contacts"."reason"::text in ('recall', 'referral_thanks', 'vaccination_due') and "patient_contacts"."appointment_id" is null and "patient_contacts"."treatment_plan_id" is null and "patient_contacts"."visit_date" is null)
       or ("patient_contacts"."reason"::text = 'after_visit' and "patient_contacts"."visit_date" is not null and "patient_contacts"."appointment_id" is null and "patient_contacts"."treatment_plan_id" is null)
       or ("patient_contacts"."reason"::text = 'installment_due' and "patient_contacts"."appointment_id" is null and "patient_contacts"."treatment_plan_id" is null and "patient_contacts"."visit_date" is null))
       and (("patient_contacts"."reason"::text = 'installment_due') = ("patient_contacts"."installment_id" is not null)));--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_vaccination_event() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  previous public.vaccination_events%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'vaccination patient does not belong to organization';
  END IF;
  IF NEW.administered_by_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.memberships m WHERE m.id = NEW.administered_by_id AND m.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'vaccinator does not belong to organization';
  END IF;
  IF NEW.supersedes_id IS NOT NULL THEN
    SELECT * INTO previous FROM public.vaccination_events v WHERE v.id = NEW.supersedes_id;
    IF NOT FOUND OR previous.organization_id <> NEW.organization_id OR previous.patient_id <> NEW.patient_id
      OR previous.vaccination_id <> NEW.vaccination_id OR previous.status = 'entered_in_error' THEN
      RAISE EXCEPTION 'superseded vaccination does not match';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER vaccination_events_validate BEFORE INSERT ON public.vaccination_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_vaccination_event();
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
    'diagnostic_order_events', 'diagnostic_results', 'diagnostic_result_values', 'diagnostic_result_events',
    'vaccination_events'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
