CREATE TYPE "vital_kind" AS ENUM ('blood_pressure', 'heart_rate', 'temperature', 'weight', 'height', 'head_circumference', 'oxygen_saturation', 'respiratory_rate', 'capillary_glucose', 'pain_score');
--> statement-breakpoint
CREATE TYPE "problem_event_kind" AS ENUM ('recorded', 'corrected', 'resolved', 'reopened');
--> statement-breakpoint
CREATE TYPE "problem_clinical_status" AS ENUM ('active', 'resolved');
--> statement-breakpoint
CREATE TYPE "diagnosis_role" AS ENUM ('problem', 'primary', 'secondary');
--> statement-breakpoint
CREATE TYPE "chronic_care_program" AS ENUM ('hypertension', 'type2_diabetes', 'asthma_copd', 'dyslipidemia', 'thyroid', 'other');
--> statement-breakpoint
CREATE TYPE "chronic_care_status" AS ENUM ('active', 'paused', 'completed');
--> statement-breakpoint
CREATE TYPE "chronic_care_event_kind" AS ENUM ('started', 'updated', 'paused', 'resumed', 'completed');
--> statement-breakpoint

CREATE TABLE "vital_observations" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "organization_id" uuid NOT NULL,
  "patient_id" uuid NOT NULL,
  "encounter_id" uuid,
  "kind" "vital_kind" NOT NULL,
  "value" numeric(10,3) NOT NULL,
  "secondary_value" numeric(10,3),
  "unit" text NOT NULL,
  "method" text,
  "observed_at" timestamp with time zone NOT NULL,
  "provider_id" uuid NOT NULL,
  "created_by_user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "vital_observations_values_ck" CHECK ("value" >= 0 and ("secondary_value" is null or "secondary_value" >= 0)),
  CONSTRAINT "vital_observations_method_ck" CHECK ("method" is null or length("method") <= 200)
);
--> statement-breakpoint
CREATE TABLE "patient_problem_events" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "organization_id" uuid NOT NULL,
  "patient_id" uuid NOT NULL,
  "encounter_id" uuid,
  "problem_id" uuid NOT NULL,
  "supersedes_id" uuid,
  "event_kind" "problem_event_kind" NOT NULL,
  "clinical_status" "problem_clinical_status" NOT NULL,
  "diagnosis_role" "diagnosis_role" DEFAULT 'problem' NOT NULL,
  "label" text NOT NULL,
  "code_system" text,
  "code" text,
  "onset_date" date,
  "resolved_date" date,
  "note" text,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  "provider_id" uuid NOT NULL,
  "created_by_user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "patient_problem_events_label_ck" CHECK (length(trim("label")) between 1 and 300),
  CONSTRAINT "patient_problem_events_note_ck" CHECK ("note" is null or length("note") <= 4000)
);
--> statement-breakpoint
CREATE TABLE "chronic_care_events" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "organization_id" uuid NOT NULL,
  "patient_id" uuid NOT NULL,
  "care_plan_id" uuid NOT NULL,
  "supersedes_id" uuid,
  "event_kind" "chronic_care_event_kind" NOT NULL,
  "program" "chronic_care_program" NOT NULL,
  "custom_label" text,
  "status" "chronic_care_status" NOT NULL,
  "next_review_date" date,
  "goals" text,
  "plan" text,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  "provider_id" uuid NOT NULL,
  "created_by_user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "chronic_care_events_custom_label_ck" CHECK (("program" <> 'other' and "custom_label" is null) or ("program" = 'other' and length(trim("custom_label")) between 1 and 200)),
  CONSTRAINT "chronic_care_events_text_ck" CHECK (("goals" is null or length("goals") <= 4000) and ("plan" is null or length("plan") <= 4000))
);
--> statement-breakpoint

ALTER TABLE "vital_observations" ADD CONSTRAINT "vital_observations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id");
--> statement-breakpoint
ALTER TABLE "vital_observations" ADD CONSTRAINT "vital_observations_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id");
--> statement-breakpoint
ALTER TABLE "vital_observations" ADD CONSTRAINT "vital_observations_encounter_id_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."encounters"("id");
--> statement-breakpoint
ALTER TABLE "vital_observations" ADD CONSTRAINT "vital_observations_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id");
--> statement-breakpoint
ALTER TABLE "vital_observations" ADD CONSTRAINT "vital_observations_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id");
--> statement-breakpoint
ALTER TABLE "patient_problem_events" ADD CONSTRAINT "patient_problem_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id");
--> statement-breakpoint
ALTER TABLE "patient_problem_events" ADD CONSTRAINT "patient_problem_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id");
--> statement-breakpoint
ALTER TABLE "patient_problem_events" ADD CONSTRAINT "patient_problem_events_encounter_id_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."encounters"("id");
--> statement-breakpoint
ALTER TABLE "patient_problem_events" ADD CONSTRAINT "patient_problem_events_supersedes_id_patient_problem_events_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."patient_problem_events"("id");
--> statement-breakpoint
ALTER TABLE "patient_problem_events" ADD CONSTRAINT "patient_problem_events_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id");
--> statement-breakpoint
ALTER TABLE "patient_problem_events" ADD CONSTRAINT "patient_problem_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id");
--> statement-breakpoint
ALTER TABLE "chronic_care_events" ADD CONSTRAINT "chronic_care_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id");
--> statement-breakpoint
ALTER TABLE "chronic_care_events" ADD CONSTRAINT "chronic_care_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id");
--> statement-breakpoint
ALTER TABLE "chronic_care_events" ADD CONSTRAINT "chronic_care_events_supersedes_id_chronic_care_events_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "public"."chronic_care_events"("id");
--> statement-breakpoint
ALTER TABLE "chronic_care_events" ADD CONSTRAINT "chronic_care_events_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id");
--> statement-breakpoint
ALTER TABLE "chronic_care_events" ADD CONSTRAINT "chronic_care_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id");
--> statement-breakpoint

