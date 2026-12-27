CREATE TYPE "public"."dentistry_apical_diagnosis" AS ENUM('normal', 'symptomatic_apical_periodontitis', 'asymptomatic_apical_periodontitis', 'acute_apical_abscess', 'chronic_apical_abscess', 'condensing_osteitis');--> statement-breakpoint
CREATE TYPE "public"."dentistry_endo_kind" AS ENUM('initial', 'retreatment');--> statement-breakpoint
CREATE TYPE "public"."dentistry_endo_status" AS ENUM('open', 'completed', 'abandoned', 'entered_in_error');--> statement-breakpoint
CREATE TYPE "public"."dentistry_pulp_diagnosis" AS ENUM('normal', 'reversible_pulpitis', 'symptomatic_irreversible_pulpitis', 'asymptomatic_irreversible_pulpitis', 'necrosis', 'previously_treated', 'previously_initiated');--> statement-breakpoint
CREATE TABLE "dentistry_endo_canals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"treatment_id" uuid NOT NULL,
	"name" text NOT NULL,
	"reference_point" text,
	"working_length_tenths" smallint,
	"length_method" text,
	"master_file_size" smallint,
	"master_taper" smallint,
	"removed" boolean DEFAULT false NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dentistry_endo_canals_name_ck" CHECK ("dentistry_endo_canals"."name" in ('single', 'B', 'L', 'P', 'M', 'D', 'MB', 'MB2', 'DB', 'ML', 'MM', 'DL', 'C')),
	CONSTRAINT "dentistry_endo_canals_reference_ck" CHECK ("dentistry_endo_canals"."reference_point" is null or length("dentistry_endo_canals"."reference_point") between 1 and 60),
	CONSTRAINT "dentistry_endo_canals_length_ck" CHECK ("dentistry_endo_canals"."working_length_tenths" is null or ("dentistry_endo_canals"."working_length_tenths" between 30 and 400
    and "dentistry_endo_canals"."working_length_tenths" % 5 = 0)),
	CONSTRAINT "dentistry_endo_canals_method_ck" CHECK ("dentistry_endo_canals"."length_method" is null or "dentistry_endo_canals"."length_method" in ('apex_locator', 'radiograph', 'both')),
	CONSTRAINT "dentistry_endo_canals_file_ck" CHECK (("dentistry_endo_canals"."master_file_size" is null or "dentistry_endo_canals"."master_file_size" in (6, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 110, 120, 130, 140))
    and ("dentistry_endo_canals"."master_taper" is null or ("dentistry_endo_canals"."master_file_size" is not null and "dentistry_endo_canals"."master_taper" between 2 and 12)))
);
--> statement-breakpoint
CREATE TABLE "dentistry_endo_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"treatment_id" uuid NOT NULL,
	"performed_on" date NOT NULL,
	"provider_id" uuid NOT NULL,
	"performed_procedure_id" uuid,
	"steps" text[] NOT NULL,
	"irrigants" text[] DEFAULT '{}'::text[] NOT NULL,
	"medication" text,
	"obturation_technique" text,
	"sealer" text,
	"note" text,
	"entered_in_error" boolean DEFAULT false NOT NULL,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dentistry_endo_sessions_steps_ck" CHECK (cardinality("dentistry_endo_sessions"."steps") > 0 and "dentistry_endo_sessions"."steps" <@ ARRAY['access', 'removal', 'working_length', 'shaping', 'irrigation', 'medication', 'obturation', 'temporary_seal']::text[]),
	CONSTRAINT "dentistry_endo_sessions_irrigants_ck" CHECK ("dentistry_endo_sessions"."irrigants" <@ ARRAY['sodium_hypochlorite', 'edta', 'chlorhexidine', 'citric_acid', 'saline']::text[]),
	CONSTRAINT "dentistry_endo_sessions_medication_ck" CHECK ("dentistry_endo_sessions"."medication" is null or ("dentistry_endo_sessions"."medication" in ('calcium_hydroxide', 'other') and 'medication' = any("dentistry_endo_sessions"."steps"))),
	CONSTRAINT "dentistry_endo_sessions_obturation_ck" CHECK (('obturation' = any("dentistry_endo_sessions"."steps")) = ("dentistry_endo_sessions"."obturation_technique" is not null)
    and ("dentistry_endo_sessions"."obturation_technique" is null or "dentistry_endo_sessions"."obturation_technique" in ('cold_lateral', 'warm_vertical', 'single_cone', 'carrier_based', 'paste', 'other'))
    and ("dentistry_endo_sessions"."sealer" is null or ("dentistry_endo_sessions"."obturation_technique" is not null and "dentistry_endo_sessions"."sealer" in ('resin', 'bioceramic', 'zinc_oxide_eugenol', 'calcium_hydroxide', 'other')))),
	CONSTRAINT "dentistry_endo_sessions_note_ck" CHECK ("dentistry_endo_sessions"."note" is null or length("dentistry_endo_sessions"."note") <= 1000),
	CONSTRAINT "dentistry_endo_sessions_error_ck" CHECK ("dentistry_endo_sessions"."entered_in_error" = (coalesce(length(trim("dentistry_endo_sessions"."error_reason")), 0) > 0))
);
--> statement-breakpoint
CREATE TABLE "dentistry_endo_treatments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"tooth_number" text NOT NULL,
	"kind" "dentistry_endo_kind" NOT NULL,
	"pulp_diagnosis" "dentistry_pulp_diagnosis",
	"apical_diagnosis" "dentistry_apical_diagnosis",
	"started_on" date NOT NULL,
	"provider_id" uuid NOT NULL,
	"status" "dentistry_endo_status" DEFAULT 'open' NOT NULL,
	"note" text,
	"completed_on" date,
	"completed_by_user_id" uuid,
	"completed_at" timestamp with time zone,
	"closing_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "dentistry_endo_treatments_tooth_ck" CHECK ("dentistry_endo_treatments"."tooth_number" ~ '^([1-4][1-8]|[5-8][1-5])$'),
	CONSTRAINT "dentistry_endo_treatments_note_ck" CHECK ("dentistry_endo_treatments"."note" is null or length("dentistry_endo_treatments"."note") <= 2000),
	CONSTRAINT "dentistry_endo_treatments_completed_ck" CHECK (("dentistry_endo_treatments"."status" in ('completed', 'entered_in_error')) = ("dentistry_endo_treatments"."completed_by_user_id" is not null)
    and ("dentistry_endo_treatments"."completed_by_user_id" is null) = ("dentistry_endo_treatments"."completed_at" is null) and ("dentistry_endo_treatments"."completed_by_user_id" is null) = ("dentistry_endo_treatments"."completed_on" is null)),
	CONSTRAINT "dentistry_endo_treatments_dates_ck" CHECK ("dentistry_endo_treatments"."completed_on" is null or "dentistry_endo_treatments"."completed_on" >= "dentistry_endo_treatments"."started_on"),
	CONSTRAINT "dentistry_endo_treatments_reason_ck" CHECK (("dentistry_endo_treatments"."status" in ('abandoned', 'entered_in_error')) = (coalesce(length(trim("dentistry_endo_treatments"."closing_reason")), 0) > 0))
);
--> statement-breakpoint
ALTER TABLE "dentistry_endo_canals" ADD CONSTRAINT "dentistry_endo_canals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_canals" ADD CONSTRAINT "dentistry_endo_canals_treatment_id_dentistry_endo_treatments_id_fk" FOREIGN KEY ("treatment_id") REFERENCES "public"."dentistry_endo_treatments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_canals" ADD CONSTRAINT "dentistry_endo_canals_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_sessions" ADD CONSTRAINT "dentistry_endo_sessions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_sessions" ADD CONSTRAINT "dentistry_endo_sessions_treatment_id_dentistry_endo_treatments_id_fk" FOREIGN KEY ("treatment_id") REFERENCES "public"."dentistry_endo_treatments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_sessions" ADD CONSTRAINT "dentistry_endo_sessions_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_sessions" ADD CONSTRAINT "dentistry_endo_sessions_performed_procedure_id_performed_procedures_id_fk" FOREIGN KEY ("performed_procedure_id") REFERENCES "public"."performed_procedures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_sessions" ADD CONSTRAINT "dentistry_endo_sessions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_treatments" ADD CONSTRAINT "dentistry_endo_treatments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_treatments" ADD CONSTRAINT "dentistry_endo_treatments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_treatments" ADD CONSTRAINT "dentistry_endo_treatments_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_treatments" ADD CONSTRAINT "dentistry_endo_treatments_completed_by_user_id_users_id_fk" FOREIGN KEY ("completed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_endo_treatments" ADD CONSTRAINT "dentistry_endo_treatments_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dentistry_endo_canals_name_uq" ON "dentistry_endo_canals" USING btree ("treatment_id","name");--> statement-breakpoint
CREATE INDEX "dentistry_endo_sessions_treatment_idx" ON "dentistry_endo_sessions" USING btree ("treatment_id","performed_on");--> statement-breakpoint
CREATE INDEX "dentistry_endo_treatments_patient_idx" ON "dentistry_endo_treatments" USING btree ("organization_id","patient_id","tooth_number","started_on");--> statement-breakpoint
CREATE UNIQUE INDEX "dentistry_endo_treatments_open_uq" ON "dentistry_endo_treatments" USING btree ("organization_id","patient_id","tooth_number") WHERE "dentistry_endo_treatments"."status" = 'open';--> statement-breakpoint
-- Root canal treatments: same clinic for patient and practitioner; open until completed or abandoned; a completed
-- treatment only moves to entered in error, every other field frozen.
CREATE OR REPLACE FUNCTION app_private.guard_endo_treatment() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'endodontic treatment patient does not belong to organization';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'endodontic treatment practitioner does not belong to organization';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'open' THEN RAISE EXCEPTION 'endodontic treatment starts open'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.organization_id <> OLD.organization_id OR NEW.patient_id <> OLD.patient_id OR NEW.tooth_number <> OLD.tooth_number
    OR NEW.created_by_user_id <> OLD.created_by_user_id THEN
    RAISE EXCEPTION 'endodontic treatment owner cannot change';
  END IF;
  IF OLD.status = 'open' THEN
    IF NEW.status NOT IN ('open', 'completed', 'abandoned') THEN RAISE EXCEPTION 'endodontic treatment status change not allowed'; END IF;
  ELSIF OLD.status = 'completed' THEN
    IF NEW.status <> 'entered_in_error' OR NEW.kind <> OLD.kind OR NEW.pulp_diagnosis IS DISTINCT FROM OLD.pulp_diagnosis
      OR NEW.apical_diagnosis IS DISTINCT FROM OLD.apical_diagnosis OR NEW.started_on <> OLD.started_on
      OR NEW.provider_id <> OLD.provider_id OR NEW.note IS DISTINCT FROM OLD.note OR NEW.completed_on <> OLD.completed_on
      OR NEW.completed_by_user_id <> OLD.completed_by_user_id OR NEW.completed_at <> OLD.completed_at THEN
      RAISE EXCEPTION 'completed endodontic treatment cannot change';
    END IF;
  ELSE
    RAISE EXCEPTION 'closed endodontic treatment cannot change';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER dentistry_endo_treatments_guard BEFORE INSERT OR UPDATE ON public.dentistry_endo_treatments
FOR EACH ROW EXECUTE FUNCTION app_private.guard_endo_treatment();
--> statement-breakpoint
-- Canals change only while their treatment is open, in the same clinic, and never move to another treatment or name.
CREATE OR REPLACE FUNCTION app_private.guard_endo_canal() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  treatment public.dentistry_endo_treatments%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.treatment_id <> OLD.treatment_id OR NEW.name <> OLD.name OR NEW.organization_id <> OLD.organization_id) THEN
    RAISE EXCEPTION 'endodontic canal cannot move';
  END IF;
  SELECT * INTO treatment FROM public.dentistry_endo_treatments e WHERE e.id = NEW.treatment_id;
  IF NOT FOUND OR treatment.organization_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'endodontic treatment does not belong to organization';
  END IF;
  IF treatment.status <> 'open' THEN
    RAISE EXCEPTION 'endodontic treatment is not open';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER dentistry_endo_canals_guard BEFORE INSERT OR UPDATE ON public.dentistry_endo_canals
