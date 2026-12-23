CREATE TYPE "public"."correspondent_kind" AS ENUM('doctor', 'hospital', 'laboratory', 'imaging_centre', 'other');--> statement-breakpoint
CREATE TYPE "public"."referral_direction" AS ENUM('outgoing', 'incoming', 'internal');--> statement-breakpoint
CREATE TYPE "public"."referral_event_kind" AS ENUM('sent', 'seen', 'report_received', 'report_sent', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."referral_urgency" AS ENUM('routine', 'urgent');--> statement-breakpoint
CREATE TABLE "correspondents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" "correspondent_kind" NOT NULL,
	"name" text NOT NULL,
	"specialty" text,
	"wilaya_code" text,
	"address" text,
	"phone" text,
	"email" text,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "correspondents_name_ck" CHECK (length(trim("correspondents"."name")) between 1 and 160),
	CONSTRAINT "correspondents_wilaya_ck" CHECK ("correspondents"."wilaya_code" is null or "correspondents"."wilaya_code" ~ '^[0-9]{2}$'),
	CONSTRAINT "correspondents_text_ck" CHECK (coalesce(length("correspondents"."specialty"), 0) <= 120 and coalesce(length("correspondents"."address"), 0) <= 300 and coalesce(length("correspondents"."phone"), 0) <= 40 and coalesce(length("correspondents"."email"), 0) <= 160 and coalesce(length("correspondents"."notes"), 0) <= 1000)
);
--> statement-breakpoint
CREATE TABLE "patient_referral_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"referral_id" uuid NOT NULL,
	"kind" "referral_event_kind" NOT NULL,
	"occurred_on" date NOT NULL,
	"note" text,
	"file_id" uuid,
	"document_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_referral_events_note_ck" CHECK (coalesce(length("patient_referral_events"."note"), 0) <= 1000),
	CONSTRAINT "patient_referral_events_reason_ck" CHECK ("patient_referral_events"."kind" <> 'cancelled' or coalesce(length(trim("patient_referral_events"."note")), 0) >= 1)
);
--> statement-breakpoint
CREATE TABLE "patient_referrals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"direction" "referral_direction" NOT NULL,
	"correspondent_id" uuid,
	"correspondent_name" text,
	"to_specialty" text,
	"to_provider_id" uuid,
	"provider_id" uuid,
	"reason" text NOT NULL,
	"urgency" "referral_urgency" DEFAULT 'routine' NOT NULL,
	"referred_on" date NOT NULL,
	"letter_document_id" uuid,
	"letter_file_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_referrals_reason_ck" CHECK (length(trim("patient_referrals"."reason")) between 1 and 2000),
	CONSTRAINT "patient_referrals_name_ck" CHECK (coalesce(length("patient_referrals"."correspondent_name"), 0) <= 160),
	CONSTRAINT "patient_referrals_target_ck" CHECK (("patient_referrals"."direction" = 'internal' and "patient_referrals"."to_specialty" is not null and "patient_referrals"."correspondent_id" is null)
        or ("patient_referrals"."direction" <> 'internal' and "patient_referrals"."to_specialty" is null and "patient_referrals"."to_provider_id" is null
            and coalesce(length(trim("patient_referrals"."correspondent_name")), 0) >= 1))
);
--> statement-breakpoint
ALTER TABLE "correspondents" ADD CONSTRAINT "correspondents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "correspondents" ADD CONSTRAINT "correspondents_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referral_events" ADD CONSTRAINT "patient_referral_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referral_events" ADD CONSTRAINT "patient_referral_events_referral_id_patient_referrals_id_fk" FOREIGN KEY ("referral_id") REFERENCES "public"."patient_referrals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referral_events" ADD CONSTRAINT "patient_referral_events_file_id_clinical_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."clinical_files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referral_events" ADD CONSTRAINT "patient_referral_events_document_id_medical_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."medical_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referral_events" ADD CONSTRAINT "patient_referral_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referrals" ADD CONSTRAINT "patient_referrals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referrals" ADD CONSTRAINT "patient_referrals_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referrals" ADD CONSTRAINT "patient_referrals_correspondent_id_correspondents_id_fk" FOREIGN KEY ("correspondent_id") REFERENCES "public"."correspondents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referrals" ADD CONSTRAINT "patient_referrals_to_provider_id_memberships_id_fk" FOREIGN KEY ("to_provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referrals" ADD CONSTRAINT "patient_referrals_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referrals" ADD CONSTRAINT "patient_referrals_letter_document_id_medical_documents_id_fk" FOREIGN KEY ("letter_document_id") REFERENCES "public"."medical_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referrals" ADD CONSTRAINT "patient_referrals_letter_file_id_clinical_files_id_fk" FOREIGN KEY ("letter_file_id") REFERENCES "public"."clinical_files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_referrals" ADD CONSTRAINT "patient_referrals_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "correspondents_org_name_idx" ON "correspondents" USING btree ("organization_id","is_active","name");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_referral_events_once_uq" ON "patient_referral_events" USING btree ("referral_id","kind");--> statement-breakpoint
CREATE INDEX "patient_referrals_patient_idx" ON "patient_referrals" USING btree ("organization_id","patient_id","referred_on");--> statement-breakpoint
CREATE INDEX "patient_referrals_internal_idx" ON "patient_referrals" USING btree ("organization_id","to_specialty") WHERE "patient_referrals"."direction" = 'internal';--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_patient_referral() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'referral patient does not belong to organization';
  END IF;
  IF NEW.correspondent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.correspondents c WHERE c.id = NEW.correspondent_id AND c.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'referral correspondent does not belong to organization';
  END IF;
  IF (NEW.provider_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id))
     OR (NEW.to_provider_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.memberships m WHERE m.id = NEW.to_provider_id AND m.organization_id = NEW.organization_id)) THEN
    RAISE EXCEPTION 'referral practitioner does not belong to organization';
  END IF;
  IF NEW.letter_document_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.medical_documents d
    WHERE d.id = NEW.letter_document_id AND d.organization_id = NEW.organization_id AND d.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'referral letter does not match the patient';
  END IF;
  IF NEW.letter_file_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clinical_files f
    WHERE f.id = NEW.letter_file_id AND f.organization_id = NEW.organization_id AND f.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'referral file does not match the patient';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER patient_referrals_validate BEFORE INSERT ON public.patient_referrals FOR EACH ROW EXECUTE FUNCTION app_private.validate_patient_referral();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.validate_patient_referral_event() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  referral_patient uuid;
