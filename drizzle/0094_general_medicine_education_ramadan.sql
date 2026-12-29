CREATE TABLE "general_medicine_education_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"care_plan_id" uuid NOT NULL,
	"given_on" date NOT NULL,
	"topics" text[] NOT NULL,
	"other_topic" text,
	"note" text,
	"provider_id" uuid NOT NULL,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_education_sessions_topics_ck" CHECK (cardinality("general_medicine_education_sessions"."topics") between 1 and 11
    and "general_medicine_education_sessions"."topics" <@ array['disease', 'nutrition', 'physical_activity', 'glucose_monitoring', 'hypoglycaemia', 'medication', 'insulin', 'foot_care', 'sick_days', 'ramadan', 'other']::text[]),
	CONSTRAINT "general_medicine_education_sessions_other_ck" CHECK (('other' = any("general_medicine_education_sessions"."topics")) = (coalesce(length(trim("general_medicine_education_sessions"."other_topic")), 0) > 0)
    and ("general_medicine_education_sessions"."other_topic" is null or length("general_medicine_education_sessions"."other_topic") <= 120)),
	CONSTRAINT "general_medicine_education_sessions_note_ck" CHECK ("general_medicine_education_sessions"."note" is null or length("general_medicine_education_sessions"."note") <= 500),
	CONSTRAINT "general_medicine_education_sessions_error_ck" CHECK ("general_medicine_education_sessions"."entered_in_error" = (coalesce(length(trim("general_medicine_education_sessions"."error_reason")), 0) > 0))
);
--> statement-breakpoint
CREATE TABLE "general_medicine_ramadan_plans" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"care_plan_id" uuid NOT NULL,
	"hijri_year" smallint NOT NULL,
	"discussed_on" date NOT NULL,
	"risk_category" text NOT NULL,
	"risk_source" text NOT NULL,
	"decision" text NOT NULL,
	"treatment_changes" text,
	"monitoring" text,
	"break_fast" text,
	"provider_id" uuid NOT NULL,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_ramadan_plans_year_ck" CHECK ("general_medicine_ramadan_plans"."hijri_year" between 1440 and 1600),
	CONSTRAINT "general_medicine_ramadan_plans_risk_ck" CHECK ("general_medicine_ramadan_plans"."risk_category" in ('low', 'moderate', 'high')
    and length(trim("general_medicine_ramadan_plans"."risk_source")) between 1 and 300),
	CONSTRAINT "general_medicine_ramadan_plans_decision_ck" CHECK ("general_medicine_ramadan_plans"."decision" in ('may_fast', 'may_fast_with_changes', 'advised_not_to_fast')),
	CONSTRAINT "general_medicine_ramadan_plans_text_ck" CHECK (("general_medicine_ramadan_plans"."treatment_changes" is null or length("general_medicine_ramadan_plans"."treatment_changes") <= 1000)
    and ("general_medicine_ramadan_plans"."monitoring" is null or length("general_medicine_ramadan_plans"."monitoring") <= 500) and ("general_medicine_ramadan_plans"."break_fast" is null or length("general_medicine_ramadan_plans"."break_fast") <= 500)),
	CONSTRAINT "general_medicine_ramadan_plans_error_ck" CHECK ("general_medicine_ramadan_plans"."entered_in_error" = (coalesce(length(trim("general_medicine_ramadan_plans"."error_reason")), 0) > 0))
);
--> statement-breakpoint
ALTER TABLE "general_medicine_education_sessions" ADD CONSTRAINT "general_medicine_education_sessions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_education_sessions" ADD CONSTRAINT "general_medicine_education_sessions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_education_sessions" ADD CONSTRAINT "general_medicine_education_sessions_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_education_sessions" ADD CONSTRAINT "general_medicine_education_sessions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_ramadan_plans" ADD CONSTRAINT "general_medicine_ramadan_plans_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_ramadan_plans" ADD CONSTRAINT "general_medicine_ramadan_plans_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_ramadan_plans" ADD CONSTRAINT "general_medicine_ramadan_plans_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_ramadan_plans" ADD CONSTRAINT "general_medicine_ramadan_plans_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "general_medicine_education_sessions_plan_idx" ON "general_medicine_education_sessions" USING btree ("organization_id","care_plan_id","given_on");--> statement-breakpoint
CREATE INDEX "general_medicine_ramadan_plans_plan_idx" ON "general_medicine_ramadan_plans" USING btree ("organization_id","care_plan_id","hijri_year");
--> statement-breakpoint
-- Education sessions and Ramadan plans: after insertion the only change is marking one entered in error, once; the
-- patient, the practitioner and the follow-up plan belong to the clinic and the plan to the patient (0093 guard).
CREATE TRIGGER general_medicine_education_sessions_guard BEFORE INSERT OR UPDATE ON public.general_medicine_education_sessions
FOR EACH ROW EXECUTE FUNCTION app_private.guard_follow_up_entry();
--> statement-breakpoint
CREATE TRIGGER general_medicine_ramadan_plans_guard BEFORE INSERT OR UPDATE ON public.general_medicine_ramadan_plans
FOR EACH ROW EXECUTE FUNCTION app_private.guard_follow_up_entry();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.custom_policy_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'memberships', 'audit_events', 'shared_access_events', 'odontogram_findings', 'patient_dentitions',
    'dentistry_perio_charts', 'dentistry_perio_teeth',
    'dentistry_endo_treatments', 'dentistry_endo_canals', 'dentistry_endo_sessions',
    'general_medicine_monitoring_checks', 'general_medicine_monitoring_records',
    'general_medicine_targets', 'general_medicine_home_bp_series', 'general_medicine_home_bp_readings', 'general_medicine_inr_entries',
    'general_medicine_sore_throat_scores', 'general_medicine_exacerbations',
    'general_medicine_education_sessions', 'general_medicine_ramadan_plans'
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
    'general_medicine_targets', 'general_medicine_home_bp_series', 'general_medicine_inr_entries',
    'note_templates', 'general_medicine_sore_throat_scores', 'general_medicine_exacerbations',
    'general_medicine_education_sessions', 'general_medicine_ramadan_plans'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
--> statement-breakpoint
ALTER TABLE public.general_medicine_education_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_education_sessions;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_education_sessions
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_education_sessions FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_education_sessions TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.general_medicine_ramadan_plans ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_ramadan_plans;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_ramadan_plans
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_ramadan_plans FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_ramadan_plans TO cabinet_app;
