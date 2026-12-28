CREATE TYPE "public"."general_medicine_target_status" AS ENUM('active', 'ended');--> statement-breakpoint
ALTER TYPE "public"."chronic_care_program" ADD VALUE 'anticoagulation' BEFORE 'other';--> statement-breakpoint
CREATE TABLE "general_medicine_targets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"care_plan_id" uuid NOT NULL,
	"measure" text NOT NULL,
	"low_value" numeric(6, 2),
	"high_value" numeric(6, 2),
	"diastolic_high" smallint,
	"provider_id" uuid NOT NULL,
	"status" "general_medicine_target_status" DEFAULT 'active' NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_by_user_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "general_medicine_targets_measure_ck" CHECK ("general_medicine_targets"."measure" in ('office_bp', 'home_bp', 'hba1c', 'fasting_glucose', 'ldl', 'tsh', 'weight', 'inr')),
	CONSTRAINT "general_medicine_targets_bounds_ck" CHECK (case when "general_medicine_targets"."measure" in ('office_bp', 'home_bp')
    then "general_medicine_targets"."low_value" is null and "general_medicine_targets"."high_value" between 60 and 250 and "general_medicine_targets"."diastolic_high" between 30 and 150 and "general_medicine_targets"."high_value" > "general_medicine_targets"."diastolic_high"
    else "general_medicine_targets"."diastolic_high" is null and ("general_medicine_targets"."low_value" is not null or "general_medicine_targets"."high_value" is not null)
      and coalesce("general_medicine_targets"."low_value", 1) > 0 and coalesce("general_medicine_targets"."high_value", 1) > 0
      and ("general_medicine_targets"."low_value" is null or "general_medicine_targets"."high_value" is null or "general_medicine_targets"."low_value" < "general_medicine_targets"."high_value") end),
	CONSTRAINT "general_medicine_targets_ended_ck" CHECK (("general_medicine_targets"."status" = 'ended') = ("general_medicine_targets"."ended_at" is not null)
    and ("general_medicine_targets"."ended_at" is null) = ("general_medicine_targets"."ended_by_user_id" is null))
);
--> statement-breakpoint
CREATE TABLE "general_medicine_home_bp_readings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"series_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"measured_on" date NOT NULL,
	"period" text NOT NULL,
	"systolic" smallint NOT NULL,
	"diastolic" smallint NOT NULL,
	"pulse" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_home_bp_readings_position_ck" CHECK ("general_medicine_home_bp_readings"."position" between 1 and 60),
	CONSTRAINT "general_medicine_home_bp_readings_period_ck" CHECK ("general_medicine_home_bp_readings"."period" in ('morning', 'evening', 'other')),
	CONSTRAINT "general_medicine_home_bp_readings_values_ck" CHECK ("general_medicine_home_bp_readings"."systolic" between 50 and 300 and "general_medicine_home_bp_readings"."diastolic" between 20 and 200
    and "general_medicine_home_bp_readings"."systolic" > "general_medicine_home_bp_readings"."diastolic" and ("general_medicine_home_bp_readings"."pulse" is null or "general_medicine_home_bp_readings"."pulse" between 20 and 250))
);
--> statement-breakpoint
CREATE TABLE "general_medicine_home_bp_series" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"provider_id" uuid NOT NULL,
	"note" text,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_home_bp_series_note_ck" CHECK ("general_medicine_home_bp_series"."note" is null or length("general_medicine_home_bp_series"."note") <= 500),
	CONSTRAINT "general_medicine_home_bp_series_error_ck" CHECK ("general_medicine_home_bp_series"."entered_in_error" = (coalesce(length(trim("general_medicine_home_bp_series"."error_reason")), 0) > 0))
);
--> statement-breakpoint
CREATE TABLE "general_medicine_inr_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"care_plan_id" uuid NOT NULL,
	"measured_on" date NOT NULL,
	"inr" numeric(4, 2) NOT NULL,
	"target_low" numeric(6, 2),
	"target_high" numeric(6, 2),
	"dose" text,
	"next_inr_on" date,
	"provider_id" uuid NOT NULL,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_inr_entries_inr_ck" CHECK ("general_medicine_inr_entries"."inr" between 0.5 and 20),
	CONSTRAINT "general_medicine_inr_entries_dose_ck" CHECK ("general_medicine_inr_entries"."dose" is null or length("general_medicine_inr_entries"."dose") <= 300),
	CONSTRAINT "general_medicine_inr_entries_next_ck" CHECK ("general_medicine_inr_entries"."next_inr_on" is null or "general_medicine_inr_entries"."next_inr_on" >= "general_medicine_inr_entries"."measured_on"),
	CONSTRAINT "general_medicine_inr_entries_range_ck" CHECK ("general_medicine_inr_entries"."target_low" is null or "general_medicine_inr_entries"."target_high" is null or "general_medicine_inr_entries"."target_low" < "general_medicine_inr_entries"."target_high"),
	CONSTRAINT "general_medicine_inr_entries_error_ck" CHECK ("general_medicine_inr_entries"."entered_in_error" = (coalesce(length(trim("general_medicine_inr_entries"."error_reason")), 0) > 0))
);
--> statement-breakpoint
ALTER TABLE "general_medicine_targets" ADD CONSTRAINT "general_medicine_targets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_targets" ADD CONSTRAINT "general_medicine_targets_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_targets" ADD CONSTRAINT "general_medicine_targets_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_targets" ADD CONSTRAINT "general_medicine_targets_ended_by_user_id_users_id_fk" FOREIGN KEY ("ended_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_targets" ADD CONSTRAINT "general_medicine_targets_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_home_bp_readings" ADD CONSTRAINT "general_medicine_home_bp_readings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_home_bp_readings" ADD CONSTRAINT "general_medicine_home_bp_readings_series_id_general_medicine_home_bp_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."general_medicine_home_bp_series"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_home_bp_series" ADD CONSTRAINT "general_medicine_home_bp_series_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_home_bp_series" ADD CONSTRAINT "general_medicine_home_bp_series_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_home_bp_series" ADD CONSTRAINT "general_medicine_home_bp_series_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_home_bp_series" ADD CONSTRAINT "general_medicine_home_bp_series_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_inr_entries" ADD CONSTRAINT "general_medicine_inr_entries_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_inr_entries" ADD CONSTRAINT "general_medicine_inr_entries_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_inr_entries" ADD CONSTRAINT "general_medicine_inr_entries_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_inr_entries" ADD CONSTRAINT "general_medicine_inr_entries_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "general_medicine_targets_patient_idx" ON "general_medicine_targets" USING btree ("organization_id","patient_id","care_plan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "general_medicine_targets_active_uq" ON "general_medicine_targets" USING btree ("organization_id","care_plan_id","measure") WHERE "general_medicine_targets"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "general_medicine_home_bp_readings_position_uq" ON "general_medicine_home_bp_readings" USING btree ("series_id","position");--> statement-breakpoint
CREATE INDEX "general_medicine_home_bp_series_patient_idx" ON "general_medicine_home_bp_series" USING btree ("organization_id","patient_id","created_at");--> statement-breakpoint
CREATE INDEX "general_medicine_inr_entries_plan_idx" ON "general_medicine_inr_entries" USING btree ("organization_id","care_plan_id","measured_on");--> statement-breakpoint
CREATE INDEX "general_medicine_inr_entries_patient_idx" ON "general_medicine_inr_entries" USING btree ("organization_id","patient_id","measured_on");
--> statement-breakpoint
-- Same membership rule for every follow-up row: the patient, the practitioner and the follow-up plan belong to the clinic
-- and the plan to the patient.
CREATE OR REPLACE FUNCTION app_private.check_follow_up_owner(org uuid, patient uuid, provider uuid, care_plan uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = patient AND p.organization_id = org) THEN
    RAISE EXCEPTION 'follow-up patient does not belong to organization';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = provider AND m.organization_id = org) THEN
    RAISE EXCEPTION 'follow-up practitioner does not belong to organization';
  END IF;
  IF care_plan IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.chronic_care_events e WHERE e.care_plan_id = care_plan AND e.organization_id = org AND e.patient_id = patient
  ) THEN
    RAISE EXCEPTION 'follow-up care plan does not belong to the patient';
  END IF;
