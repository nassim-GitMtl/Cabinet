CREATE TABLE "payment_schedule_agreements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"schedule_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"terms_snapshot" jsonb NOT NULL,
	"language" text NOT NULL,
	"signer_name" text NOT NULL,
	"signer_relationship" text,
	"witness_name" text,
	"evidence_hash" text NOT NULL,
	"recorded_by_user_id" uuid NOT NULL,
	"signed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "payment_schedule_agreements_language_check" CHECK ("payment_schedule_agreements"."language" in ('fr', 'ar', 'bilingual')),
	CONSTRAINT "payment_schedule_agreements_hash_check" CHECK ("payment_schedule_agreements"."evidence_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "payment_schedule_agreements" ADD CONSTRAINT "payment_schedule_agreements_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_schedule_agreements" ADD CONSTRAINT "payment_schedule_agreements_schedule_id_payment_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."payment_schedules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_schedule_agreements" ADD CONSTRAINT "payment_schedule_agreements_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_schedule_agreements" ADD CONSTRAINT "payment_schedule_agreements_plan_id_treatment_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."treatment_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_schedule_agreements" ADD CONSTRAINT "payment_schedule_agreements_version_id_treatment_plan_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."treatment_plan_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_schedule_agreements" ADD CONSTRAINT "payment_schedule_agreements_recorded_by_user_id_users_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_schedule_agreements_schedule_uq" ON "payment_schedule_agreements" USING btree ("schedule_id");--> statement-breakpoint
CREATE INDEX "payment_schedule_agreements_patient_idx" ON "payment_schedule_agreements" USING btree ("organization_id","patient_id","signed_at");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_payment_schedule_agreement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  s record;
  expected_installments jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('payment-schedule-plan:' || NEW.plan_id::text, 0));
  IF app_private.current_actor_type() <> 'staff'
     OR NEW.recorded_by_user_id IS DISTINCT FROM app_private.current_user_id()
     OR nullif(btrim(NEW.signer_name), '') IS NULL
     OR length(NEW.signer_name) > 200
     OR length(COALESCE(NEW.signer_relationship, '')) > 200
     OR length(COALESCE(NEW.witness_name, '')) > 200
     OR nullif(btrim(NEW.terms_snapshot->>'fr'), '') IS NULL
     OR nullif(btrim(NEW.terms_snapshot->>'ar'), '') IS NULL THEN
    RAISE EXCEPTION 'payment agreement: invalid signature evidence';
  END IF;
  SELECT ps.organization_id, ps.patient_id, ps.plan_id, ps.version_id, ps.currency, ps.total_minor,
         o.name clinic_name, trim(p.first_name || ' ' || p.last_name) patient_name,
         tv.title plan_title, tv.version_number,
         (SELECT m.display_name FROM public.memberships m
           WHERE m.organization_id = ps.organization_id AND m.user_id = NEW.recorded_by_user_id LIMIT 1) recorded_by_name
    INTO s
    FROM public.payment_schedules ps
    JOIN public.organizations o ON o.id = ps.organization_id
    JOIN public.patients p ON p.id = ps.patient_id AND p.organization_id = ps.organization_id
    JOIN public.treatment_plans tp ON tp.id = ps.plan_id AND tp.organization_id = ps.organization_id
    JOIN public.treatment_plan_versions tv ON tv.id = ps.version_id AND tv.plan_id = ps.plan_id
   WHERE ps.id = NEW.schedule_id
     AND NOT EXISTS (SELECT 1 FROM public.payment_schedules n WHERE n.supersedes_schedule_id = ps.id)
   FOR SHARE OF ps;
  IF NOT FOUND OR NEW.organization_id IS DISTINCT FROM s.organization_id
     OR NEW.patient_id IS DISTINCT FROM s.patient_id OR NEW.plan_id IS DISTINCT FROM s.plan_id
     OR NEW.version_id IS DISTINCT FROM s.version_id THEN
    RAISE EXCEPTION 'payment agreement: schedule does not match';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('number', i.installment_number, 'dueDate', i.due_date::text,
           'amountMinor', i.amount_minor) ORDER BY i.installment_number)
    INTO expected_installments FROM public.payment_schedule_installments i WHERE i.schedule_id = NEW.schedule_id;
  IF NEW.snapshot->>'clinicName' IS DISTINCT FROM s.clinic_name
     OR NEW.snapshot->>'patientName' IS DISTINCT FROM s.patient_name
     OR NEW.snapshot->>'recordedByName' IS DISTINCT FROM s.recorded_by_name
     OR NEW.snapshot->>'planTitle' IS DISTINCT FROM s.plan_title
     OR (NEW.snapshot->>'versionNumber')::integer IS DISTINCT FROM s.version_number
     OR NEW.snapshot->>'currency' IS DISTINCT FROM s.currency
     OR (NEW.snapshot->>'totalMinor')::bigint IS DISTINCT FROM s.total_minor
     OR NEW.snapshot->'installments' IS DISTINCT FROM expected_installments THEN
    RAISE EXCEPTION 'payment agreement: frozen schedule is invalid';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER payment_schedule_agreements_guard BEFORE INSERT ON public.payment_schedule_agreements