CREATE INDEX "vital_observations_patient_time_idx" ON "vital_observations" ("organization_id", "patient_id", "observed_at");
--> statement-breakpoint
CREATE INDEX "vital_observations_encounter_idx" ON "vital_observations" ("encounter_id");
--> statement-breakpoint
CREATE INDEX "patient_problem_events_patient_time_idx" ON "patient_problem_events" ("organization_id", "patient_id", "recorded_at");
--> statement-breakpoint
CREATE INDEX "patient_problem_events_problem_idx" ON "patient_problem_events" ("organization_id", "problem_id", "recorded_at");
--> statement-breakpoint
CREATE INDEX "patient_problem_events_encounter_idx" ON "patient_problem_events" ("encounter_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "patient_problem_events_one_successor_uq" ON "patient_problem_events" ("supersedes_id") WHERE "supersedes_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "chronic_care_events_patient_time_idx" ON "chronic_care_events" ("organization_id", "patient_id", "recorded_at");
--> statement-breakpoint
CREATE INDEX "chronic_care_events_plan_idx" ON "chronic_care_events" ("organization_id", "care_plan_id", "recorded_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "chronic_care_events_one_successor_uq" ON "chronic_care_events" ("supersedes_id") WHERE "supersedes_id" IS NOT NULL;
--> statement-breakpoint

-- Exact tenant/patient relationships are enforced even if service code is bypassed.
CREATE OR REPLACE FUNCTION app_private.validate_clinical_core_links() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  previous_patient uuid;
  previous_org uuid;
  previous_series uuid;
  record_json jsonb := to_jsonb(NEW);
  encounter_value uuid := nullif(record_json->>'encounter_id', '')::uuid;
  supersedes_value uuid := nullif(record_json->>'supersedes_id', '')::uuid;
  series_value uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'clinical patient does not belong to organization';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id AND m.status = 'active' AND m.is_provider) THEN
    RAISE EXCEPTION 'clinical provider does not belong to organization';
  END IF;
  IF encounter_value IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.encounters e WHERE e.id = encounter_value AND e.organization_id = NEW.organization_id AND e.patient_id = NEW.patient_id
  ) THEN RAISE EXCEPTION 'encounter does not match clinical record'; END IF;

  IF TG_TABLE_NAME = 'patient_problem_events' AND supersedes_value IS NOT NULL THEN
    series_value := (record_json->>'problem_id')::uuid;
    SELECT patient_id, organization_id, problem_id INTO previous_patient, previous_org, previous_series
      FROM public.patient_problem_events WHERE id = supersedes_value;
    IF previous_patient IS DISTINCT FROM NEW.patient_id OR previous_org IS DISTINCT FROM NEW.organization_id OR previous_series IS DISTINCT FROM series_value THEN
      RAISE EXCEPTION 'superseded problem does not match';
    END IF;
  ELSIF TG_TABLE_NAME = 'chronic_care_events' AND supersedes_value IS NOT NULL THEN
    series_value := (record_json->>'care_plan_id')::uuid;
    SELECT patient_id, organization_id, care_plan_id INTO previous_patient, previous_org, previous_series
      FROM public.chronic_care_events WHERE id = supersedes_value;
    IF previous_patient IS DISTINCT FROM NEW.patient_id OR previous_org IS DISTINCT FROM NEW.organization_id OR previous_series IS DISTINCT FROM series_value THEN
      RAISE EXCEPTION 'superseded care plan does not match';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER vital_observations_validate BEFORE INSERT ON public.vital_observations FOR EACH ROW EXECUTE FUNCTION app_private.validate_clinical_core_links();
--> statement-breakpoint
CREATE TRIGGER patient_problem_events_validate BEFORE INSERT ON public.patient_problem_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_clinical_core_links();
--> statement-breakpoint
CREATE TRIGGER chronic_care_events_validate BEFORE INSERT ON public.chronic_care_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_clinical_core_links();
--> statement-breakpoint

-- Existing medical clinics receive reusable structure-only encounter templates. No patient content is seeded.
INSERT INTO public.note_templates (organization_id, name, kind, body)
SELECT o.id, 'SOAP', 'consultation', '{"chiefComplaint":"","observations":"Subjectif :\nObjectif :","assessment":"","plan":""}'::jsonb
FROM public.organizations o
WHERE o.practice_specialties && ARRAY['general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other']::text[]
ON CONFLICT (organization_id, name) DO NOTHING;
--> statement-breakpoint
INSERT INTO public.note_templates (organization_id, name, kind, body)
SELECT o.id, 'Suivi chronique', 'progress', '{"chiefComplaint":"Évolution depuis le dernier suivi :","observations":"Constantes et résultats revus :","assessment":"","plan":"Prochain contrôle :"}'::jsonb
FROM public.organizations o
WHERE o.practice_specialties && ARRAY['general_medicine','pediatrics','cardiology','endocrinology','other']::text[]
ON CONFLICT (organization_id, name) DO NOTHING;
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
    'subscription_plan_assignments', 'vital_observations', 'patient_problem_events', 'chronic_care_events'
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
    'subscription_plans'
  ]::text[] $$;
--> statement-breakpoint

SELECT app_private.apply_security();
