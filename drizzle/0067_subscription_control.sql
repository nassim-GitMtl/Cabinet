CREATE TYPE "public"."subscription_access_status" AS ENUM('active', 'suspended', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."subscription_payment_method" AS ENUM('ccp', 'baridimob', 'bank_transfer', 'cash', 'other');--> statement-breakpoint
CREATE TABLE "subscription_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"action" text NOT NULL,
	"payment_id" uuid,
	"previous_access" "subscription_access_status",
	"new_access" "subscription_access_status" NOT NULL,
	"previous_starts_on" date,
	"new_starts_on" date,
	"previous_paid_until" date,
	"new_paid_until" date,
	"reason" text,
	"actor_user_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_events_action_ck" CHECK ("subscription_events"."action" in ('payment_recorded', 'period_adjusted', 'access_changed')),
	CONSTRAINT "subscription_events_reason_ck" CHECK ("subscription_events"."reason" is null or length(trim("subscription_events"."reason")) between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "subscription_payments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"method" "subscription_payment_method" NOT NULL,
	"reference" text,
	"received_on" date NOT NULL,
	"period_starts_on" date NOT NULL,
	"period_ends_on" date NOT NULL,
	"note" text,
	"actor_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_payments_amount_ck" CHECK ("subscription_payments"."amount_minor" > 0),
	CONSTRAINT "subscription_payments_currency_ck" CHECK ("subscription_payments"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "subscription_payments_period_ck" CHECK ("subscription_payments"."period_ends_on" >= "subscription_payments"."period_starts_on"),
	CONSTRAINT "subscription_payments_text_ck" CHECK (
      ("subscription_payments"."reference" is null or length(trim("subscription_payments"."reference")) between 1 and 160)
      and ("subscription_payments"."note" is null or length("subscription_payments"."note") <= 1000)
    )
);
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "subscription_starts_on" date;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "subscription_paid_until" date;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "subscription_access" "subscription_access_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "subscription_access_reason" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "subscription_access_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_clinic_id_organizations_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_payment_id_subscription_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."subscription_payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_clinic_id_organizations_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_events_clinic_time_idx" ON "subscription_events" USING btree ("clinic_id","occurred_at");--> statement-breakpoint
CREATE INDEX "subscription_payments_clinic_date_idx" ON "subscription_payments" USING btree ("clinic_id","received_on");--> statement-breakpoint

-- Commercial subscription records are platform data, never tenant data and never part of clinic sync.
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.subscription_payments FROM cabinet_app;
--> statement-breakpoint
REVOKE ALL ON public.subscription_events FROM cabinet_app;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.prevent_subscription_record_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'subscription records are append-only';
END $$;
--> statement-breakpoint
CREATE TRIGGER subscription_payments_append_only
  BEFORE UPDATE OR DELETE ON public.subscription_payments
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_subscription_record_changes();
--> statement-breakpoint
CREATE TRIGGER subscription_events_append_only
  BEFORE UPDATE OR DELETE ON public.subscription_events
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_subscription_record_changes();
--> statement-breakpoint

-- Even a future tenant service cannot change commercial access by updating organizations directly.
CREATE OR REPLACE FUNCTION app_private.guard_subscription_columns() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF (NEW.subscription_starts_on, NEW.subscription_paid_until, NEW.subscription_access, NEW.subscription_access_reason, NEW.subscription_access_changed_at)
     IS DISTINCT FROM
     (OLD.subscription_starts_on, OLD.subscription_paid_until, OLD.subscription_access, OLD.subscription_access_reason, OLD.subscription_access_changed_at)
     AND NOT app_private.sync_applying()
     AND NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'subscription access is platform-controlled' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER organizations_subscription_guard
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_subscription_columns();
--> statement-breakpoint

-- v2 remains callable during rolling deploys. v3 adds commercial dates/access only.
CREATE OR REPLACE FUNCTION app_private.platform_list_organizations_v3()
RETURNS TABLE (
  id uuid, name text, kind text, status text, owner_name text, owner_email text,
  enabled_modules text[], created_at timestamptz, trial_ends_at timestamptz,
  patients integer, appointments_30d integer, invoices_30d integer, last_activity_at timestamptz,
  activation_prices_reviewed boolean, activation_staff_invited boolean,
  activation_first_appointment boolean, activation_first_invoice boolean,
  activation_patients_imported boolean, timezone text,
  subscription_starts_on date, subscription_paid_until date,
  subscription_access text, subscription_access_reason text, subscription_access_changed_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT v.id, v.name, v.kind, v.status, v.owner_name, v.owner_email,
           v.enabled_modules, v.created_at, v.trial_ends_at,
           v.patients, v.appointments_30d, v.invoices_30d, v.last_activity_at,
           v.activation_prices_reviewed, v.activation_staff_invited,
           v.activation_first_appointment, v.activation_first_invoice,
           v.activation_patients_imported, o.timezone,
           o.subscription_starts_on, o.subscription_paid_until,
           o.subscription_access::text, o.subscription_access_reason, o.subscription_access_changed_at
      FROM app_private.platform_list_organizations_v2() v
      JOIN public.organizations o ON o.id = v.id
     ORDER BY v.created_at DESC;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_record_subscription_payment(
  p_organization_id uuid, p_amount_minor bigint, p_currency text, p_method text,
  p_reference text, p_received_on date, p_starts_on date, p_paid_until date, p_note text
)
RETURNS TABLE (payment_id uuid, paid_until date)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_org public.organizations%ROWTYPE;
  v_payment_id uuid;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  IF p_amount_minor <= 0 OR p_currency !~ '^[A-Z]{3}$'
     OR p_method NOT IN ('ccp', 'baridimob', 'bank_transfer', 'cash', 'other')
     OR p_received_on IS NULL OR p_starts_on IS NULL OR p_paid_until IS NULL OR p_paid_until < p_starts_on THEN
    RAISE EXCEPTION 'invalid subscription payment';
  END IF;
  SELECT * INTO v_org FROM public.organizations o WHERE o.id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO public.subscription_payments (
    clinic_id, amount_minor, currency, method, reference, received_on,
    period_starts_on, period_ends_on, note, actor_user_id
  ) VALUES (
    p_organization_id, p_amount_minor, p_currency, p_method::public.subscription_payment_method,
    nullif(trim(p_reference), ''), p_received_on, p_starts_on, p_paid_until, nullif(trim(p_note), ''), v_actor
  ) RETURNING id INTO v_payment_id;

  UPDATE public.organizations
     SET trial_ends_at = NULL,
         subscription_starts_on = p_starts_on,
         subscription_paid_until = p_paid_until,
         subscription_access = 'active',
         subscription_access_reason = NULL,
         subscription_access_changed_at = CASE WHEN v_org.subscription_access <> 'active' THEN now() ELSE v_org.subscription_access_changed_at END,
         updated_at = now()
   WHERE id = p_organization_id;

  INSERT INTO public.subscription_events (
    clinic_id, action, payment_id, previous_access, new_access,
    previous_starts_on, new_starts_on, previous_paid_until, new_paid_until, actor_user_id
  ) VALUES (
    p_organization_id, 'payment_recorded', v_payment_id, v_org.subscription_access, 'active',
    v_org.subscription_starts_on, p_starts_on, v_org.subscription_paid_until, p_paid_until, v_actor
  );
  RETURN QUERY SELECT v_payment_id, p_paid_until;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_adjust_subscription_period(
  p_organization_id uuid, p_starts_on date, p_paid_until date, p_reason text
)
RETURNS TABLE (organization_id uuid, paid_until date)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_org public.organizations%ROWTYPE;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  IF p_starts_on IS NULL OR p_paid_until IS NULL OR p_paid_until < p_starts_on
     OR nullif(trim(p_reason), '') IS NULL OR length(p_reason) > 1000 THEN
    RAISE EXCEPTION 'invalid subscription period';
  END IF;
  SELECT * INTO v_org FROM public.organizations o WHERE o.id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE public.organizations
     SET trial_ends_at = NULL, subscription_starts_on = p_starts_on,
         subscription_paid_until = p_paid_until, updated_at = now()
   WHERE id = p_organization_id;
  INSERT INTO public.subscription_events (
    clinic_id, action, previous_access, new_access, previous_starts_on, new_starts_on,
    previous_paid_until, new_paid_until, reason, actor_user_id
  ) VALUES (
    p_organization_id, 'period_adjusted', v_org.subscription_access, v_org.subscription_access,
    v_org.subscription_starts_on, p_starts_on, v_org.subscription_paid_until, p_paid_until, trim(p_reason), v_actor
  );
  RETURN QUERY SELECT p_organization_id, p_paid_until;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_set_subscription_access(
  p_organization_id uuid, p_access text, p_reason text
)
RETURNS TABLE (organization_id uuid, access text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_org public.organizations%ROWTYPE;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  IF p_access NOT IN ('active', 'suspended', 'revoked')
     OR nullif(trim(p_reason), '') IS NULL OR length(p_reason) > 1000 THEN
    RAISE EXCEPTION 'invalid subscription access';
  END IF;
  SELECT * INTO v_org FROM public.organizations o WHERE o.id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE public.organizations
     SET subscription_access = p_access::public.subscription_access_status,
         subscription_access_reason = trim(p_reason), subscription_access_changed_at = now(), updated_at = now()
   WHERE id = p_organization_id;
  INSERT INTO public.subscription_events (
    clinic_id, action, previous_access, new_access, previous_starts_on, new_starts_on,
    previous_paid_until, new_paid_until, reason, actor_user_id
  ) VALUES (
    p_organization_id, 'access_changed', v_org.subscription_access,
    p_access::public.subscription_access_status, v_org.subscription_starts_on, v_org.subscription_starts_on,
    v_org.subscription_paid_until, v_org.subscription_paid_until, trim(p_reason), v_actor
  );
  RETURN QUERY SELECT p_organization_id, p_access;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_list_subscription_history()
RETURNS TABLE (
  id uuid, clinic_id uuid, action text, payment_id uuid,
  previous_access text, new_access text,
  previous_starts_on date, new_starts_on date, previous_paid_until date, new_paid_until date,
  reason text, actor_name text, occurred_at timestamptz,
  amount_minor bigint, currency text, method text, reference text, received_on date
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT e.id, e.clinic_id, e.action, e.payment_id,
           e.previous_access::text, e.new_access::text,
           e.previous_starts_on, e.new_starts_on, e.previous_paid_until, e.new_paid_until,
           e.reason, u.full_name, e.occurred_at,
           p.amount_minor, p.currency, p.method::text, p.reference, p.received_on
      FROM public.subscription_events e
      JOIN public.users u ON u.id = e.actor_user_id
      LEFT JOIN public.subscription_payments p ON p.id = e.payment_id
     ORDER BY e.occurred_at DESC
     LIMIT 500;
END $$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app_private.platform_list_organizations_v3() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_record_subscription_payment(uuid, bigint, text, text, text, date, date, date, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_adjust_subscription_period(uuid, date, date, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_set_subscription_access(uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_list_subscription_history() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_list_organizations_v3() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_record_subscription_payment(uuid, bigint, text, text, text, date, date, date, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_adjust_subscription_period(uuid, date, date, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_set_subscription_access(uuid, text, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_list_subscription_history() TO cabinet_app;
--> statement-breakpoint
SELECT app_private.apply_security();