FOR EACH ROW EXECUTE FUNCTION app_private.guard_payment_schedule_agreement();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_payment_schedule() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE est record; prior record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('payment-schedule-plan:' || NEW.plan_id::text, 0));
  IF app_private.current_actor_type() <> 'staff' OR NEW.created_by_user_id IS DISTINCT FROM app_private.current_user_id() THEN
    RAISE EXCEPTION 'payment schedule: invalid staff actor';
  END IF;
  SELECT p.patient_id, p.status, p.current_version, tv.id version_id, tv.currency, tv.total_minor
    INTO est FROM public.treatment_plans p JOIN public.treatment_plan_versions tv
      ON tv.plan_id = p.id AND tv.version_number = p.current_version
   WHERE p.id = NEW.plan_id AND p.organization_id = NEW.organization_id FOR SHARE OF p;
  IF NOT FOUND OR est.patient_id IS DISTINCT FROM NEW.patient_id OR est.version_id IS DISTINCT FROM NEW.version_id
     OR est.status NOT IN ('accepted', 'completed') OR est.currency IS DISTINCT FROM NEW.currency
     OR est.total_minor IS DISTINCT FROM NEW.total_minor THEN
    RAISE EXCEPTION 'payment schedule: must match the exact accepted estimate';
  END IF;
  SELECT s.* INTO prior FROM public.payment_schedules s WHERE s.plan_id = NEW.plan_id
    AND NOT EXISTS (SELECT 1 FROM public.payment_schedules n WHERE n.supersedes_schedule_id = s.id)
    ORDER BY s.created_at DESC LIMIT 1 FOR SHARE;
  IF FOUND THEN
    IF NEW.supersedes_schedule_id IS DISTINCT FROM prior.id THEN RAISE EXCEPTION 'payment schedule: replacement must supersede current schedule'; END IF;
    IF EXISTS (SELECT 1 FROM public.payment_installment_receipts r WHERE r.schedule_id = prior.id) THEN
      RAISE EXCEPTION 'payment schedule: a schedule with receipts cannot be replaced';
    END IF;
    IF EXISTS (SELECT 1 FROM public.payment_schedule_agreements a WHERE a.schedule_id = prior.id) THEN
      RAISE EXCEPTION 'payment schedule: a signed schedule cannot be replaced';
    END IF;
  ELSIF NEW.supersedes_schedule_id IS NOT NULL THEN
    RAISE EXCEPTION 'payment schedule: invalid superseded schedule';
  END IF;
  RETURN NEW;
END $$;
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
    'questionnaire_signatures', 'questionnaire_response_events', 'payment_schedule_agreements'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