END $$;
--> statement-breakpoint
-- A target is never edited: the only change is ending it, once.
CREATE OR REPLACE FUNCTION app_private.guard_follow_up_target() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'ended' OR NEW.status <> 'ended'
      OR (to_jsonb(NEW) - 'status' - 'ended_at' - 'ended_by_user_id' - 'updated_at' - 'version')
        <> (to_jsonb(OLD) - 'status' - 'ended_at' - 'ended_by_user_id' - 'updated_at' - 'version') THEN
      RAISE EXCEPTION 'follow-up target cannot change';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status <> 'active' THEN RAISE EXCEPTION 'follow-up target starts active'; END IF;
  PERFORM app_private.check_follow_up_owner(NEW.organization_id, NEW.patient_id, NEW.provider_id, NEW.care_plan_id);
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER general_medicine_targets_guard BEFORE INSERT OR UPDATE ON public.general_medicine_targets
FOR EACH ROW EXECUTE FUNCTION app_private.guard_follow_up_target();
--> statement-breakpoint
-- Home series and INR entries: after insertion the only change is marking one entered in error, once.
CREATE OR REPLACE FUNCTION app_private.guard_follow_up_entry() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.entered_in_error OR NOT NEW.entered_in_error
      OR (to_jsonb(NEW) - 'entered_in_error' - 'error_reason') <> (to_jsonb(OLD) - 'entered_in_error' - 'error_reason') THEN
      RAISE EXCEPTION 'follow-up entry cannot change';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.entered_in_error THEN RAISE EXCEPTION 'follow-up entry starts valid'; END IF;
  PERFORM app_private.check_follow_up_owner(NEW.organization_id, NEW.patient_id, NEW.provider_id,
    CASE WHEN TG_TABLE_NAME = 'general_medicine_inr_entries' THEN (to_jsonb(NEW) ->> 'care_plan_id')::uuid END);
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER general_medicine_home_bp_series_guard BEFORE INSERT OR UPDATE ON public.general_medicine_home_bp_series
FOR EACH ROW EXECUTE FUNCTION app_private.guard_follow_up_entry();
--> statement-breakpoint
CREATE TRIGGER general_medicine_inr_entries_guard BEFORE INSERT OR UPDATE ON public.general_medicine_inr_entries
FOR EACH ROW EXECUTE FUNCTION app_private.guard_follow_up_entry();
--> statement-breakpoint
-- Readings are written with their series, in the transaction that creates it (now() is that transaction's start), to a
-- series of the same clinic.
CREATE OR REPLACE FUNCTION app_private.guard_home_bp_reading() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  series public.general_medicine_home_bp_series%ROWTYPE;
BEGIN
  SELECT * INTO series FROM public.general_medicine_home_bp_series s WHERE s.id = NEW.series_id;
  IF NOT FOUND OR series.organization_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'home blood-pressure series does not belong to organization';
  END IF;
  IF series.created_at <> now() OR series.entered_in_error THEN
    RAISE EXCEPTION 'home blood-pressure readings are added with their series';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER general_medicine_home_bp_readings_guard BEFORE INSERT OR UPDATE ON public.general_medicine_home_bp_readings
FOR EACH ROW EXECUTE FUNCTION app_private.guard_home_bp_reading();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.custom_policy_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'memberships', 'audit_events', 'shared_access_events', 'odontogram_findings', 'patient_dentitions',
    'dentistry_perio_charts', 'dentistry_perio_teeth',
    'dentistry_endo_treatments', 'dentistry_endo_canals', 'dentistry_endo_sessions',
    'general_medicine_monitoring_checks', 'general_medicine_monitoring_records',
    'general_medicine_targets', 'general_medicine_home_bp_series', 'general_medicine_home_bp_readings', 'general_medicine_inr_entries'
  ]::text[] $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.no_delete_tables() RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'payments', 'cash_sessions', 'expenses', 'appointments', 'booking_requests',
    'treatment_plans', 'clinical_notes', 'questionnaire_versions', 'inventory_items',
    'inventory_purchase_orders', 'inventory_item_identifiers', 'procedure_consumptions',
    'sterilizers', 'instrument_sets', 'sterilization_cycles', 'sterilization_packs', 'sterilization_pack_uses',
    'questionnaire_tablet_sessions', 'sync_nodes', 'provider_service_terms', 'patient_journey_items',
    'outbound_messages', 'whatsapp_replies', 'whatsapp_staff_messages',
    'waitlist_entries', 'waitlist_slots', 'waitlist_offers', 'questionnaire_assignments',
    'subscription_plans', 'medical_document_templates', 'prescription_templates', 'correspondents',
    'patient_dentitions', 'dentistry_perio_charts', 'dentistry_perio_teeth',
    'dentistry_endo_treatments', 'dentistry_endo_canals', 'dentistry_endo_sessions',
    'general_medicine_monitoring_checks', 'general_medicine_monitoring_records',
    'general_medicine_targets', 'general_medicine_home_bp_series', 'general_medicine_inr_entries'
  ]::text[] $$;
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
    'vaccination_events', 'general_medicine_home_bp_readings'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
--> statement-breakpoint
ALTER TABLE public.general_medicine_targets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_targets;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_targets
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_targets FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_targets TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.general_medicine_home_bp_series ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_home_bp_series;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_home_bp_series
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_home_bp_series FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_home_bp_series TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.general_medicine_inr_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_inr_entries;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_inr_entries
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_inr_entries FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_inr_entries TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.general_medicine_home_bp_readings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_home_bp_readings;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_home_bp_readings
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_home_bp_readings FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.general_medicine_home_bp_readings TO cabinet_app;
