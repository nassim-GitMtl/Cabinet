CREATE TABLE "finance_budget_lines" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"budget_version_id" uuid NOT NULL,
	"category" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_budget_lines_amount_nonnegative" CHECK ("finance_budget_lines"."amount_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "finance_budget_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"period_month" date NOT NULL,
	"revision" integer NOT NULL,
	"currency" text NOT NULL,
	"revenue_target_minor" bigint NOT NULL,
	"note" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_budget_versions_month_start" CHECK (extract(day from "finance_budget_versions"."period_month") = 1),
	CONSTRAINT "finance_budget_versions_revenue_nonnegative" CHECK ("finance_budget_versions"."revenue_target_minor" >= 0),
	CONSTRAINT "finance_budget_versions_revision_positive" CHECK ("finance_budget_versions"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "profit_distribution_allocations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"distribution_id" uuid NOT NULL,
	"holder_name_snapshot" text NOT NULL,
	"share_bp" integer NOT NULL,
	"amount_minor" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profit_distribution_allocations_share_valid" CHECK ("profit_distribution_allocations"."share_bp" between 1 and 10000),
	CONSTRAINT "profit_distribution_allocations_amount_nonnegative" CHECK ("profit_distribution_allocations"."amount_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "profit_distribution_payments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"allocation_id" uuid NOT NULL,
	"paid_on" date NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"method" "payment_method" NOT NULL,
	"reference" text,
	"note" text,
	"reverses_payment_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profit_distribution_payments_amount_valid" CHECK (("profit_distribution_payments"."reverses_payment_id" is null and "profit_distribution_payments"."amount_minor" > 0) or ("profit_distribution_payments"."reverses_payment_id" is not null and "profit_distribution_payments"."amount_minor" < 0 and length(trim(coalesce("profit_distribution_payments"."note", ''))) > 0))
);
--> statement-breakpoint
CREATE TABLE "profit_distributions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"legal_entity_id" uuid NOT NULL,
	"structure_version_id" uuid NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"approved_on" date NOT NULL,
	"distributable_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"approval_reference" text NOT NULL,
	"note" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profit_distributions_period_valid" CHECK ("profit_distributions"."period_from" <= "profit_distributions"."period_to"),
	CONSTRAINT "profit_distributions_amount_positive" CHECK ("profit_distributions"."distributable_minor" > 0),
	CONSTRAINT "profit_distributions_reference_present" CHECK (length(trim("profit_distributions"."approval_reference")) > 0)
);
--> statement-breakpoint
CREATE TABLE "profit_holders" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"structure_version_id" uuid NOT NULL,
	"display_name" text NOT NULL,
	"share_bp" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profit_holders_name_present" CHECK (length(trim("profit_holders"."display_name")) > 0),
	CONSTRAINT "profit_holders_share_valid" CHECK ("profit_holders"."share_bp" between 1 and 10000)
);
--> statement-breakpoint
CREATE TABLE "profit_structure_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"effective_on" date NOT NULL,
	"note" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profit_structure_versions_revision_positive" CHECK ("profit_structure_versions"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "finance_budget_lines" ADD CONSTRAINT "finance_budget_lines_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_budget_lines" ADD CONSTRAINT "finance_budget_lines_budget_version_id_finance_budget_versions_id_fk" FOREIGN KEY ("budget_version_id") REFERENCES "public"."finance_budget_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_budget_versions" ADD CONSTRAINT "finance_budget_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_budget_versions" ADD CONSTRAINT "finance_budget_versions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distribution_allocations" ADD CONSTRAINT "profit_distribution_allocations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distribution_allocations" ADD CONSTRAINT "profit_distribution_allocations_distribution_id_profit_distributions_id_fk" FOREIGN KEY ("distribution_id") REFERENCES "public"."profit_distributions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distribution_payments" ADD CONSTRAINT "profit_distribution_payments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distribution_payments" ADD CONSTRAINT "profit_distribution_payments_allocation_id_profit_distribution_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."profit_distribution_allocations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distribution_payments" ADD CONSTRAINT "profit_distribution_payments_reverses_payment_id_profit_distribution_payments_id_fk" FOREIGN KEY ("reverses_payment_id") REFERENCES "public"."profit_distribution_payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distribution_payments" ADD CONSTRAINT "profit_distribution_payments_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distributions" ADD CONSTRAINT "profit_distributions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distributions" ADD CONSTRAINT "profit_distributions_legal_entity_id_legal_entities_id_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distributions" ADD CONSTRAINT "profit_distributions_structure_version_id_profit_structure_versions_id_fk" FOREIGN KEY ("structure_version_id") REFERENCES "public"."profit_structure_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_distributions" ADD CONSTRAINT "profit_distributions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_holders" ADD CONSTRAINT "profit_holders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_holders" ADD CONSTRAINT "profit_holders_structure_version_id_profit_structure_versions_id_fk" FOREIGN KEY ("structure_version_id") REFERENCES "public"."profit_structure_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_structure_versions" ADD CONSTRAINT "profit_structure_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profit_structure_versions" ADD CONSTRAINT "profit_structure_versions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "finance_budget_lines_category_uq" ON "finance_budget_lines" USING btree ("budget_version_id","category");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_budget_versions_period_revision_uq" ON "finance_budget_versions" USING btree ("organization_id","period_month","revision");--> statement-breakpoint
