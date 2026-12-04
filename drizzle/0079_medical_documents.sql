CREATE TYPE "public"."medical_document_event_kind" AS ENUM('cancelled');--> statement-breakpoint
CREATE TYPE "public"."medical_document_kind" AS ENUM('sick_leave', 'fitness', 'sport', 'school', 'work_aptitude', 'injury', 'pregnancy', 'attendance', 'vaccination', 'referral_letter', 'report', 'other');--> statement-breakpoint
CREATE TABLE "medical_document_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"kind" "medical_document_event_kind" NOT NULL,
	"reason" text NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "medical_document_events_reason_ck" CHECK (length(trim("medical_document_events"."reason")) between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "medical_document_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" "medical_document_kind" NOT NULL,
	"language" text NOT NULL,
	"name" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "medical_document_templates_language_ck" CHECK ("medical_document_templates"."language" in ('fr', 'ar', 'en')),
	CONSTRAINT "medical_document_templates_text_ck" CHECK (length(trim("medical_document_templates"."name")) between 1 and 120 and length(trim("medical_document_templates"."title")) between 1 and 160 and length(trim("medical_document_templates"."body")) between 1 and 8000)
);
--> statement-breakpoint
CREATE TABLE "medical_documents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"encounter_id" uuid,
	"provider_id" uuid NOT NULL,
	"kind" "medical_document_kind" NOT NULL,
	"language" text NOT NULL,
	"template_id" uuid,
	"template_name" text NOT NULL,
	"sequence" integer NOT NULL,
	"number" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"issuer" jsonb,
	"doctor" jsonb NOT NULL,
	"issued_on" date NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"replaces_id" uuid,
	"verification_token" text NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "medical_documents_language_ck" CHECK ("medical_documents"."language" in ('fr', 'ar', 'en')),
	CONSTRAINT "medical_documents_text_ck" CHECK (length(trim("medical_documents"."title")) between 1 and 160 and length(trim("medical_documents"."body")) between 1 and 8000),
	CONSTRAINT "medical_documents_token_ck" CHECK (length("medical_documents"."verification_token") >= 32)
);
--> statement-breakpoint
ALTER TABLE "medical_document_events" ADD CONSTRAINT "medical_document_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_document_events" ADD CONSTRAINT "medical_document_events_document_id_medical_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."medical_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_document_events" ADD CONSTRAINT "medical_document_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_document_templates" ADD CONSTRAINT "medical_document_templates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_document_templates" ADD CONSTRAINT "medical_document_templates_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_encounter_id_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."encounters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_template_id_medical_document_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."medical_document_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_replaces_id_medical_documents_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."medical_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "medical_document_events_one_cancel_uq" ON "medical_document_events" USING btree ("document_id") WHERE "medical_document_events"."kind" = 'cancelled';--> statement-breakpoint
CREATE UNIQUE INDEX "medical_document_templates_name_uq" ON "medical_document_templates" USING btree ("organization_id","kind","language","name");--> statement-breakpoint
CREATE UNIQUE INDEX "medical_documents_number_uq" ON "medical_documents" USING btree ("organization_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "medical_documents_token_uq" ON "medical_documents" USING btree ("verification_token");--> statement-breakpoint
CREATE UNIQUE INDEX "medical_documents_one_replacement_uq" ON "medical_documents" USING btree ("replaces_id") WHERE "medical_documents"."replaces_id" is not null;--> statement-breakpoint
CREATE INDEX "medical_documents_patient_idx" ON "medical_documents" USING btree ("organization_id","patient_id","issued_at");
--> statement-breakpoint

-- Every link of an issued document stays inside its clinic and its patient, even if service code is bypassed.
CREATE OR REPLACE FUNCTION app_private.validate_medical_document() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'medical document patient does not belong to organization';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id AND m.status = 'active' AND m.is_provider) THEN
    RAISE EXCEPTION 'medical document doctor does not belong to organization';
  END IF;
  IF NEW.encounter_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.encounters e WHERE e.id = NEW.encounter_id AND e.organization_id = NEW.organization_id AND e.patient_id = NEW.patient_id
  ) THEN RAISE EXCEPTION 'medical document encounter does not match'; END IF;
  IF NEW.template_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.medical_document_templates t WHERE t.id = NEW.template_id AND t.organization_id = NEW.organization_id
  ) THEN RAISE EXCEPTION 'medical document template does not belong to organization'; END IF;
  IF NEW.replaces_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.medical_documents d WHERE d.id = NEW.replaces_id AND d.organization_id = NEW.organization_id AND d.patient_id = NEW.patient_id
  ) THEN RAISE EXCEPTION 'replaced medical document does not match'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER medical_documents_validate BEFORE INSERT ON public.medical_documents
FOR EACH ROW EXECUTE FUNCTION app_private.validate_medical_document();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_medical_document_event() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.medical_documents d WHERE d.id = NEW.document_id AND d.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'medical document event does not match';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER medical_document_events_validate BEFORE INSERT ON public.medical_document_events
FOR EACH ROW EXECUTE FUNCTION app_private.validate_medical_document_event();
--> statement-breakpoint

-- Public check behind the QR code of a printout: who issued what and when, and whether it still stands.
-- Never the patient, the text or the clinical content.
CREATE OR REPLACE FUNCTION app_private.verify_medical_document(p_token text)
  RETURNS TABLE (clinic_name text, kind text, number text, issued_on date, doctor_name text, doctor_title text,
                 cancelled_at timestamptz, replaced_by_number text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(nullif(d.issuer->>'clinicName', ''), o.name), d.kind::text, d.number, d.issued_on,
         d.doctor->>'name', nullif(d.doctor->>'title', ''),
         (SELECT e.created_at FROM public.medical_document_events e WHERE e.document_id = d.id AND e.kind = 'cancelled'),
         (SELECT r.number FROM public.medical_documents r WHERE r.replaces_id = d.id)
    FROM public.medical_documents d
    JOIN public.organizations o ON o.id = d.organization_id
   WHERE length(p_token) >= 32 AND d.verification_token = p_token
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.verify_medical_document(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.verify_medical_document(text) TO cabinet_app;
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
    'medical_documents', 'medical_document_events'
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
    'subscription_plans', 'medical_document_templates'
  ]::text[] $$;
--> statement-breakpoint

SELECT app_private.apply_security();
