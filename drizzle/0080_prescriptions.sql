CREATE TYPE "public"."prescription_event_kind" AS ENUM('cancelled');--> statement-breakpoint
CREATE TYPE "public"."prescription_kind" AS ENUM('medication', 'laboratory', 'imaging', 'physiotherapy', 'nursing', 'glasses', 'contact_lenses', 'hearing_aid', 'medical_device', 'oxygen', 'speech_therapy');--> statement-breakpoint
CREATE TABLE "prescription_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"prescription_id" uuid NOT NULL,
	"kind" "prescription_event_kind" NOT NULL,
	"reason" text NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prescription_events_reason_ck" CHECK (length(trim("prescription_events"."reason")) between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "prescription_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"prescription_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"dose" text,
	"frequency_count" integer,
	"frequency_unit" text,
	"as_needed" boolean DEFAULT false NOT NULL,
	"timing" text,
	"route" text,
	"duration_value" integer,
	"duration_unit" text,
	"quantity" text,
	"non_substitutable" boolean DEFAULT false NOT NULL,
	"renewals" integer DEFAULT 0 NOT NULL,
	"sessions" integer,
	"instructions" text,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prescription_items_label_ck" CHECK (length(trim("prescription_items"."label")) between 1 and 200),
	CONSTRAINT "prescription_items_frequency_ck" CHECK ("prescription_items"."frequency_unit" is null or "prescription_items"."frequency_unit" in ('day', 'week', 'hours', 'once')),
	CONSTRAINT "prescription_items_timing_ck" CHECK ("prescription_items"."timing" is null or "prescription_items"."timing" in ('before_meal', 'with_meal', 'after_meal', 'fasting', 'bedtime')),
	CONSTRAINT "prescription_items_route_ck" CHECK ("prescription_items"."route" is null or "prescription_items"."route" in ('oral', 'sublingual', 'topical', 'inhaled', 'ophthalmic', 'otic', 'nasal', 'rectal', 'vaginal', 'intramuscular', 'subcutaneous', 'intravenous')),
	CONSTRAINT "prescription_items_duration_ck" CHECK ("prescription_items"."duration_unit" is null or "prescription_items"."duration_unit" in ('days', 'weeks', 'months', 'ongoing')),
	CONSTRAINT "prescription_items_numbers_ck" CHECK ("prescription_items"."renewals" between 0 and 12 and ("prescription_items"."frequency_count" is null or "prescription_items"."frequency_count" between 1 and 48) and ("prescription_items"."duration_value" is null or "prescription_items"."duration_value" between 1 and 365) and ("prescription_items"."sessions" is null or "prescription_items"."sessions" between 1 and 200)),
	CONSTRAINT "prescription_items_text_ck" CHECK (length("prescription_items"."text") between 1 and 1500 and ("prescription_items"."instructions" is null or length("prescription_items"."instructions") <= 500) and ("prescription_items"."dose" is null or length("prescription_items"."dose") <= 80) and ("prescription_items"."quantity" is null or length("prescription_items"."quantity") <= 80))
);
--> statement-breakpoint
CREATE TABLE "prescription_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "prescription_kind" NOT NULL,
	"items" jsonb NOT NULL,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prescription_templates_name_ck" CHECK (length(trim("prescription_templates"."name")) between 1 and 120),
	CONSTRAINT "prescription_templates_items_ck" CHECK (jsonb_typeof("prescription_templates"."items") = 'array' and jsonb_array_length("prescription_templates"."items") between 1 and 30)
);
--> statement-breakpoint
CREATE TABLE "prescriptions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"encounter_id" uuid,
	"provider_id" uuid NOT NULL,
	"kind" "prescription_kind" NOT NULL,
	"language" text NOT NULL,
	"sequence" integer NOT NULL,
	"number" text NOT NULL,
	"notes" text,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"patient" jsonb NOT NULL,
	"issuer" jsonb,
	"doctor" jsonb NOT NULL,
	"issued_on" date NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"renews_id" uuid,
	"verification_token" text NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prescriptions_language_ck" CHECK ("prescriptions"."language" in ('fr', 'ar', 'en')),
	CONSTRAINT "prescriptions_notes_ck" CHECK ("prescriptions"."notes" is null or length("prescriptions"."notes") <= 2000),
	CONSTRAINT "prescriptions_token_ck" CHECK (length("prescriptions"."verification_token") >= 32)
);
--> statement-breakpoint
ALTER TABLE "prescription_events" ADD CONSTRAINT "prescription_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_events" ADD CONSTRAINT "prescription_events_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_events" ADD CONSTRAINT "prescription_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_templates" ADD CONSTRAINT "prescription_templates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_templates" ADD CONSTRAINT "prescription_templates_membership_id_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_templates" ADD CONSTRAINT "prescription_templates_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_encounter_id_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."encounters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_renews_id_prescriptions_id_fk" FOREIGN KEY ("renews_id") REFERENCES "public"."prescriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "prescription_events_one_cancel_uq" ON "prescription_events" USING btree ("prescription_id") WHERE "prescription_events"."kind" = 'cancelled';--> statement-breakpoint
CREATE UNIQUE INDEX "prescription_items_position_uq" ON "prescription_items" USING btree ("prescription_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "prescription_templates_name_uq" ON "prescription_templates" USING btree ("organization_id","membership_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "prescriptions_number_uq" ON "prescriptions" USING btree ("organization_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "prescriptions_token_uq" ON "prescriptions" USING btree ("verification_token");--> statement-breakpoint
CREATE INDEX "prescriptions_patient_idx" ON "prescriptions" USING btree ("organization_id","patient_id","issued_at");--> statement-breakpoint

-- Same clinic, same patient, an active practitioner; a renewal points to the same patient's prescription.
CREATE OR REPLACE FUNCTION app_private.validate_prescription() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'prescription patient does not belong to organization';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id AND m.is_provider
       AND (m.status = 'active' OR app_private.sync_applying())
  ) THEN RAISE EXCEPTION 'prescription doctor does not belong to organization'; END IF;
  IF NEW.encounter_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.encounters e WHERE e.id = NEW.encounter_id AND e.organization_id = NEW.organization_id AND e.patient_id = NEW.patient_id
  ) THEN RAISE EXCEPTION 'prescription encounter does not match'; END IF;
  IF NEW.renews_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.prescriptions r WHERE r.id = NEW.renews_id AND r.organization_id = NEW.organization_id AND r.patient_id = NEW.patient_id
  ) THEN RAISE EXCEPTION 'renewed prescription does not match'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER prescriptions_validate BEFORE INSERT ON public.prescriptions
