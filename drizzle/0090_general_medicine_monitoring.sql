CREATE TYPE "public"."general_medicine_check_status" AS ENUM('active', 'stopped');--> statement-breakpoint
CREATE TABLE "general_medicine_monitoring_checks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"care_plan_id" uuid NOT NULL,
	"code" text NOT NULL,
	"custom_label" text,
	"interval_months" smallint NOT NULL,
	"started_on" date NOT NULL,
	"provider_id" uuid NOT NULL,
	"status" "general_medicine_check_status" DEFAULT 'active' NOT NULL,
	"stopped_at" timestamp with time zone,
	"stopped_by_user_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "general_medicine_monitoring_checks_code_ck" CHECK ("general_medicine_monitoring_checks"."code" in ('hba1c', 'fasting_glucose', 'lipid_panel', 'creatinine_egfr', 'potassium', 'urine_albumin', 'liver_enzymes', 'tsh', 'free_t4', 'inr', 'ecg', 'eye_exam', 'foot_exam', 'spirometry', 'peak_flow', 'inhaler_technique', 'influenza_vaccine', 'pneumococcal_vaccine', 'weight_waist', 'other')),
	CONSTRAINT "general_medicine_monitoring_checks_label_ck" CHECK (("general_medicine_monitoring_checks"."code" = 'other') = ("general_medicine_monitoring_checks"."custom_label" is not null)
    and ("general_medicine_monitoring_checks"."custom_label" is null or length(trim("general_medicine_monitoring_checks"."custom_label")) between 1 and 120)),
	CONSTRAINT "general_medicine_monitoring_checks_interval_ck" CHECK ("general_medicine_monitoring_checks"."interval_months" between 1 and 60),
	CONSTRAINT "general_medicine_monitoring_checks_stopped_ck" CHECK (("general_medicine_monitoring_checks"."status" = 'stopped') = ("general_medicine_monitoring_checks"."stopped_at" is not null)
    and ("general_medicine_monitoring_checks"."stopped_at" is null) = ("general_medicine_monitoring_checks"."stopped_by_user_id" is null))
);
--> statement-breakpoint
CREATE TABLE "general_medicine_monitoring_records" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"check_id" uuid NOT NULL,
	"done_on" date NOT NULL,
	"result" text,
	"provider_id" uuid NOT NULL,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "general_medicine_monitoring_records_result_ck" CHECK ("general_medicine_monitoring_records"."result" is null or length("general_medicine_monitoring_records"."result") <= 500),
	CONSTRAINT "general_medicine_monitoring_records_error_ck" CHECK ("general_medicine_monitoring_records"."entered_in_error" = (coalesce(length(trim("general_medicine_monitoring_records"."error_reason")), 0) > 0))
);
--> statement-breakpoint
ALTER TABLE "general_medicine_monitoring_checks" ADD CONSTRAINT "general_medicine_monitoring_checks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_monitoring_checks" ADD CONSTRAINT "general_medicine_monitoring_checks_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_monitoring_checks" ADD CONSTRAINT "general_medicine_monitoring_checks_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_monitoring_checks" ADD CONSTRAINT "general_medicine_monitoring_checks_stopped_by_user_id_users_id_fk" FOREIGN KEY ("stopped_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_monitoring_checks" ADD CONSTRAINT "general_medicine_monitoring_checks_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_monitoring_records" ADD CONSTRAINT "general_medicine_monitoring_records_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_monitoring_records" ADD CONSTRAINT "general_medicine_monitoring_records_check_id_general_medicine_monitoring_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."general_medicine_monitoring_checks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_monitoring_records" ADD CONSTRAINT "general_medicine_monitoring_records_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "general_medicine_monitoring_records" ADD CONSTRAINT "general_medicine_monitoring_records_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "general_medicine_monitoring_checks_patient_idx" ON "general_medicine_monitoring_checks" USING btree ("organization_id","patient_id","care_plan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "general_medicine_monitoring_checks_active_uq" ON "general_medicine_monitoring_checks" USING btree ("organization_id","care_plan_id","code") WHERE "general_medicine_monitoring_checks"."status" = 'active' and "general_medicine_monitoring_checks"."code" <> 'other';--> statement-breakpoint
CREATE INDEX "general_medicine_monitoring_records_check_idx" ON "general_medicine_monitoring_records" USING btree ("check_id","done_on");--> statement-breakpoint
-- General medicine module keys (src/specialties/general_medicine/manifest.ts), as 0072 did for dentistry: whoever
-- reads, writes or signs clinical records gets the same right in the module; owners and the built-in practitioner role
-- also manage it, as in new clinics. Dental system roles are left out. Every clinic gets them, so a dental clinic that
-- takes up general medicine later finds its roles ready: the keys do nothing while the clinic does not practise it
-- (permissionsForSpecialties). Additive only.
UPDATE public.roles r SET permissions = r.permissions || ARRAY['general_medicine.read']::text[]
 WHERE (r.key = 'owner' OR 'clinical.read' = ANY(r.permissions))
   AND NOT (r.is_system AND r.key IN ('dentist', 'hygienist', 'assistant')) AND NOT ('general_medicine.read' = ANY(r.permissions));
--> statement-breakpoint
UPDATE public.roles r SET permissions = r.permissions || ARRAY['general_medicine.record']::text[]
 WHERE (r.key = 'owner' OR 'clinical.write' = ANY(r.permissions))
   AND NOT (r.is_system AND r.key IN ('dentist', 'hygienist', 'assistant')) AND NOT ('general_medicine.record' = ANY(r.permissions));
--> statement-breakpoint
UPDATE public.roles r SET permissions = r.permissions || ARRAY['general_medicine.sign']::text[]
 WHERE (r.key = 'owner' OR 'clinical.sign' = ANY(r.permissions))
   AND NOT (r.is_system AND r.key IN ('dentist', 'hygienist', 'assistant')) AND NOT ('general_medicine.sign' = ANY(r.permissions));
--> statement-breakpoint
UPDATE public.roles r SET permissions = r.permissions || ARRAY['general_medicine.manage']::text[]
 WHERE r.is_system AND r.key IN ('owner', 'practitioner') AND NOT ('general_medicine.manage' = ANY(r.permissions));
--> statement-breakpoint
-- Checks belong to a chronic follow-up plan of the same patient and clinic; patient, plan, check and author never
-- change; a stopped check is closed.
CREATE OR REPLACE FUNCTION app_private.guard_monitoring_check() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.organization_id <> OLD.organization_id OR NEW.patient_id <> OLD.patient_id OR NEW.care_plan_id <> OLD.care_plan_id
      OR NEW.code <> OLD.code OR NEW.custom_label IS DISTINCT FROM OLD.custom_label OR NEW.created_by_user_id <> OLD.created_by_user_id THEN
      RAISE EXCEPTION 'monitoring check owner cannot change';
    END IF;
    IF OLD.status = 'stopped' THEN RAISE EXCEPTION 'stopped monitoring check cannot change'; END IF;
  ELSIF NEW.status <> 'active' THEN
    RAISE EXCEPTION 'monitoring check starts active';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'monitoring check patient does not belong to organization';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'monitoring check practitioner does not belong to organization';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.chronic_care_events e
     WHERE e.care_plan_id = NEW.care_plan_id AND e.organization_id = NEW.organization_id AND e.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'monitoring check care plan does not belong to the patient';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER general_medicine_monitoring_checks_guard BEFORE INSERT OR UPDATE ON public.general_medicine_monitoring_checks
FOR EACH ROW EXECUTE FUNCTION app_private.guard_monitoring_check();
--> statement-breakpoint
-- Records are added to an active check of the same clinic, with a practitioner of the clinic; afterwards the only change
-- is marking one entered in error, once.
CREATE OR REPLACE FUNCTION app_private.guard_monitoring_record() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  monitored public.general_medicine_monitoring_checks%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.entered_in_error OR NOT NEW.entered_in_error
      OR (to_jsonb(NEW) - 'entered_in_error' - 'error_reason') <> (to_jsonb(OLD) - 'entered_in_error' - 'error_reason') THEN
      RAISE EXCEPTION 'monitoring record cannot change';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO monitored FROM public.general_medicine_monitoring_checks c WHERE c.id = NEW.check_id;
  IF NOT FOUND OR monitored.organization_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'monitoring check does not belong to organization';
  END IF;
  IF monitored.status <> 'active' THEN
    RAISE EXCEPTION 'monitoring check is stopped';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'monitoring record practitioner does not belong to organization';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER general_medicine_monitoring_records_guard BEFORE INSERT OR UPDATE ON public.general_medicine_monitoring_records
FOR EACH ROW EXECUTE FUNCTION app_private.guard_monitoring_record();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.custom_policy_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'memberships', 'audit_events', 'shared_access_events', 'odontogram_findings', 'patient_dentitions',
    'dentistry_perio_charts', 'dentistry_perio_teeth',
    'dentistry_endo_treatments', 'dentistry_endo_canals', 'dentistry_endo_sessions',
    'general_medicine_monitoring_checks', 'general_medicine_monitoring_records'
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
    'general_medicine_monitoring_checks', 'general_medicine_monitoring_records'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
--> statement-breakpoint
ALTER TABLE public.general_medicine_monitoring_checks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_monitoring_checks;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_monitoring_checks
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_monitoring_checks FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_monitoring_checks TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.general_medicine_monitoring_records ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS general_medicine_scope ON public.general_medicine_monitoring_records;
--> statement-breakpoint
CREATE POLICY general_medicine_scope ON public.general_medicine_monitoring_records
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('general_medicine')));
--> statement-breakpoint
REVOKE ALL ON public.general_medicine_monitoring_records FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.general_medicine_monitoring_records TO cabinet_app;
