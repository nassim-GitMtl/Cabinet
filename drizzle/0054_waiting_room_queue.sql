CREATE TYPE "public"."queue_event_kind" AS ENUM('priority_changed', 'assigned', 'called', 'recalled', 'transferred');--> statement-breakpoint
CREATE TYPE "public"."queue_priority" AS ENUM('standard', 'urgent');--> statement-breakpoint
CREATE TABLE "appointment_queue_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"kind" "queue_event_kind" NOT NULL,
	"priority" "queue_priority",
	"branch_id" uuid,
	"provider_id" uuid,
	"chair_id" uuid,
	"destination_label" text,
	"reason" text,
	"actor_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointment_queue_events_shape" CHECK (("appointment_queue_events"."kind" = 'priority_changed' and "appointment_queue_events"."priority" is not null and length(trim(coalesce("appointment_queue_events"."reason", ''))) > 0)
          or ("appointment_queue_events"."kind" = 'assigned')
          or ("appointment_queue_events"."kind" in ('called', 'recalled') and "appointment_queue_events"."chair_id" is not null and length(trim(coalesce("appointment_queue_events"."destination_label", ''))) > 0)
          or ("appointment_queue_events"."kind" = 'transferred' and "appointment_queue_events"."branch_id" is not null and "appointment_queue_events"."provider_id" is not null and length(trim(coalesce("appointment_queue_events"."reason", ''))) > 0))
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "waiting_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "queue_priority" "queue_priority" DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "queue_priority_reason" text;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "queue_priority_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "queue_priority_set_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "queue_chair_id" uuid;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "queue_ticket_date" date;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "queue_ticket_number" integer;--> statement-breakpoint
ALTER TABLE "appointment_queue_events" ADD CONSTRAINT "appointment_queue_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_queue_events" ADD CONSTRAINT "appointment_queue_events_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_queue_events" ADD CONSTRAINT "appointment_queue_events_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_queue_events" ADD CONSTRAINT "appointment_queue_events_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_queue_events" ADD CONSTRAINT "appointment_queue_events_chair_id_chairs_id_fk" FOREIGN KEY ("chair_id") REFERENCES "public"."chairs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_queue_events" ADD CONSTRAINT "appointment_queue_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointment_queue_events_appointment_idx" ON "appointment_queue_events" USING btree ("organization_id","appointment_id","created_at");--> statement-breakpoint
CREATE INDEX "appointment_queue_events_display_idx" ON "appointment_queue_events" USING btree ("organization_id","branch_id","created_at");--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_queue_priority_set_by_user_id_users_id_fk" FOREIGN KEY ("queue_priority_set_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_queue_chair_id_chairs_id_fk" FOREIGN KEY ("queue_chair_id") REFERENCES "public"."chairs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "appointments_queue_ticket_uq" ON "appointments" USING btree ("organization_id","branch_id","queue_ticket_date","queue_ticket_number") WHERE "appointments"."queue_ticket_number" is not null;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_queue_ticket_pair" CHECK (("appointments"."queue_ticket_date" is null and "appointments"."queue_ticket_number" is null) or ("appointments"."queue_ticket_date" is not null and "appointments"."queue_ticket_number" > 0));--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_urgent_reason" CHECK ("appointments"."queue_priority" <> 'urgent' or length(trim(coalesce("appointments"."queue_priority_reason", ''))) > 0);--> statement-breakpoint
-- Existing visits keep a truthful wait start. Historical rows do not receive a public ticket retroactively.
UPDATE public.appointments
   SET waiting_at = coalesce(arrived_at, treatment_started_at, completed_at, updated_at)
 WHERE visit_status IN ('waiting', 'in_treatment', 'completed') AND waiting_at IS NULL;
--> statement-breakpoint
-- Tenant and site integrity for appointment references, including queue transfers.
CREATE OR REPLACE FUNCTION app_private.guard_appointment_queue_refs() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'queue: patient must belong to the clinic';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.branches b WHERE b.id = NEW.branch_id AND b.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'queue: site must belong to the clinic';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id AND m.is_provider) THEN
    RAISE EXCEPTION 'queue: practitioner must belong to the clinic';
  END IF;
  IF NEW.chair_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.chairs c WHERE c.id = NEW.chair_id AND c.organization_id = NEW.organization_id AND c.branch_id = NEW.branch_id
  ) THEN RAISE EXCEPTION 'queue: scheduled chair must belong to the site'; END IF;
  IF NEW.queue_chair_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.chairs c WHERE c.id = NEW.queue_chair_id AND c.organization_id = NEW.organization_id AND c.branch_id = NEW.branch_id
  ) THEN RAISE EXCEPTION 'queue: assigned chair must belong to the site'; END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.queue_ticket_number IS NOT NULL AND
       (NEW.queue_ticket_number, NEW.queue_ticket_date) IS DISTINCT FROM (OLD.queue_ticket_number, OLD.queue_ticket_date) THEN
      RAISE EXCEPTION 'queue: ticket is immutable';
    END IF;
    IF OLD.waiting_at IS NOT NULL AND NEW.waiting_at IS DISTINCT FROM OLD.waiting_at THEN
      RAISE EXCEPTION 'queue: waiting start is immutable';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER appointments_queue_refs_guard
  BEFORE INSERT OR UPDATE OF organization_id, patient_id, branch_id, provider_id, chair_id, queue_chair_id, queue_ticket_date, queue_ticket_number, waiting_at
  ON public.appointments FOR EACH ROW EXECUTE FUNCTION app_private.guard_appointment_queue_refs();
--> statement-breakpoint
-- Queue events are immutable and may reference only the appointment's clinic and valid destinations.
CREATE OR REPLACE FUNCTION app_private.guard_appointment_queue_event() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE v_appointment public.appointments%ROWTYPE;
BEGIN
  SELECT * INTO v_appointment FROM public.appointments a WHERE a.id = NEW.appointment_id;
  IF NOT FOUND OR v_appointment.organization_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'queue: appointment must belong to the clinic';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.memberships m
     WHERE m.organization_id = NEW.organization_id AND m.user_id = NEW.actor_user_id AND m.status = 'active'
  ) THEN RAISE EXCEPTION 'queue: actor must be active in the clinic'; END IF;
  IF NEW.branch_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.branches b WHERE b.id = NEW.branch_id AND b.organization_id = NEW.organization_id
  ) THEN RAISE EXCEPTION 'queue: event site must belong to the clinic'; END IF;
  IF NEW.provider_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id AND m.is_provider
  ) THEN RAISE EXCEPTION 'queue: event practitioner must belong to the clinic'; END IF;
  IF NEW.chair_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.chairs c WHERE c.id = NEW.chair_id AND c.organization_id = NEW.organization_id
      AND (NEW.branch_id IS NULL OR c.branch_id = NEW.branch_id)
  ) THEN RAISE EXCEPTION 'queue: event chair must belong to the site'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER appointment_queue_events_guard BEFORE INSERT ON public.appointment_queue_events
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_appointment_queue_event();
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
    'appointment_queue_events'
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
    'outbound_messages'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