FOR EACH ROW EXECUTE FUNCTION app_private.guard_endo_canal();
--> statement-breakpoint
-- Sessions are recorded on an open treatment of the same clinic, on or after its start, with a practitioner of the clinic
-- and, when linked, a procedure of the same patient (and tooth, when the procedure names one). Afterwards the only
-- change is marking the session entered in error, while the treatment is open.
CREATE OR REPLACE FUNCTION app_private.guard_endo_session() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  treatment public.dentistry_endo_treatments%ROWTYPE;
BEGIN
  SELECT * INTO treatment FROM public.dentistry_endo_treatments e WHERE e.id = NEW.treatment_id;
  IF NOT FOUND OR treatment.organization_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'endodontic treatment does not belong to organization';
  END IF;
  IF treatment.status <> 'open' THEN
    RAISE EXCEPTION 'endodontic treatment is not open';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.entered_in_error OR NOT NEW.entered_in_error
      OR (to_jsonb(NEW) - 'entered_in_error' - 'error_reason') <> (to_jsonb(OLD) - 'entered_in_error' - 'error_reason') THEN
      RAISE EXCEPTION 'endodontic session cannot change';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'endodontic session practitioner does not belong to organization';
  END IF;
  IF NEW.performed_on < treatment.started_on THEN
    RAISE EXCEPTION 'endodontic session is before the treatment start';
  END IF;
  IF NEW.performed_procedure_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.performed_procedures pp
    WHERE pp.id = NEW.performed_procedure_id AND pp.organization_id = NEW.organization_id
      AND pp.patient_id = treatment.patient_id AND (pp.tooth_number IS NULL OR pp.tooth_number = treatment.tooth_number)
  ) THEN
    RAISE EXCEPTION 'endodontic session procedure does not belong to the patient';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER dentistry_endo_sessions_guard BEFORE INSERT OR UPDATE ON public.dentistry_endo_sessions
