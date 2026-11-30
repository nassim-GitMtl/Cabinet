CREATE TYPE "public"."questionnaire_assignment_status" AS ENUM('assigned', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."questionnaire_response_event_kind" AS ENUM('withdrawn', 'corrected');--> statement-breakpoint
CREATE TYPE "public"."questionnaire_signature_role" AS ENUM('patient', 'staff', 'witness');--> statement-breakpoint
CREATE TYPE "public"."questionnaire_template_category" AS ENUM('medical_history', 'intake', 'clinical', 'consent');--> statement-breakpoint
CREATE TABLE "questionnaire_assignments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"questionnaire_version_id" uuid NOT NULL,
	"status" "questionnaire_assignment_status" DEFAULT 'assigned' NOT NULL,
	"due_date" date,
	"note" text,
	"corrects_response_id" uuid,
	"assigned_by_user_id" uuid NOT NULL,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_user_id" uuid,
	"cancellation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "questionnaire_response_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"response_id" uuid NOT NULL,
	"kind" "questionnaire_response_event_kind" NOT NULL,
	"reason" text NOT NULL,
	"linked_response_id" uuid,
	"actor_user_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "questionnaire_signatures" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"response_id" uuid NOT NULL,
	"role" "questionnaire_signature_role" NOT NULL,
	"signer_name" text NOT NULL,
	"signer_user_id" uuid,
	"statement" jsonb NOT NULL,
	"language" text NOT NULL,
	"evidence_hash" text NOT NULL,
	"signed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "questionnaire_responses" ADD COLUMN "assignment_id" uuid;--> statement-breakpoint
ALTER TABLE "questionnaire_responses" ADD COLUMN "corrects_response_id" uuid;--> statement-breakpoint
ALTER TABLE "questionnaire_responses" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "questionnaire_responses" ADD COLUMN "content_hash" text;--> statement-breakpoint
ALTER TABLE "questionnaire_tablet_sessions" ADD COLUMN "assignment_id" uuid;--> statement-breakpoint
ALTER TABLE "questionnaire_versions" ADD COLUMN "description" jsonb DEFAULT '{"fr":""}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "questionnaire_versions" ADD COLUMN "category" "questionnaire_template_category" DEFAULT 'medical_history' NOT NULL;--> statement-breakpoint
ALTER TABLE "questionnaire_versions" ADD COLUMN "consent_text" jsonb;--> statement-breakpoint
ALTER TABLE "questionnaire_assignments" ADD CONSTRAINT "questionnaire_assignments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_assignments" ADD CONSTRAINT "questionnaire_assignments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_assignments" ADD CONSTRAINT "questionnaire_assignments_questionnaire_version_id_questionnaire_versions_id_fk" FOREIGN KEY ("questionnaire_version_id") REFERENCES "public"."questionnaire_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_assignments" ADD CONSTRAINT "questionnaire_assignments_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_assignments" ADD CONSTRAINT "questionnaire_assignments_cancelled_by_user_id_users_id_fk" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_response_events" ADD CONSTRAINT "questionnaire_response_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_response_events" ADD CONSTRAINT "questionnaire_response_events_response_id_questionnaire_responses_id_fk" FOREIGN KEY ("response_id") REFERENCES "public"."questionnaire_responses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_response_events" ADD CONSTRAINT "questionnaire_response_events_linked_response_id_questionnaire_responses_id_fk" FOREIGN KEY ("linked_response_id") REFERENCES "public"."questionnaire_responses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_response_events" ADD CONSTRAINT "questionnaire_response_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_signatures" ADD CONSTRAINT "questionnaire_signatures_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_signatures" ADD CONSTRAINT "questionnaire_signatures_response_id_questionnaire_responses_id_fk" FOREIGN KEY ("response_id") REFERENCES "public"."questionnaire_responses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_signatures" ADD CONSTRAINT "questionnaire_signatures_signer_user_id_users_id_fk" FOREIGN KEY ("signer_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "questionnaire_assignments_patient_idx" ON "questionnaire_assignments" USING btree ("organization_id","patient_id","status","created_at");--> statement-breakpoint
CREATE INDEX "questionnaire_response_events_response_idx" ON "questionnaire_response_events" USING btree ("organization_id","response_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "questionnaire_signatures_response_role_uq" ON "questionnaire_signatures" USING btree ("response_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "questionnaire_response_events_kind_uq" ON "questionnaire_response_events" USING btree ("response_id","kind");--> statement-breakpoint
ALTER TABLE "questionnaire_responses" ADD CONSTRAINT "questionnaire_responses_assignment_id_questionnaire_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."questionnaire_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_responses" ADD CONSTRAINT "questionnaire_responses_corrects_response_id_questionnaire_responses_id_fk" FOREIGN KEY ("corrects_response_id") REFERENCES "public"."questionnaire_responses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_tablet_sessions" ADD CONSTRAINT "questionnaire_tablet_sessions_assignment_id_questionnaire_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."questionnaire_assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "questionnaire_responses_assignment_uq" ON "questionnaire_responses" USING btree ("assignment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "questionnaire_responses_corrects_uq" ON "questionnaire_responses" USING btree ("corrects_response_id");
--> statement-breakpoint
-- Patient forms extend the existing immutable questionnaire engine. Every
-- tenant reference is re-checked in the database because foreign keys alone
-- do not stop a valid id from another clinic.
CREATE OR REPLACE FUNCTION app_private.guard_questionnaire_assignment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF app_private.current_actor_type() <> 'staff' OR NEW.assigned_by_user_id IS DISTINCT FROM app_private.current_user_id() THEN
      RAISE EXCEPTION 'forms: assignment must be created by its staff actor';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
      RAISE EXCEPTION 'forms: patient must belong to the same clinic';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.questionnaire_versions v WHERE v.id = NEW.questionnaire_version_id
      AND v.organization_id = NEW.organization_id AND v.approved_at IS NOT NULL
      AND (v.is_current OR NEW.corrects_response_id IS NOT NULL)) THEN
      RAISE EXCEPTION 'forms: assignment requires the published current version';
    END IF;
    IF NEW.corrects_response_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.questionnaire_responses r WHERE r.id = NEW.corrects_response_id
        AND r.organization_id = NEW.organization_id AND r.patient_id = NEW.patient_id
        AND r.questionnaire_version_id = NEW.questionnaire_version_id
    ) THEN RAISE EXCEPTION 'forms: correction target does not match'; END IF;
    IF NEW.status <> 'assigned' OR NEW.completed_at IS NOT NULL OR NEW.cancelled_at IS NOT NULL
       OR NEW.cancelled_by_user_id IS NOT NULL OR NEW.cancellation_reason IS NOT NULL THEN
      RAISE EXCEPTION 'forms: invalid initial assignment state';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'assigned' OR NEW.status NOT IN ('completed', 'cancelled')
     OR (to_jsonb(NEW) - ARRAY['status','completed_at','cancelled_at','cancelled_by_user_id','cancellation_reason'])
        <> (to_jsonb(OLD) - ARRAY['status','completed_at','cancelled_at','cancelled_by_user_id','cancellation_reason']) THEN
    RAISE EXCEPTION 'forms: assignment state is forward-only';
  END IF;
  IF NEW.status = 'completed' AND (NEW.completed_at IS NULL OR NEW.cancelled_at IS NOT NULL
      OR NEW.cancelled_by_user_id IS NOT NULL OR NEW.cancellation_reason IS NOT NULL) THEN
    RAISE EXCEPTION 'forms: invalid completed assignment state';
  END IF;
  IF NEW.status = 'cancelled' AND (NEW.cancelled_at IS NULL OR NEW.cancelled_by_user_id IS DISTINCT FROM app_private.current_user_id()
      OR nullif(btrim(NEW.cancellation_reason), '') IS NULL OR NEW.completed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'forms: invalid cancelled assignment state';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER questionnaire_assignments_guard BEFORE INSERT OR UPDATE ON public.questionnaire_assignments
FOR EACH ROW EXECUTE FUNCTION app_private.guard_questionnaire_assignment();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_questionnaire_response_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'forms: response patient must belong to the same clinic';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.questionnaire_versions v WHERE v.id = NEW.questionnaire_version_id AND v.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'forms: response version must belong to the same clinic';
  END IF;
  IF NEW.assignment_id IS NOT NULL THEN
    IF NEW.content_hash !~ '^[0-9a-f]{64}$' OR NEW.language NOT IN ('fr','en','ar') THEN
      RAISE EXCEPTION 'forms: assigned response requires its evidence hash and language';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.questionnaire_assignments a WHERE a.id = NEW.assignment_id
      AND a.organization_id = NEW.organization_id AND a.patient_id = NEW.patient_id
      AND a.questionnaire_version_id = NEW.questionnaire_version_id AND a.status = 'assigned') THEN
      RAISE EXCEPTION 'forms: response assignment does not match';
    END IF;
  END IF;
  IF NEW.corrects_response_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.questionnaire_responses r WHERE r.id = NEW.corrects_response_id
      AND r.organization_id = NEW.organization_id AND r.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'forms: correction target does not match';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER questionnaire_responses_insert_guard BEFORE INSERT ON public.questionnaire_responses