BEGIN
  SELECT r.patient_id INTO referral_patient FROM public.patient_referrals r
  WHERE r.id = NEW.referral_id AND r.organization_id = NEW.organization_id;
  IF referral_patient IS NULL THEN
    RAISE EXCEPTION 'referral does not belong to organization';
  END IF;
  IF NEW.document_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.medical_documents d
    WHERE d.id = NEW.document_id AND d.organization_id = NEW.organization_id AND d.patient_id = referral_patient
  ) THEN
    RAISE EXCEPTION 'referral report does not match the patient';
  END IF;
  IF NEW.file_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clinical_files f
    WHERE f.id = NEW.file_id AND f.organization_id = NEW.organization_id AND f.patient_id = referral_patient
  ) THEN
    RAISE EXCEPTION 'referral report file does not match the patient';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER patient_referral_events_validate BEFORE INSERT ON public.patient_referral_events FOR EACH ROW EXECUTE FUNCTION app_private.validate_patient_referral_event();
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
    'prescription_events', 'patient_allergy_events', 'patient_history_events', 'patient_profile_events',
    'patient_medication_events', 'patient_coverage_events', 'patient_referrals', 'patient_referral_events'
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
    'subscription_plans', 'medical_document_templates', 'prescription_templates', 'correspondents'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