FOR EACH ROW EXECUTE FUNCTION app_private.guard_endo_session();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.custom_policy_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'memberships', 'audit_events', 'shared_access_events', 'odontogram_findings', 'patient_dentitions',
    'dentistry_perio_charts', 'dentistry_perio_teeth',
    'dentistry_endo_treatments', 'dentistry_endo_canals', 'dentistry_endo_sessions'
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
    'dentistry_endo_treatments', 'dentistry_endo_canals', 'dentistry_endo_sessions'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
--> statement-breakpoint
ALTER TABLE public.dentistry_endo_treatments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS dentistry_scope ON public.dentistry_endo_treatments;
--> statement-breakpoint
CREATE POLICY dentistry_scope ON public.dentistry_endo_treatments
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')));
--> statement-breakpoint
REVOKE ALL ON public.dentistry_endo_treatments FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.dentistry_endo_treatments TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.dentistry_endo_canals ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS dentistry_scope ON public.dentistry_endo_canals;
--> statement-breakpoint
CREATE POLICY dentistry_scope ON public.dentistry_endo_canals
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')));
--> statement-breakpoint
REVOKE ALL ON public.dentistry_endo_canals FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.dentistry_endo_canals TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.dentistry_endo_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS dentistry_scope ON public.dentistry_endo_sessions;
--> statement-breakpoint
CREATE POLICY dentistry_scope ON public.dentistry_endo_sessions
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')));
--> statement-breakpoint
REVOKE ALL ON public.dentistry_endo_sessions FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.dentistry_endo_sessions TO cabinet_app;