FOR EACH ROW EXECUTE FUNCTION app_private.validate_prescription();
--> statement-breakpoint

-- Lines are written with their prescription, in the same transaction, and never added to it afterwards.
CREATE OR REPLACE FUNCTION app_private.validate_prescription_item() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF app_private.sync_applying() THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.prescriptions p WHERE p.id = NEW.prescription_id AND p.organization_id = NEW.organization_id AND p.created_at = now()
  ) THEN RAISE EXCEPTION 'prescription line must be written with its prescription'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER prescription_items_validate BEFORE INSERT ON public.prescription_items
FOR EACH ROW EXECUTE FUNCTION app_private.validate_prescription_item();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_prescription_event() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.prescriptions p WHERE p.id = NEW.prescription_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'prescription event does not match';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER prescription_events_validate BEFORE INSERT ON public.prescription_events
FOR EACH ROW EXECUTE FUNCTION app_private.validate_prescription_event();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_prescription_template() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.membership_id AND m.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'prescription favourite owner does not belong to organization';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.membership_id IS DISTINCT FROM OLD.membership_id THEN
    RAISE EXCEPTION 'prescription favourite owner cannot change';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER prescription_templates_validate BEFORE INSERT OR UPDATE ON public.prescription_templates
FOR EACH ROW EXECUTE FUNCTION app_private.validate_prescription_template();
--> statement-breakpoint

-- Public check behind the QR code of a printout: clinic, doctor, type, number, date and status.
-- Never the patient or the lines.
CREATE OR REPLACE FUNCTION app_private.verify_prescription(p_token text)
  RETURNS TABLE (clinic_name text, kind text, number text, issued_on date, doctor_name text, doctor_title text,
                 cancelled_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(nullif(p.issuer->>'clinicName', ''), o.name), p.kind::text, p.number, p.issued_on,
         p.doctor->>'name', nullif(p.doctor->>'title', ''),
         (SELECT e.created_at FROM public.prescription_events e WHERE e.prescription_id = p.id AND e.kind = 'cancelled')
    FROM public.prescriptions p
    JOIN public.organizations o ON o.id = p.organization_id
   WHERE length(p_token) >= 32 AND p.verification_token = p_token
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.verify_prescription(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.verify_prescription(text) TO cabinet_app;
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
    'prescription_events'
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
    'subscription_plans', 'medical_document_templates', 'prescription_templates'
  ]::text[] $$;
--> statement-breakpoint

SELECT app_private.apply_security();