FOR EACH ROW EXECUTE FUNCTION app_private.guard_questionnaire_response_insert();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_questionnaire_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.questionnaire_responses r WHERE r.id = NEW.response_id AND r.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'forms: signature response must belong to the same clinic';
  END IF;
  IF NEW.evidence_hash !~ '^[0-9a-f]{64}$' OR NEW.language NOT IN ('fr','en','ar') OR nullif(btrim(NEW.signer_name), '') IS NULL THEN
    RAISE EXCEPTION 'forms: invalid signature evidence';
  END IF;
  IF NEW.role = 'staff' AND (app_private.current_actor_type() <> 'staff' OR NEW.signer_user_id IS DISTINCT FROM app_private.current_user_id()) THEN
    RAISE EXCEPTION 'forms: staff signature must match its actor';
  END IF;
  IF NEW.role <> 'staff' AND NEW.signer_user_id IS NOT NULL THEN
    RAISE EXCEPTION 'forms: patient and witness signatures cannot impersonate staff';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER questionnaire_signatures_guard BEFORE INSERT ON public.questionnaire_signatures
FOR EACH ROW EXECUTE FUNCTION app_private.guard_questionnaire_signature();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_questionnaire_response_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF nullif(btrim(NEW.reason), '') IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.questionnaire_responses r WHERE r.id = NEW.response_id AND r.organization_id = NEW.organization_id
  ) THEN RAISE EXCEPTION 'forms: invalid response event'; END IF;
  IF NEW.actor_user_id IS DISTINCT FROM app_private.current_user_id() THEN
    RAISE EXCEPTION 'forms: response event actor does not match';
  END IF;
  IF NEW.kind = 'corrected' THEN
    IF NEW.linked_response_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.questionnaire_responses old_r
      JOIN public.questionnaire_responses new_r ON new_r.id = NEW.linked_response_id
       AND new_r.organization_id = old_r.organization_id AND new_r.patient_id = old_r.patient_id
      WHERE old_r.id = NEW.response_id AND old_r.organization_id = NEW.organization_id
        AND new_r.corrects_response_id = old_r.id
    ) THEN RAISE EXCEPTION 'forms: invalid correction evidence'; END IF;
  ELSIF NEW.linked_response_id IS NOT NULL THEN
    RAISE EXCEPTION 'forms: withdrawal cannot link another response';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER questionnaire_response_events_guard BEFORE INSERT ON public.questionnaire_response_events
