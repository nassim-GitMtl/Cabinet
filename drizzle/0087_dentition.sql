CREATE TYPE "public"."dental_dentition" AS ENUM('permanent', 'mixed', 'primary');--> statement-breakpoint
ALTER TYPE "public"."odontogram_finding_kind" ADD VALUE 'unerupted';--> statement-breakpoint
ALTER TYPE "public"."odontogram_finding_kind" ADD VALUE 'erupting';--> statement-breakpoint
ALTER TYPE "public"."odontogram_finding_kind" ADD VALUE 'exfoliated';--> statement-breakpoint
CREATE TABLE "patient_dentitions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"dentition" "dental_dentition" NOT NULL,
	"set_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_dentitions" ADD CONSTRAINT "patient_dentitions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_dentitions" ADD CONSTRAINT "patient_dentitions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_dentitions" ADD CONSTRAINT "patient_dentitions_set_by_user_id_users_id_fk" FOREIGN KEY ("set_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_dentitions_patient_uq" ON "patient_dentitions" USING btree ("organization_id","patient_id");--> statement-breakpoint
ALTER TABLE "odontogram_findings" ADD CONSTRAINT "odontogram_findings_exfoliated_primary" CHECK ("odontogram_findings"."kind"::text <> 'exfoliated' or substring("odontogram_findings"."tooth_number", 1, 1)::int >= 5);--> statement-breakpoint
-- The patient and the member who sets the chart belong to the clinic.
CREATE OR REPLACE FUNCTION app_private.validate_patient_dentition() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'dentition patient does not belong to organization';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = NEW.set_by_user_id AND m.organization_id = NEW.organization_id AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'dentition author does not belong to organization';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.patient_id <> OLD.patient_id OR NEW.organization_id <> OLD.organization_id) THEN
    RAISE EXCEPTION 'dentition patient cannot change';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER patient_dentitions_validate BEFORE INSERT OR UPDATE ON public.patient_dentitions
FOR EACH ROW EXECUTE FUNCTION app_private.validate_patient_dentition();
--> statement-breakpoint
-- Dentistry tables keep their own policy (tenant + module active); keep the complete registry.
CREATE OR REPLACE FUNCTION app_private.custom_policy_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['memberships', 'audit_events', 'shared_access_events', 'odontogram_findings', 'patient_dentitions']::text[] $$;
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
    'patient_dentitions'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
--> statement-breakpoint
ALTER TABLE public.patient_dentitions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS dentistry_scope ON public.patient_dentitions;
--> statement-breakpoint
CREATE POLICY dentistry_scope ON public.patient_dentitions
  USING (
    organization_id = app_private.current_org()
    AND (SELECT app_private.current_org_has_specialty('dentistry'))
  )
  WITH CHECK (
    organization_id = app_private.current_org()
    AND (SELECT app_private.current_org_has_specialty('dentistry'))
  );
--> statement-breakpoint
REVOKE ALL ON public.patient_dentitions FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.patient_dentitions TO cabinet_app;
