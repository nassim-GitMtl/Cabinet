CREATE TABLE "general_medicine_medication_reviews" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"reviewed_on" date NOT NULL,
	"medicine_count" smallint NOT NULL,
	"changes" text,
	"next_review_on" date,
	"provider_id" uuid NOT NULL,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_medication_reviews_count_ck" CHECK ("general_medicine_medication_reviews"."medicine_count" between 0 and 200),
	CONSTRAINT "general_medicine_medication_reviews_changes_ck" CHECK ("general_medicine_medication_reviews"."changes" is null or length("general_medicine_medication_reviews"."changes") <= 1000),
	CONSTRAINT "general_medicine_medication_reviews_next_ck" CHECK ("general_medicine_medication_reviews"."next_review_on" is null or "general_medicine_medication_reviews"."next_review_on" > "general_medicine_medication_reviews"."reviewed_on"),
	CONSTRAINT "general_medicine_medication_reviews_error_ck" CHECK ("general_medicine_medication_reviews"."entered_in_error" = (coalesce(length(trim("general_medicine_medication_reviews"."error_reason")), 0) > 0))
);
--> statement-breakpoint
CREATE TABLE "general_medicine_screening_records" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"code" text NOT NULL,
	"custom_label" text,
	"done_on" date NOT NULL,
	"approximate" boolean DEFAULT false NOT NULL,
	"result" text,
	"provider_id" uuid NOT NULL,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_screening_records_code_ck" CHECK ("general_medicine_screening_records"."code" in ('mammography', 'cervical_screening', 'colorectal_fit', 'colonoscopy', 'lipid_panel', 'fasting_glucose', 'bone_density', 'eye_exam', 'psa', 'hearing_test', 'dental_check', 'skin_exam', 'other')),
	CONSTRAINT "general_medicine_screening_records_label_ck" CHECK (("general_medicine_screening_records"."code" = 'other') = (coalesce(length(trim("general_medicine_screening_records"."custom_label")), 0) > 0)
    and ("general_medicine_screening_records"."custom_label" is null or length("general_medicine_screening_records"."custom_label") <= 120)),
	CONSTRAINT "general_medicine_screening_records_result_ck" CHECK ("general_medicine_screening_records"."result" is null or length("general_medicine_screening_records"."result") <= 300),
	CONSTRAINT "general_medicine_screening_records_error_ck" CHECK ("general_medicine_screening_records"."entered_in_error" = (coalesce(length(trim("general_medicine_screening_records"."error_reason")), 0) > 0))
);
--> statement-breakpoint
ALTER TABLE "general_medicine_medication_reviews" ADD CONSTRAINT "general_medicine_medication_reviews_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_medication_reviews" ADD CONSTRAINT "general_medicine_medication_reviews_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_medication_reviews" ADD CONSTRAINT "general_medicine_medication_reviews_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_medication_reviews" ADD CONSTRAINT "general_medicine_medication_reviews_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_screening_records" ADD CONSTRAINT "general_medicine_screening_records_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_screening_records" ADD CONSTRAINT "general_medicine_screening_records_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_screening_records" ADD CONSTRAINT "general_medicine_screening_records_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_screening_records" ADD CONSTRAINT "general_medicine_screening_records_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "general_medicine_medication_reviews_patient_idx" ON "general_medicine_medication_reviews" USING btree ("organization_id","patient_id","reviewed_on");--> statement-breakpoint
CREATE INDEX "general_medicine_screening_records_patient_idx" ON "general_medicine_screening_records" USING btree ("organization_id","patient_id","code","done_on");
--> statement-breakpoint
-- Screening records and medication reviews: after insertion the only change is marking one entered in error, once;
-- the patient and the practitioner belong to the clinic (0093 guard).
CREATE TRIGGER general_medicine_screening_records_guard BEFORE INSERT OR UPDATE ON public.general_medicine_screening_records
FOR EACH ROW EXECUTE FUNCTION app_private.guard_follow_up_entry();
--> statement-breakpoint
CREATE TRIGGER general_medicine_medication_reviews_guard BEFORE INSERT OR UPDATE ON public.general_medicine_medication_reviews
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
    'general_medicine_education_sessions', 'general_medicine_ramadan_plans',
    'general_medicine_screening_records', 'general_medicine_medication_reviews'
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
    'general_medicine_education_sessions', 'general_medicine_ramadan_plans',
    'general_medicine_screening_records', 'general_medicine_medication_reviews'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
--> statement-breakpoint
ALTER TABLE public.general_medicine_screening_records ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_screening_records;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_screening_records
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_screening_records FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_screening_records TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.general_medicine_medication_reviews ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_medication_reviews;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_medication_reviews
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_medication_reviews FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_medication_reviews TO cabinet_app;