CREATE INDEX "finance_budget_versions_period_idx" ON "finance_budget_versions" USING btree ("organization_id","period_month","created_at");--> statement-breakpoint
CREATE INDEX "profit_distribution_allocations_distribution_idx" ON "profit_distribution_allocations" USING btree ("distribution_id","created_at");--> statement-breakpoint
CREATE INDEX "profit_distribution_payments_allocation_idx" ON "profit_distribution_payments" USING btree ("allocation_id","paid_on");--> statement-breakpoint
CREATE UNIQUE INDEX "profit_distribution_payments_reversal_uq" ON "profit_distribution_payments" USING btree ("reverses_payment_id") WHERE reverses_payment_id is not null;--> statement-breakpoint
CREATE INDEX "profit_distributions_period_idx" ON "profit_distributions" USING btree ("organization_id","approved_on");--> statement-breakpoint
CREATE UNIQUE INDEX "profit_holders_name_uq" ON "profit_holders" USING btree ("structure_version_id",lower("display_name"));--> statement-breakpoint
CREATE INDEX "profit_holders_structure_idx" ON "profit_holders" USING btree ("structure_version_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "profit_structure_versions_revision_uq" ON "profit_structure_versions" USING btree ("organization_id","revision");
--> statement-breakpoint
-- Every planning record is tenant-owned and immutable. Cross-table organization checks are explicit because a foreign
-- key alone does not prevent a caller from joining its row to an identifier from another clinic.
CREATE OR REPLACE FUNCTION app_private.guard_finance_planning_reference() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE v_org uuid; v_currency text;
BEGIN
  IF app_private.sync_applying() THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'finance_budget_lines' THEN
    SELECT organization_id INTO v_org FROM public.finance_budget_versions WHERE id = NEW.budget_version_id;
  ELSIF TG_TABLE_NAME = 'profit_holders' THEN
    SELECT organization_id INTO v_org FROM public.profit_structure_versions WHERE id = NEW.structure_version_id;
  ELSIF TG_TABLE_NAME = 'profit_distributions' THEN
    SELECT organization_id INTO v_org FROM public.profit_structure_versions WHERE id = NEW.structure_version_id;
    IF v_org IS DISTINCT FROM NEW.organization_id OR NOT EXISTS (
      SELECT 1 FROM public.legal_entities le WHERE le.id = NEW.legal_entity_id AND le.organization_id = NEW.organization_id AND le.currency = NEW.currency
    ) THEN RAISE EXCEPTION 'finance planning: invalid structure or legal entity'; END IF;
    RETURN NEW;
  ELSIF TG_TABLE_NAME = 'profit_distribution_allocations' THEN
    SELECT d.organization_id INTO v_org FROM public.profit_distributions d WHERE d.id = NEW.distribution_id;
  ELSIF TG_TABLE_NAME = 'profit_distribution_payments' THEN
    SELECT d.organization_id, d.currency INTO v_org, v_currency
      FROM public.profit_distribution_allocations a JOIN public.profit_distributions d ON d.id = a.distribution_id
     WHERE a.id = NEW.allocation_id;
    IF v_currency IS DISTINCT FROM NEW.currency OR NEW.method IN ('cash', 'card') THEN
      RAISE EXCEPTION 'finance planning: distributions use traceable transfer, cheque or other methods';
    END IF;
  END IF;
  IF v_org IS DISTINCT FROM NEW.organization_id THEN RAISE EXCEPTION 'finance planning: cross-tenant reference'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER finance_budget_lines_reference_guard BEFORE INSERT ON public.finance_budget_lines
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_finance_planning_reference();
--> statement-breakpoint
CREATE TRIGGER profit_holders_reference_guard BEFORE INSERT ON public.profit_holders
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_finance_planning_reference();
--> statement-breakpoint
CREATE TRIGGER profit_distributions_reference_guard BEFORE INSERT ON public.profit_distributions
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_finance_planning_reference();
--> statement-breakpoint
CREATE TRIGGER profit_distribution_allocations_reference_guard BEFORE INSERT ON public.profit_distribution_allocations
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_finance_planning_reference();
--> statement-breakpoint
CREATE TRIGGER profit_distribution_payments_reference_guard BEFORE INSERT ON public.profit_distribution_payments
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_finance_planning_reference();
--> statement-breakpoint
-- A capital structure is complete only when the immutable holder rows total exactly 100.00%.
CREATE OR REPLACE FUNCTION app_private.check_profit_structure_total() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE v_id uuid; v_total integer;
BEGIN
  IF app_private.sync_applying() THEN RETURN NEW; END IF;
  v_id := CASE WHEN TG_TABLE_NAME = 'profit_structure_versions'
    THEN (to_jsonb(NEW)->>'id')::uuid ELSE (to_jsonb(NEW)->>'structure_version_id')::uuid END;
  SELECT coalesce(sum(share_bp), 0)::integer INTO v_total FROM public.profit_holders WHERE structure_version_id = v_id;
  IF v_total <> 10000 THEN RAISE EXCEPTION 'profit structure: shares must total 100.00%%'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER profit_structure_total_from_version AFTER INSERT ON public.profit_structure_versions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.check_profit_structure_total();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER profit_structure_total_from_holder AFTER INSERT ON public.profit_holders
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.check_profit_structure_total();
--> statement-breakpoint
-- Allocation snapshots must reproduce both the approved amount and the selected 100% ownership structure.
CREATE OR REPLACE FUNCTION app_private.check_profit_distribution_total() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE v_id uuid; v_amount bigint; v_allocated bigint; v_shares integer;
BEGIN
  IF app_private.sync_applying() THEN RETURN NEW; END IF;
  v_id := CASE WHEN TG_TABLE_NAME = 'profit_distributions'
    THEN (to_jsonb(NEW)->>'id')::uuid ELSE (to_jsonb(NEW)->>'distribution_id')::uuid END;
  SELECT distributable_minor INTO v_amount FROM public.profit_distributions WHERE id = v_id;
  SELECT coalesce(sum(amount_minor), 0), coalesce(sum(share_bp), 0)::integer
    INTO v_allocated, v_shares FROM public.profit_distribution_allocations WHERE distribution_id = v_id;
  IF v_allocated <> v_amount OR v_shares <> 10000 THEN
    RAISE EXCEPTION 'profit distribution: allocations must match the approved amount and total 100.00%%';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER profit_distribution_total_from_distribution AFTER INSERT ON public.profit_distributions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.check_profit_distribution_total();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER profit_distribution_total_from_allocation AFTER INSERT ON public.profit_distribution_allocations
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.check_profit_distribution_total();
--> statement-breakpoint
-- Serialize payments per allocation so two requests cannot overpay it. Reversals are exact, one-time negative copies.
CREATE OR REPLACE FUNCTION app_private.guard_profit_distribution_payment() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE v_limit bigint; v_paid bigint; v_original public.profit_distribution_payments%ROWTYPE;
BEGIN
  IF app_private.sync_applying() THEN RETURN NEW; END IF;
  -- Allocation rows are append-only (the runtime role intentionally has no UPDATE grant), so serialize by id instead
  -- of SELECT FOR UPDATE. This is the same invariant without weakening immutability.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.allocation_id::text, 0));
  SELECT amount_minor INTO v_limit FROM public.profit_distribution_allocations WHERE id = NEW.allocation_id;
  IF NEW.reverses_payment_id IS NOT NULL THEN
    SELECT * INTO v_original FROM public.profit_distribution_payments WHERE id = NEW.reverses_payment_id;
    IF NOT FOUND OR v_original.allocation_id <> NEW.allocation_id OR v_original.reverses_payment_id IS NOT NULL
       OR NEW.amount_minor <> -v_original.amount_minor THEN
      RAISE EXCEPTION 'profit distribution: invalid reversal';
    END IF;
  END IF;
  SELECT coalesce(sum(amount_minor), 0) INTO v_paid FROM public.profit_distribution_payments WHERE allocation_id = NEW.allocation_id;
  IF v_paid + NEW.amount_minor < 0 OR v_paid + NEW.amount_minor > v_limit THEN
    RAISE EXCEPTION 'profit distribution: payment exceeds allocation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER profit_distribution_payments_amount_guard BEFORE INSERT ON public.profit_distribution_payments
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_profit_distribution_payment();
--> statement-breakpoint
-- Existing clinics receive budget planning for owners/accountants; ownership and distributions stay owner-only in code.
UPDATE public.roles SET permissions = permissions || ARRAY[
  'finance.budget.read', 'finance.budget.manage', 'finance.distribution.read', 'finance.distribution.manage', 'finance.distribution.pay'
]::text[] WHERE key = 'owner' AND is_system AND NOT ('finance.budget.read' = ANY(permissions));
--> statement-breakpoint
UPDATE public.roles SET permissions = permissions || ARRAY['finance.budget.read', 'finance.budget.manage']::text[]
 WHERE key = 'accountant' AND is_system AND NOT ('finance.budget.read' = ANY(permissions));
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
    'profit_holders', 'profit_distributions', 'profit_distribution_allocations', 'profit_distribution_payments'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