FOR EACH ROW EXECUTE FUNCTION app_private.guard_questionnaire_response_event();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_questionnaire_tablet_session() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF app_private.current_actor_type() <> 'staff' OR NEW.created_by_user_id IS DISTINCT FROM app_private.current_user_id() THEN
      RAISE EXCEPTION 'clinical: tablet session must be created by its staff actor';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
      RAISE EXCEPTION 'clinical: tablet patient must belong to the same clinic';
    END IF;
    IF NEW.assignment_id IS NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.questionnaire_versions v WHERE v.id = NEW.questionnaire_version_id
        AND v.organization_id = NEW.organization_id AND v.is_current AND v.approved_at IS NOT NULL) THEN
        RAISE EXCEPTION 'clinical: tablet questionnaire must be the approved current version';
      END IF;
    ELSIF NOT EXISTS (SELECT 1 FROM public.questionnaire_assignments a WHERE a.id = NEW.assignment_id
      AND a.organization_id = NEW.organization_id AND a.patient_id = NEW.patient_id
      AND a.questionnaire_version_id = NEW.questionnaire_version_id AND a.status = 'assigned') THEN
      RAISE EXCEPTION 'forms: tablet assignment does not match';
    END IF;
    IF NEW.used_at IS NOT NULL OR NEW.expires_at <= now() THEN RAISE EXCEPTION 'clinical: invalid initial tablet session state'; END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'used_at') <> (to_jsonb(OLD) - 'used_at') OR OLD.used_at IS NOT NULL OR NEW.used_at IS NULL THEN
    RAISE EXCEPTION 'clinical: tablet session may only be consumed once';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.questionnaire_form_tablet_lookup(p_token_hash text)
RETURNS TABLE (
  organization_id uuid, patient_id uuid, assignment_id uuid, questionnaire_version_id uuid, patient_number text,
  first_name text, last_name text, title jsonb, description jsonb, questions jsonb, category text,
  consent_text jsonb, due_date date, corrects_response_id uuid, expires_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT s.organization_id, s.patient_id, s.assignment_id, s.questionnaire_version_id, p.patient_number,
         p.first_name, p.last_name, v.title, v.description, v.questions, v.category::text,
         v.consent_text, a.due_date, a.corrects_response_id, s.expires_at
    FROM questionnaire_tablet_sessions s
    JOIN questionnaire_assignments a ON a.id = s.assignment_id AND a.organization_id = s.organization_id
      AND a.patient_id = s.patient_id AND a.questionnaire_version_id = s.questionnaire_version_id
    JOIN patients p ON p.id = s.patient_id AND p.organization_id = s.organization_id
    JOIN questionnaire_versions v ON v.id = s.questionnaire_version_id AND v.organization_id = s.organization_id
   WHERE s.token_hash = p_token_hash AND s.used_at IS NULL AND s.expires_at > now()
     AND a.status = 'assigned' AND v.approved_at IS NOT NULL
   LIMIT 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.questionnaire_form_tablet_lookup(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.questionnaire_form_tablet_lookup(text) TO cabinet_app;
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
    'questionnaire_signatures', 'questionnaire_response_events'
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
    'waitlist_entries', 'waitlist_slots', 'waitlist_offers', 'questionnaire_assignments'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
