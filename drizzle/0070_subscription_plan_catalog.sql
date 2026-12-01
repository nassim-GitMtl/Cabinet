CREATE TABLE "subscription_plan_assignments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"plan_version_id" uuid NOT NULL,
	"effective_modules" text[] NOT NULL,
	"effective_limits" jsonb NOT NULL,
	"reason" text NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_plan_assignments_reason_ck" CHECK (length(trim("subscription_plan_assignments"."reason")) between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "subscription_plan_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"plan_id" uuid NOT NULL,
	"plan_version_id" uuid,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_plan_events_action_ck" CHECK ("subscription_plan_events"."action" in ('created', 'versioned', 'activated', 'archived')),
	CONSTRAINT "subscription_plan_events_reason_ck" CHECK (length(trim("subscription_plan_events"."reason")) between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "subscription_plan_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"plan_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"name_fr" text NOT NULL,
	"name_en" text NOT NULL,
	"name_ar" text NOT NULL,
	"price_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"billing_period_months" integer DEFAULT 1 NOT NULL,
	"included_modules" text[] NOT NULL,
	"limits" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reason" text NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_plan_versions_plan_version_uq" UNIQUE("plan_id","version"),
	CONSTRAINT "subscription_plan_versions_version_ck" CHECK ("subscription_plan_versions"."version" > 0),
	CONSTRAINT "subscription_plan_versions_price_ck" CHECK ("subscription_plan_versions"."price_minor" >= 0),
	CONSTRAINT "subscription_plan_versions_currency_ck" CHECK ("subscription_plan_versions"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "subscription_plan_versions_period_ck" CHECK ("subscription_plan_versions"."billing_period_months" between 1 and 36),
	CONSTRAINT "subscription_plan_versions_names_ck" CHECK (
      length(trim("subscription_plan_versions"."name_fr")) between 1 and 120
      and length(trim("subscription_plan_versions"."name_en")) between 1 and 120
      and length(trim("subscription_plan_versions"."name_ar")) between 1 and 120
      and length(trim("subscription_plan_versions"."reason")) between 1 and 1000
    )
);
--> statement-breakpoint
CREATE TABLE "subscription_plans" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"code" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_plans_code_ck" CHECK ("subscription_plans"."code" ~ '^[a-z][a-z0-9_-]{1,39}$')
);
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "subscription_plan_version_id" uuid;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "subscription_limits" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plan_assignments" ADD CONSTRAINT "subscription_plan_assignments_clinic_id_organizations_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_plan_assignments" ADD CONSTRAINT "subscription_plan_assignments_plan_version_id_subscription_plan_versions_id_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."subscription_plan_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_plan_assignments" ADD CONSTRAINT "subscription_plan_assignments_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_plan_events" ADD CONSTRAINT "subscription_plan_events_plan_id_subscription_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."subscription_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_plan_events" ADD CONSTRAINT "subscription_plan_events_plan_version_id_subscription_plan_versions_id_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."subscription_plan_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_plan_events" ADD CONSTRAINT "subscription_plan_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_plan_versions" ADD CONSTRAINT "subscription_plan_versions_plan_id_subscription_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."subscription_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_plan_versions" ADD CONSTRAINT "subscription_plan_versions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD CONSTRAINT "subscription_plans_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_plan_assignments_clinic_time_idx" ON "subscription_plan_assignments" USING btree ("clinic_id","assigned_at");--> statement-breakpoint
CREATE INDEX "subscription_plan_events_plan_time_idx" ON "subscription_plan_events" USING btree ("plan_id","occurred_at");--> statement-breakpoint
CREATE INDEX "subscription_plan_versions_plan_idx" ON "subscription_plan_versions" USING btree ("plan_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_plans_code_lower_uq" ON "subscription_plans" USING btree (lower("code"));--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_subscription_plan_version_id_subscription_plan_versions_id_fk" FOREIGN KEY ("subscription_plan_version_id") REFERENCES "public"."subscription_plan_versions"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint

-- Commercial catalogue data is platform-only and never part of a clinic sync payload.
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.subscription_plan_versions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.subscription_plan_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.subscription_plan_assignments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.subscription_plans, public.subscription_plan_versions,
  public.subscription_plan_events, public.subscription_plan_assignments FROM cabinet_app;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.valid_subscription_modules(p_modules text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public AS $$
  SELECT p_modules IS NOT NULL
    AND 'core' = ANY (p_modules)
    AND cardinality(p_modules) = (SELECT count(DISTINCT value) FROM unnest(p_modules) value)
    AND NOT EXISTS (
      SELECT 1 FROM unnest(p_modules) value
       WHERE value <> ALL (ARRAY['core','online_booking','advanced_clinical','billing','reports','inventory','sterilization',
                                  'patient_engagement','laboratory','whatsapp_reminders','multi_site']::text[])
    )
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.valid_subscription_limits(p_limits jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public AS $$
  SELECT jsonb_typeof(p_limits) = 'object'
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_each(p_limits) item
       WHERE item.key <> ALL (ARRAY['patients','staff','sites','bookingLinks']::text[])
          OR jsonb_typeof(item.value) <> 'number'
          OR item.value::text !~ '^[0-9]+$'
          OR (item.value::text)::numeric < 1
          OR (item.value::text)::numeric > 1000000
    )
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.valid_subscription_limits_for_modules(p_limits jsonb, p_modules text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public AS $$
  SELECT app_private.valid_subscription_limits(p_limits)
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_object_keys(p_limits) key
       WHERE (key = 'sites' AND NOT ('multi_site' = ANY (p_modules)))
          OR (key = 'bookingLinks' AND NOT ('online_booking' = ANY (p_modules)))
    )
$$;
--> statement-breakpoint

ALTER TABLE public.subscription_plan_versions
  ADD CONSTRAINT subscription_plan_versions_modules_ck CHECK (app_private.valid_subscription_modules(included_modules)),
  ADD CONSTRAINT subscription_plan_versions_limits_ck CHECK (app_private.valid_subscription_limits_for_modules(limits, included_modules));
--> statement-breakpoint
ALTER TABLE public.subscription_plan_assignments
  ADD CONSTRAINT subscription_plan_assignments_modules_ck CHECK (app_private.valid_subscription_modules(effective_modules)),
  ADD CONSTRAINT subscription_plan_assignments_limits_ck CHECK (app_private.valid_subscription_limits_for_modules(effective_limits, effective_modules));
--> statement-breakpoint
ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_subscription_limits_ck CHECK (app_private.valid_subscription_limits(subscription_limits));
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.prevent_subscription_catalog_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'subscription catalogue history is append-only';
END $$;
--> statement-breakpoint
CREATE TRIGGER subscription_plan_versions_append_only BEFORE UPDATE OR DELETE ON public.subscription_plan_versions
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_subscription_catalog_changes();
--> statement-breakpoint
CREATE TRIGGER subscription_plan_events_append_only BEFORE UPDATE OR DELETE ON public.subscription_plan_events
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_subscription_catalog_changes();
--> statement-breakpoint
CREATE TRIGGER subscription_plan_assignments_append_only BEFORE UPDATE OR DELETE ON public.subscription_plan_assignments
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_subscription_catalog_changes();
--> statement-breakpoint

-- Extend the existing commercial-column guard so tenant code cannot change plans or limits directly.
CREATE OR REPLACE FUNCTION app_private.guard_subscription_columns() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF (NEW.subscription_starts_on, NEW.subscription_paid_until, NEW.subscription_access, NEW.subscription_access_reason,
      NEW.subscription_access_changed_at, NEW.subscription_plan_version_id, NEW.subscription_limits)
     IS DISTINCT FROM
     (OLD.subscription_starts_on, OLD.subscription_paid_until, OLD.subscription_access, OLD.subscription_access_reason,
      OLD.subscription_access_changed_at, OLD.subscription_plan_version_id, OLD.subscription_limits)
     AND NOT app_private.sync_applying()
     AND NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'subscription access is platform-controlled' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_list_subscription_plans()
RETURNS TABLE (
  plan_id uuid, code text, is_active boolean, created_at timestamptz,
  version_id uuid, version integer, name_fr text, name_en text, name_ar text,
  price_minor bigint, currency text, billing_period_months integer,
  included_modules text[], limits jsonb, version_reason text, version_created_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT p.id, p.code, p.is_active, p.created_at,
           v.id, v.version, v.name_fr, v.name_en, v.name_ar,
           v.price_minor, v.currency, v.billing_period_months,
           v.included_modules, v.limits, v.reason, v.created_at
      FROM public.subscription_plans p
      JOIN LATERAL (
        SELECT pv.* FROM public.subscription_plan_versions pv
         WHERE pv.plan_id = p.id ORDER BY pv.version DESC LIMIT 1
      ) v ON true
     ORDER BY p.is_active DESC, p.created_at, p.code;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_create_subscription_plan(
  p_code text, p_name_fr text, p_name_en text, p_name_ar text,
  p_price_minor bigint, p_currency text, p_billing_period_months integer,
  p_modules text[], p_limits jsonb, p_reason text
) RETURNS TABLE (plan_id uuid, version_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_plan_id uuid;
  v_version_id uuid;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  p_code := lower(trim(p_code)); p_currency := upper(trim(p_currency)); p_reason := trim(p_reason);
  IF p_code !~ '^[a-z][a-z0-9_-]{1,39}$' OR p_price_minor < 0 OR p_currency !~ '^[A-Z]{3}$'
     OR p_billing_period_months NOT BETWEEN 1 AND 36
     OR nullif(trim(p_name_fr), '') IS NULL OR nullif(trim(p_name_en), '') IS NULL OR nullif(trim(p_name_ar), '') IS NULL
     OR length(p_name_fr) > 120 OR length(p_name_en) > 120 OR length(p_name_ar) > 120
     OR nullif(p_reason, '') IS NULL OR length(p_reason) > 1000
     OR NOT app_private.valid_subscription_modules(p_modules)
     OR NOT app_private.valid_subscription_limits_for_modules(p_limits, p_modules) THEN
    RAISE EXCEPTION 'invalid subscription plan';
  END IF;
  INSERT INTO public.subscription_plans (code, created_by_user_id)
  VALUES (p_code, v_actor) RETURNING id INTO v_plan_id;
  INSERT INTO public.subscription_plan_versions (
    plan_id, version, name_fr, name_en, name_ar, price_minor, currency,
    billing_period_months, included_modules, limits, reason, actor_user_id
  ) VALUES (
    v_plan_id, 1, trim(p_name_fr), trim(p_name_en), trim(p_name_ar), p_price_minor, p_currency,
    p_billing_period_months, p_modules, p_limits, p_reason, v_actor
  ) RETURNING id INTO v_version_id;
  INSERT INTO public.subscription_plan_events (plan_id, plan_version_id, action, reason, actor_user_id)
  VALUES (v_plan_id, v_version_id, 'created', p_reason, v_actor);
  RETURN QUERY SELECT v_plan_id, v_version_id;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_add_subscription_plan_version(
  p_plan_id uuid, p_name_fr text, p_name_en text, p_name_ar text,
  p_price_minor bigint, p_currency text, p_billing_period_months integer,
  p_modules text[], p_limits jsonb, p_reason text
) RETURNS TABLE (version_id uuid, version integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_version integer;
  v_version_id uuid;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.subscription_plans WHERE id = p_plan_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  p_currency := upper(trim(p_currency)); p_reason := trim(p_reason);
  IF p_price_minor < 0 OR p_currency !~ '^[A-Z]{3}$' OR p_billing_period_months NOT BETWEEN 1 AND 36
     OR nullif(trim(p_name_fr), '') IS NULL OR nullif(trim(p_name_en), '') IS NULL OR nullif(trim(p_name_ar), '') IS NULL
     OR length(p_name_fr) > 120 OR length(p_name_en) > 120 OR length(p_name_ar) > 120
     OR nullif(p_reason, '') IS NULL OR length(p_reason) > 1000
     OR NOT app_private.valid_subscription_modules(p_modules)
     OR NOT app_private.valid_subscription_limits_for_modules(p_limits, p_modules) THEN
    RAISE EXCEPTION 'invalid subscription plan';
  END IF;
  SELECT coalesce(max(pv.version), 0) + 1 INTO v_version
    FROM public.subscription_plan_versions pv WHERE pv.plan_id = p_plan_id;
  INSERT INTO public.subscription_plan_versions (
    plan_id, version, name_fr, name_en, name_ar, price_minor, currency,
    billing_period_months, included_modules, limits, reason, actor_user_id
  ) VALUES (
    p_plan_id, v_version, trim(p_name_fr), trim(p_name_en), trim(p_name_ar), p_price_minor, p_currency,
    p_billing_period_months, p_modules, p_limits, p_reason, v_actor
  ) RETURNING id INTO v_version_id;
  INSERT INTO public.subscription_plan_events (plan_id, plan_version_id, action, reason, actor_user_id)
  VALUES (p_plan_id, v_version_id, 'versioned', p_reason, v_actor);
  RETURN QUERY SELECT v_version_id, v_version;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_set_subscription_plan_active(
  p_plan_id uuid, p_active boolean, p_reason text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_actor uuid := nullif(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  IF nullif(trim(p_reason), '') IS NULL OR length(p_reason) > 1000 THEN
    RAISE EXCEPTION 'reason required';
  END IF;
  UPDATE public.subscription_plans SET is_active = p_active, updated_at = now()
   WHERE id = p_plan_id AND is_active IS DISTINCT FROM p_active;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.subscription_plan_events (plan_id, action, reason, actor_user_id)
  VALUES (p_plan_id, CASE WHEN p_active THEN 'activated' ELSE 'archived' END, trim(p_reason), v_actor);
  RETURN true;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_assign_subscription_plan(
  p_organization_id uuid, p_plan_version_id uuid, p_limits jsonb, p_reason text
) RETURNS TABLE (organization_id uuid, plan_version_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_modules text[];
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  IF NOT app_private.valid_subscription_limits(p_limits)
     OR nullif(trim(p_reason), '') IS NULL OR length(p_reason) > 1000 THEN
    RAISE EXCEPTION 'invalid subscription plan assignment';
  END IF;
  SELECT v.included_modules INTO v_modules
    FROM public.subscription_plan_versions v
    JOIN public.subscription_plans p ON p.id = v.plan_id
   WHERE v.id = p_plan_version_id AND p.is_active;
  IF NOT FOUND THEN RETURN; END IF;
  IF NOT app_private.valid_subscription_limits_for_modules(p_limits, v_modules) THEN
    RAISE EXCEPTION 'invalid subscription plan assignment';
  END IF;
  PERFORM 1 FROM public.organizations WHERE id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.organizations
     SET subscription_plan_version_id = p_plan_version_id,
         subscription_limits = p_limits,
         enabled_modules = v_modules,
         updated_at = now()
   WHERE id = p_organization_id;
  INSERT INTO public.subscription_plan_assignments (
    clinic_id, plan_version_id, effective_modules, effective_limits, reason, actor_user_id
  ) VALUES (p_organization_id, p_plan_version_id, v_modules, p_limits, trim(p_reason), v_actor);
  RETURN QUERY SELECT p_organization_id, p_plan_version_id;
END $$;
--> statement-breakpoint

-- v3 stays callable during rolling deployments. v4 adds the named plan, limits and matching aggregate usage only.
CREATE OR REPLACE FUNCTION app_private.platform_list_organizations_v4()
RETURNS TABLE (
  id uuid, name text, kind text, status text, owner_name text, owner_email text,
  enabled_modules text[], created_at timestamptz, trial_ends_at timestamptz,
  patients integer, appointments_30d integer, invoices_30d integer, last_activity_at timestamptz,
  activation_prices_reviewed boolean, activation_staff_invited boolean,
  activation_first_appointment boolean, activation_first_invoice boolean,
  activation_patients_imported boolean, timezone text,
  subscription_starts_on date, subscription_paid_until date,
  subscription_access text, subscription_access_reason text, subscription_access_changed_at timestamptz,
  subscription_plan_version_id uuid, subscription_plan_code text,
  subscription_plan_name_fr text, subscription_plan_name_en text, subscription_plan_name_ar text,
  subscription_limits jsonb, staff_count integer, site_count integer, booking_link_count integer
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT v.*, o.subscription_plan_version_id, p.code,
           pv.name_fr, pv.name_en, pv.name_ar, o.subscription_limits,
           (SELECT count(*)::int FROM public.memberships m WHERE m.organization_id = o.id AND m.status = 'active'),
           (SELECT count(*)::int FROM public.branches b WHERE b.organization_id = o.id AND b.is_active),
           (SELECT count(*)::int FROM public.booking_links l WHERE l.organization_id = o.id AND l.is_active)
      FROM app_private.platform_list_organizations_v3() v
      JOIN public.organizations o ON o.id = v.id
      LEFT JOIN public.subscription_plan_versions pv ON pv.id = o.subscription_plan_version_id
      LEFT JOIN public.subscription_plans p ON p.id = pv.plan_id
     ORDER BY v.created_at DESC;
END $$;
--> statement-breakpoint

-- Database backstop for every patient creation path, including bulk import.
CREATE OR REPLACE FUNCTION app_private.check_patient_subscription_limit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE v_org uuid; v_limit integer; v_used integer;
BEGIN
  FOR v_org IN SELECT DISTINCT organization_id FROM new_subscription_rows LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(v_org::text || ':patients', 0));
    SELECT (subscription_limits->>'patients')::int INTO v_limit FROM public.organizations WHERE id = v_org;
    IF v_limit IS NULL THEN CONTINUE; END IF;
    SELECT count(*)::int INTO v_used FROM public.patients WHERE organization_id = v_org;
    IF v_used > v_limit THEN
      RAISE EXCEPTION 'subscription limit reached: patients' USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER patients_subscription_limit AFTER INSERT ON public.patients
  REFERENCING NEW TABLE AS new_subscription_rows FOR EACH STATEMENT
  EXECUTE FUNCTION app_private.check_patient_subscription_limit();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.check_subscription_capacity_row() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE v_key text := TG_ARGV[0]; v_limit integer; v_used integer; v_becomes_active boolean := true;
BEGIN
  IF v_key = 'staff' THEN
    v_becomes_active := NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status <> 'active');
  ELSIF v_key = 'sites' OR v_key = 'bookingLinks' THEN
    v_becomes_active := NEW.is_active AND (TG_OP = 'INSERT' OR NOT OLD.is_active);
  END IF;
  IF NOT v_becomes_active THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.organization_id::text || ':' || v_key, 0));
  SELECT (subscription_limits->>v_key)::int INTO v_limit FROM public.organizations WHERE id = NEW.organization_id;
  IF v_limit IS NULL THEN RETURN NEW; END IF;
  IF v_key = 'staff' THEN
    SELECT count(*)::int INTO v_used FROM public.memberships WHERE organization_id = NEW.organization_id AND status = 'active';
  ELSIF v_key = 'sites' THEN
    SELECT count(*)::int INTO v_used FROM public.branches WHERE organization_id = NEW.organization_id AND is_active;
  ELSE
    SELECT count(*)::int INTO v_used FROM public.booking_links WHERE organization_id = NEW.organization_id AND is_active;
  END IF;
  IF v_used + 1 > v_limit THEN
    RAISE EXCEPTION 'subscription limit reached: %', v_key USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER memberships_subscription_limit BEFORE INSERT OR UPDATE OF status ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION app_private.check_subscription_capacity_row('staff');
--> statement-breakpoint
CREATE TRIGGER branches_subscription_limit BEFORE INSERT OR UPDATE OF is_active ON public.branches
  FOR EACH ROW EXECUTE FUNCTION app_private.check_subscription_capacity_row('sites');
--> statement-breakpoint
CREATE TRIGGER booking_links_subscription_limit BEFORE INSERT OR UPDATE OF is_active ON public.booking_links
  FOR EACH ROW EXECUTE FUNCTION app_private.check_subscription_capacity_row('bookingLinks');
--> statement-breakpoint

REVOKE ALL ON FUNCTION app_private.platform_list_subscription_plans() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_create_subscription_plan(text, text, text, text, bigint, text, integer, text[], jsonb, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_add_subscription_plan_version(uuid, text, text, text, bigint, text, integer, text[], jsonb, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_set_subscription_plan_active(uuid, boolean, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_assign_subscription_plan(uuid, uuid, jsonb, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_list_organizations_v4() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_list_subscription_plans() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_create_subscription_plan(text, text, text, text, bigint, text, integer, text[], jsonb, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_add_subscription_plan_version(uuid, text, text, text, bigint, text, integer, text[], jsonb, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_set_subscription_plan_active(uuid, boolean, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_assign_subscription_plan(uuid, uuid, jsonb, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_list_organizations_v4() TO cabinet_app;
--> statement-breakpoint

-- Keep the central security registries complete. These platform-only tables have no organization_id,
-- so apply_security() does not grant them to cabinet_app; the registries still document their lifecycle.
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
    'subscription_plan_assignments'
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
--> statement-breakpoint
-- apply_security() grants tenant-table privileges again; commercial catalogue tables stay platform-only.
REVOKE ALL ON public.subscription_plans, public.subscription_plan_versions,
  public.subscription_plan_events, public.subscription_plan_assignments FROM cabinet_app;
