CREATE TABLE "general_medicine_exacerbations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"care_plan_id" uuid NOT NULL,
	"started_on" date NOT NULL,
	"severity" text NOT NULL,
	"triggers" text,
	"treatment" text,
	"oral_corticosteroids" boolean NOT NULL,
	"emergency_visit" boolean NOT NULL,
	"hospitalised" boolean NOT NULL,
	"provider_id" uuid NOT NULL,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_exacerbations_severity_ck" CHECK ("general_medicine_exacerbations"."severity" in ('mild', 'moderate', 'severe')),
	CONSTRAINT "general_medicine_exacerbations_text_ck" CHECK (("general_medicine_exacerbations"."triggers" is null or length("general_medicine_exacerbations"."triggers") <= 300)
    and ("general_medicine_exacerbations"."treatment" is null or length("general_medicine_exacerbations"."treatment") <= 500)),
	CONSTRAINT "general_medicine_exacerbations_error_ck" CHECK ("general_medicine_exacerbations"."entered_in_error" = (coalesce(length(trim("general_medicine_exacerbations"."error_reason")), 0) > 0))
);
--> statement-breakpoint
CREATE TABLE "general_medicine_sore_throat_scores" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"encounter_id" uuid,
	"scored_on" date NOT NULL,
	"fever" boolean NOT NULL,
	"no_cough" boolean NOT NULL,
	"tender_nodes" boolean NOT NULL,
	"tonsils" boolean NOT NULL,
	"age_band" text NOT NULL,
	"age_from_birth_date" boolean NOT NULL,
	"total" smallint NOT NULL,
	"provider_id" uuid NOT NULL,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_sore_throat_scores_age_ck" CHECK ("general_medicine_sore_throat_scores"."age_band" in ('3_14', '15_44', '45_plus')),
	CONSTRAINT "general_medicine_sore_throat_scores_total_ck" CHECK ("general_medicine_sore_throat_scores"."total" = "general_medicine_sore_throat_scores"."fever"::int + "general_medicine_sore_throat_scores"."no_cough"::int + "general_medicine_sore_throat_scores"."tender_nodes"::int
    + "general_medicine_sore_throat_scores"."tonsils"::int + case "general_medicine_sore_throat_scores"."age_band" when '3_14' then 1 when '15_44' then 0 else -1 end),
	CONSTRAINT "general_medicine_sore_throat_scores_error_ck" CHECK ("general_medicine_sore_throat_scores"."entered_in_error" = (coalesce(length(trim("general_medicine_sore_throat_scores"."error_reason")), 0) > 0))
);
--> statement-breakpoint
ALTER TABLE "general_medicine_exacerbations" ADD CONSTRAINT "general_medicine_exacerbations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_exacerbations" ADD CONSTRAINT "general_medicine_exacerbations_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_exacerbations" ADD CONSTRAINT "general_medicine_exacerbations_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_exacerbations" ADD CONSTRAINT "general_medicine_exacerbations_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_sore_throat_scores" ADD CONSTRAINT "general_medicine_sore_throat_scores_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_sore_throat_scores" ADD CONSTRAINT "general_medicine_sore_throat_scores_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_sore_throat_scores" ADD CONSTRAINT "general_medicine_sore_throat_scores_encounter_id_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."encounters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_sore_throat_scores" ADD CONSTRAINT "general_medicine_sore_throat_scores_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_sore_throat_scores" ADD CONSTRAINT "general_medicine_sore_throat_scores_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "general_medicine_exacerbations_plan_idx" ON "general_medicine_exacerbations" USING btree ("organization_id","care_plan_id","started_on");--> statement-breakpoint
CREATE INDEX "general_medicine_exacerbations_patient_idx" ON "general_medicine_exacerbations" USING btree ("organization_id","patient_id","started_on");--> statement-breakpoint
CREATE INDEX "general_medicine_sore_throat_scores_patient_idx" ON "general_medicine_sore_throat_scores" USING btree ("organization_id","patient_id","scored_on");--> statement-breakpoint
CREATE INDEX "general_medicine_sore_throat_scores_encounter_idx" ON "general_medicine_sore_throat_scores" USING btree ("encounter_id");
--> statement-breakpoint
-- Follow-up rows of the general medicine module: after insertion the only change is marking one entered in error, once.
-- The patient, the practitioner, the follow-up plan (when the row has one) and the visit encounter (when it has one)
-- belong to the clinic, and the plan and the encounter to the patient.
CREATE OR REPLACE FUNCTION app_private.guard_follow_up_entry() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  encounter uuid;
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
    (to_jsonb(NEW) ->> 'care_plan_id')::uuid);
  encounter := (to_jsonb(NEW) ->> 'encounter_id')::uuid;
  IF encounter IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.encounters e WHERE e.id = encounter AND e.organization_id = NEW.organization_id AND e.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'follow-up encounter does not belong to the patient';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER general_medicine_sore_throat_scores_guard BEFORE INSERT OR UPDATE ON public.general_medicine_sore_throat_scores
FOR EACH ROW EXECUTE FUNCTION app_private.guard_follow_up_entry();
--> statement-breakpoint
CREATE TRIGGER general_medicine_exacerbations_guard BEFORE INSERT OR UPDATE ON public.general_medicine_exacerbations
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
    'general_medicine_sore_throat_scores', 'general_medicine_exacerbations'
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
    'note_templates', 'general_medicine_sore_throat_scores', 'general_medicine_exacerbations'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
--> statement-breakpoint
ALTER TABLE public.general_medicine_sore_throat_scores ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_sore_throat_scores;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_sore_throat_scores
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_sore_throat_scores FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_sore_throat_scores TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.general_medicine_exacerbations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_exacerbations;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_exacerbations
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_exacerbations FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_exacerbations TO cabinet_app;
