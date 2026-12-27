CREATE TYPE "public"."dentistry_perio_chart_status" AS ENUM('draft', 'signed', 'discarded', 'entered_in_error');--> statement-breakpoint
CREATE TABLE "dentistry_perio_charts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"examined_on" date NOT NULL,
	"provider_id" uuid NOT NULL,
	"status" "dentistry_perio_chart_status" DEFAULT 'draft' NOT NULL,
	"note" text,
	"signed_by_user_id" uuid,
	"signed_at" timestamp with time zone,
	"error_reason" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "dentistry_perio_charts_note_ck" CHECK ("dentistry_perio_charts"."note" is null or length("dentistry_perio_charts"."note") <= 2000),
	CONSTRAINT "dentistry_perio_charts_signed_ck" CHECK ("dentistry_perio_charts"."status" not in ('signed', 'entered_in_error') or ("dentistry_perio_charts"."signed_by_user_id" is not null and "dentistry_perio_charts"."signed_at" is not null)),
	CONSTRAINT "dentistry_perio_charts_error_ck" CHECK (("dentistry_perio_charts"."status" = 'entered_in_error') = (coalesce(length(trim("dentistry_perio_charts"."error_reason")), 0) > 0))
);
--> statement-breakpoint
CREATE TABLE "dentistry_perio_teeth" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"chart_id" uuid NOT NULL,
	"tooth_number" text NOT NULL,
	"missing" boolean DEFAULT false NOT NULL,
	"implant" boolean DEFAULT false NOT NULL,
	"mobility" smallint,
	"furcation_buccal" smallint,
	"furcation_lingual" smallint,
	"probing" smallint[] DEFAULT '{NULL,NULL,NULL,NULL,NULL,NULL}'::smallint[] NOT NULL,
	"recession" smallint[] DEFAULT '{NULL,NULL,NULL,NULL,NULL,NULL}'::smallint[] NOT NULL,
	"bleeding" boolean[] DEFAULT '{f,f,f,f,f,f}'::boolean[] NOT NULL,
	"plaque" boolean[] DEFAULT '{f,f,f,f,f,f}'::boolean[] NOT NULL,
	"suppuration" boolean[] DEFAULT '{f,f,f,f,f,f}'::boolean[] NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dentistry_perio_teeth_tooth_ck" CHECK ("dentistry_perio_teeth"."tooth_number" ~ '^[1-4][1-8]$'),
	CONSTRAINT "dentistry_perio_teeth_mobility_ck" CHECK ("dentistry_perio_teeth"."mobility" is null or "dentistry_perio_teeth"."mobility" between 0 and 3),
	CONSTRAINT "dentistry_perio_teeth_furcation_ck" CHECK (("dentistry_perio_teeth"."furcation_buccal" is null or "dentistry_perio_teeth"."furcation_buccal" between 0 and 3) and ("dentistry_perio_teeth"."furcation_lingual" is null or "dentistry_perio_teeth"."furcation_lingual" between 0 and 3)),
	CONSTRAINT "dentistry_perio_teeth_sites_ck" CHECK (cardinality("dentistry_perio_teeth"."probing") = 6 and cardinality("dentistry_perio_teeth"."recession") = 6 and cardinality("dentistry_perio_teeth"."bleeding") = 6
    and cardinality("dentistry_perio_teeth"."plaque") = 6 and cardinality("dentistry_perio_teeth"."suppuration") = 6
    and array_position("dentistry_perio_teeth"."bleeding", null) is null and array_position("dentistry_perio_teeth"."plaque", null) is null and array_position("dentistry_perio_teeth"."suppuration", null) is null),
	CONSTRAINT "dentistry_perio_teeth_values_ck" CHECK (0 <= all("dentistry_perio_teeth"."probing") and 15 >= all("dentistry_perio_teeth"."probing") and -5 <= all("dentistry_perio_teeth"."recession") and 15 >= all("dentistry_perio_teeth"."recession")),
	CONSTRAINT "dentistry_perio_teeth_missing_ck" CHECK (not "dentistry_perio_teeth"."missing" or (not "dentistry_perio_teeth"."implant" and "dentistry_perio_teeth"."mobility" is null and "dentistry_perio_teeth"."furcation_buccal" is null and "dentistry_perio_teeth"."furcation_lingual" is null
    and array_remove("dentistry_perio_teeth"."probing", null) = '{}' and array_remove("dentistry_perio_teeth"."recession", null) = '{}'
    and not (true = any("dentistry_perio_teeth"."bleeding")) and not (true = any("dentistry_perio_teeth"."plaque")) and not (true = any("dentistry_perio_teeth"."suppuration"))))
);
--> statement-breakpoint
ALTER TABLE "dentistry_perio_charts" ADD CONSTRAINT "dentistry_perio_charts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_perio_charts" ADD CONSTRAINT "dentistry_perio_charts_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_perio_charts" ADD CONSTRAINT "dentistry_perio_charts_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_perio_charts" ADD CONSTRAINT "dentistry_perio_charts_signed_by_user_id_users_id_fk" FOREIGN KEY ("signed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_perio_charts" ADD CONSTRAINT "dentistry_perio_charts_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_perio_teeth" ADD CONSTRAINT "dentistry_perio_teeth_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_perio_teeth" ADD CONSTRAINT "dentistry_perio_teeth_chart_id_dentistry_perio_charts_id_fk" FOREIGN KEY ("chart_id") REFERENCES "public"."dentistry_perio_charts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dentistry_perio_teeth" ADD CONSTRAINT "dentistry_perio_teeth_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dentistry_perio_charts_patient_idx" ON "dentistry_perio_charts" USING btree ("organization_id","patient_id","examined_on");--> statement-breakpoint
CREATE UNIQUE INDEX "dentistry_perio_teeth_tooth_uq" ON "dentistry_perio_teeth" USING btree ("chart_id","tooth_number");--> statement-breakpoint
-- A chart's patient and practitioner belong to the clinic. A draft may change; a signed chart may only be marked
-- entered in error (with its reason); a discarded or erroneous chart never changes again.
CREATE OR REPLACE FUNCTION app_private.guard_perio_chart() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'perio chart patient does not belong to organization';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'perio chart practitioner does not belong to organization';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN RAISE EXCEPTION 'perio chart starts as a draft'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.organization_id <> OLD.organization_id OR NEW.patient_id <> OLD.patient_id OR NEW.created_by_user_id <> OLD.created_by_user_id THEN
    RAISE EXCEPTION 'perio chart owner cannot change';
  END IF;
  IF OLD.status = 'draft' THEN
    IF NEW.status NOT IN ('draft', 'signed', 'discarded') THEN RAISE EXCEPTION 'perio chart status change not allowed'; END IF;
  ELSIF OLD.status = 'signed' THEN
    IF NEW.status <> 'entered_in_error' OR NEW.examined_on <> OLD.examined_on OR NEW.provider_id <> OLD.provider_id
      OR NEW.note IS DISTINCT FROM OLD.note OR NEW.signed_by_user_id <> OLD.signed_by_user_id OR NEW.signed_at <> OLD.signed_at THEN
      RAISE EXCEPTION 'signed perio chart cannot change';
    END IF;
  ELSE
    RAISE EXCEPTION 'closed perio chart cannot change';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER dentistry_perio_charts_guard BEFORE INSERT OR UPDATE ON public.dentistry_perio_charts
FOR EACH ROW EXECUTE FUNCTION app_private.guard_perio_chart();
--> statement-breakpoint
-- Teeth change only while their chart is a draft of the same clinic.
CREATE OR REPLACE FUNCTION app_private.guard_perio_tooth() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  chart public.dentistry_perio_charts%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.chart_id <> OLD.chart_id OR NEW.tooth_number <> OLD.tooth_number OR NEW.organization_id <> OLD.organization_id) THEN
    RAISE EXCEPTION 'perio tooth cannot move';
  END IF;
  SELECT * INTO chart FROM public.dentistry_perio_charts c WHERE c.id = NEW.chart_id;
  IF NOT FOUND OR chart.organization_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'perio chart does not belong to organization';
  END IF;
  IF chart.status <> 'draft' THEN
    RAISE EXCEPTION 'perio chart is not a draft';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER dentistry_perio_teeth_guard BEFORE INSERT OR UPDATE ON public.dentistry_perio_teeth
