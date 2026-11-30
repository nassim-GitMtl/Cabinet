CREATE TABLE "payment_installment_commitments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"schedule_id" uuid NOT NULL,
	"installment_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"promised_on" date,
	"amount_minor" bigint,
	"note" text,
	"supersedes_commitment_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_installment_commitments_kind_check" CHECK ("payment_installment_commitments"."kind" in ('promised', 'withdrawn')),
	CONSTRAINT "payment_installment_commitments_note_length" CHECK ("payment_installment_commitments"."note" is null or char_length("payment_installment_commitments"."note") <= 300),
	CONSTRAINT "payment_installment_commitments_shape_check" CHECK (("payment_installment_commitments"."kind" = 'promised' and "payment_installment_commitments"."promised_on" is not null and "payment_installment_commitments"."amount_minor" > 0)
       or ("payment_installment_commitments"."kind" = 'withdrawn' and "payment_installment_commitments"."promised_on" is null and "payment_installment_commitments"."amount_minor" is null and nullif(btrim("payment_installment_commitments"."note"), '') is not null))
);
--> statement-breakpoint
ALTER TABLE "payment_installment_commitments" ADD CONSTRAINT "payment_installment_commitments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_installment_commitments" ADD CONSTRAINT "payment_installment_commitments_schedule_id_payment_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."payment_schedules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_installment_commitments" ADD CONSTRAINT "payment_installment_commitments_installment_id_payment_schedule_installments_id_fk" FOREIGN KEY ("installment_id") REFERENCES "public"."payment_schedule_installments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_installment_commitments" ADD CONSTRAINT "payment_installment_commitments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_installment_commitments" ADD CONSTRAINT "payment_installment_commitments_supersedes_commitment_id_payment_installment_commitments_id_fk" FOREIGN KEY ("supersedes_commitment_id") REFERENCES "public"."payment_installment_commitments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_installment_commitments" ADD CONSTRAINT "payment_installment_commitments_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_installment_commitments_supersedes_uq" ON "payment_installment_commitments" USING btree ("supersedes_commitment_id");--> statement-breakpoint
CREATE INDEX "payment_installment_commitments_installment_idx" ON "payment_installment_commitments" USING btree ("organization_id","installment_id","created_at");--> statement-breakpoint
-- A promise must point at an installment of that schedule, patient and clinic; a replacement or withdrawal must
-- follow the promise of the same installment.
CREATE OR REPLACE FUNCTION app_private.guard_payment_installment_commitment() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.payment_schedule_installments i
     WHERE i.id = NEW.installment_id AND i.schedule_id = NEW.schedule_id
       AND i.patient_id = NEW.patient_id AND i.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'commitment does not match its installment';
  END IF;
  IF NEW.supersedes_commitment_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.payment_installment_commitments c
     WHERE c.id = NEW.supersedes_commitment_id AND c.installment_id = NEW.installment_id
  ) THEN
    RAISE EXCEPTION 'commitment supersedes another installment';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER payment_installment_commitments_guard BEFORE INSERT ON public.payment_installment_commitments
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_payment_installment_commitment();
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
    'payment_installment_commitments'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