FOR EACH ROW EXECUTE FUNCTION app_private.guard_perio_tooth();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.custom_policy_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'memberships', 'audit_events', 'shared_access_events', 'odontogram_findings', 'patient_dentitions',
    'dentistry_perio_charts', 'dentistry_perio_teeth'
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
    'patient_dentitions', 'dentistry_perio_charts', 'dentistry_perio_teeth'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
--> statement-breakpoint
ALTER TABLE public.dentistry_perio_charts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS dentistry_scope ON public.dentistry_perio_charts;
--> statement-breakpoint
CREATE POLICY dentistry_scope ON public.dentistry_perio_charts
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')));
--> statement-breakpoint
REVOKE ALL ON public.dentistry_perio_charts FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.dentistry_perio_charts TO cabinet_app;
--> statement-breakpoint
ALTER TABLE public.dentistry_perio_teeth ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS dentistry_scope ON public.dentistry_perio_teeth;
--> statement-breakpoint
CREATE POLICY dentistry_scope ON public.dentistry_perio_teeth
  USING (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')))
  WITH CHECK (organization_id = app_private.current_org() AND (SELECT app_private.current_org_has_specialty('dentistry')));
--> statement-breakpoint
REVOKE ALL ON public.dentistry_perio_teeth FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.dentistry_perio_teeth TO cabinet_app;
