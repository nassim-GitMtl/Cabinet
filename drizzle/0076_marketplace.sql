CREATE TABLE "marketplace_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"listing_id" uuid NOT NULL,
	"action" text NOT NULL,
	"payment_id" uuid,
	"previous_status" text,
	"new_status" text NOT NULL,
	"previous_paid_until" date,
	"new_paid_until" date,
	"reason" text,
	"actor_user_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_events_action_ck" CHECK ("marketplace_events"."action" in ('submitted','created','profile_updated','status_changed','payment_recorded','period_adjusted')),
	CONSTRAINT "marketplace_events_status_ck" CHECK ("marketplace_events"."new_status" in ('pending','active','suspended','archived') and ("marketplace_events"."previous_status" is null or "marketplace_events"."previous_status" in ('pending','active','suspended','archived'))),
	CONSTRAINT "marketplace_events_reason_ck" CHECK ("marketplace_events"."reason" is null or length(trim("marketplace_events"."reason")) between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "marketplace_listings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"category" text NOT NULL,
	"name" text NOT NULL,
	"wilaya" text NOT NULL,
	"locality" text,
	"address" text,
	"phone" text NOT NULL,
	"whatsapp" text,
	"email" text,
	"description" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"verified_at" timestamp with time zone,
	"monthly_fee_minor" bigint DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'DZD' NOT NULL,
	"paid_until" date,
	"submitted_by_organization_id" uuid,
	"submitted_by_user_id" uuid NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_listings_category_ck" CHECK ("marketplace_listings"."category" in ('nurse','pharmacy','resident_doctor','care_assistant','supplier','laboratory','ambulance','equipment_technician','other')),
	CONSTRAINT "marketplace_listings_status_ck" CHECK ("marketplace_listings"."status" in ('pending','active','suspended','archived')),
	CONSTRAINT "marketplace_listings_wilaya_ck" CHECK ("marketplace_listings"."wilaya" ~ '^(0[1-9]|[1-5][0-9]|6[0-9])$'),
	CONSTRAINT "marketplace_listings_fee_ck" CHECK ("marketplace_listings"."monthly_fee_minor" >= 0 and "marketplace_listings"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "marketplace_listings_text_ck" CHECK (
      length(trim("marketplace_listings"."name")) between 2 and 160
      and ("marketplace_listings"."locality" is null or length(trim("marketplace_listings"."locality")) between 2 and 120)
      and length("marketplace_listings"."phone") between 6 and 32
      and ("marketplace_listings"."address" is null or length("marketplace_listings"."address") <= 300)
      and ("marketplace_listings"."whatsapp" is null or length("marketplace_listings"."whatsapp") between 6 and 32)
      and ("marketplace_listings"."email" is null or length("marketplace_listings"."email") <= 200)
      and ("marketplace_listings"."description" is null or length("marketplace_listings"."description") <= 1000)
    )
);
--> statement-breakpoint
CREATE TABLE "marketplace_payments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"listing_id" uuid NOT NULL,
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
	CONSTRAINT "marketplace_payments_amount_ck" CHECK ("marketplace_payments"."amount_minor" > 0 and "marketplace_payments"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "marketplace_payments_period_ck" CHECK ("marketplace_payments"."period_ends_on" >= "marketplace_payments"."period_starts_on"),
	CONSTRAINT "marketplace_payments_text_ck" CHECK (("marketplace_payments"."reference" is null or length("marketplace_payments"."reference") <= 160) and ("marketplace_payments"."note" is null or length("marketplace_payments"."note") <= 1000))
);
--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "wilaya" text;--> statement-breakpoint
ALTER TABLE "marketplace_events" ADD CONSTRAINT "marketplace_events_listing_id_marketplace_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."marketplace_listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_events" ADD CONSTRAINT "marketplace_events_payment_id_marketplace_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."marketplace_payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_events" ADD CONSTRAINT "marketplace_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_submitted_by_organization_id_organizations_id_fk" FOREIGN KEY ("submitted_by_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_submitted_by_user_id_users_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_payments" ADD CONSTRAINT "marketplace_payments_listing_id_marketplace_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."marketplace_listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_payments" ADD CONSTRAINT "marketplace_payments_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "marketplace_events_listing_time_idx" ON "marketplace_events" USING btree ("listing_id","occurred_at");--> statement-breakpoint
CREATE INDEX "marketplace_listings_wilaya_category_idx" ON "marketplace_listings" USING btree ("wilaya","category","status","paid_until");--> statement-breakpoint
CREATE INDEX "marketplace_listings_submitter_idx" ON "marketplace_listings" USING btree ("submitted_by_organization_id","created_at");--> statement-breakpoint
CREATE INDEX "marketplace_payments_listing_date_idx" ON "marketplace_payments" USING btree ("listing_id","received_on");--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_wilaya_ck" CHECK ("branches"."wilaya" is null or "branches"."wilaya" ~ '^(0[1-9]|[1-5][0-9]|6[0-9])$');--> statement-breakpoint

-- Professional directory (docs/ARCHITECTURE.md, "Professional directory"). Platform data: no organization_id, no direct
-- app access. Clinics read and propose through app_private.marketplace_*; only the platform operator verifies, prices,
-- records payments and changes status through app_private.platform_marketplace_*. Nothing is ever deleted.
ALTER TABLE public.marketplace_listings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.marketplace_payments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.marketplace_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.marketplace_listings FROM cabinet_app;
--> statement-breakpoint
REVOKE ALL ON public.marketplace_payments FROM cabinet_app;
--> statement-breakpoint
REVOKE ALL ON public.marketplace_events FROM cabinet_app;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.prevent_marketplace_record_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'marketplace records are never changed or deleted';
END $$;
--> statement-breakpoint
CREATE TRIGGER marketplace_payments_append_only
  BEFORE UPDATE OR DELETE ON public.marketplace_payments
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_marketplace_record_changes();
--> statement-breakpoint
CREATE TRIGGER marketplace_events_append_only
  BEFORE UPDATE OR DELETE ON public.marketplace_events
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_marketplace_record_changes();
--> statement-breakpoint
CREATE TRIGGER marketplace_listings_no_delete
  BEFORE DELETE ON public.marketplace_listings
  FOR EACH ROW EXECUTE FUNCTION app_private.prevent_marketplace_record_changes();
--> statement-breakpoint

-- The caller is an active member of the clinic set by tenantTx (app.org_id / app.user_id).
CREATE OR REPLACE FUNCTION app_private.marketplace_member_check() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF app_private.current_org() IS NULL OR app_private.current_user_id() IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.memberships m
        WHERE m.organization_id = app_private.current_org() AND m.user_id = app_private.current_user_id() AND m.status = 'active'
     ) THEN
    RAISE EXCEPTION 'marketplace access denied' USING ERRCODE = '42501';
  END IF;
END $$;
--> statement-breakpoint

-- Shown = active and paid through today in Algeria. Results never depend on what a member paid beyond that.
CREATE OR REPLACE FUNCTION app_private.marketplace_directory(p_wilaya text, p_category text)
RETURNS TABLE (
  id uuid, category text, name text, wilaya text, locality text, address text,
  phone text, whatsapp text, email text, description text, verified_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app_private.marketplace_member_check();
  RETURN QUERY
    SELECT l.id, l.category, l.name, l.wilaya, l.locality, l.address, l.phone, l.whatsapp, l.email, l.description, l.verified_at
      FROM public.marketplace_listings l
     WHERE l.status = 'active' AND l.paid_until >= (now() AT TIME ZONE 'Africa/Algiers')::date
       AND (p_wilaya IS NULL OR l.wilaya = p_wilaya)
       AND (p_category IS NULL OR l.category = p_category)
     ORDER BY l.wilaya, lower(l.name), l.id
     LIMIT 500;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.marketplace_directory_counts()
RETURNS TABLE (wilaya text, category text, listings integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app_private.marketplace_member_check();
  RETURN QUERY
    SELECT l.wilaya, l.category, count(*)::integer
      FROM public.marketplace_listings l
     WHERE l.status = 'active' AND l.paid_until >= (now() AT TIME ZONE 'Africa/Algiers')::date
     GROUP BY l.wilaya, l.category;
END $$;
--> statement-breakpoint

-- A clinic proposes a professional; it stays hidden until the operator verifies it and a paid period covers today.
-- Outcomes: submitted, duplicate (same phone and category already listed or proposed), limit (20 waiting per clinic).
CREATE OR REPLACE FUNCTION app_private.marketplace_submit(
  p_category text, p_name text, p_wilaya text, p_locality text, p_address text,
  p_phone text, p_whatsapp text, p_email text, p_description text
)
RETURNS TABLE (listing_id uuid, outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_org uuid := app_private.current_org();
  v_user uuid := app_private.current_user_id();
  v_existing uuid;
  v_id uuid;
BEGIN
  PERFORM app_private.marketplace_member_check();
  -- One proposal at a time per clinic, so the waiting-list limit holds under concurrent submissions.
  PERFORM pg_advisory_xact_lock(hashtextextended('marketplace_submit:' || v_org::text, 0));
  SELECT l.id INTO v_existing FROM public.marketplace_listings l
   WHERE l.phone = p_phone AND l.category = p_category AND l.status <> 'archived' LIMIT 1;
  IF FOUND THEN RETURN QUERY SELECT v_existing, 'duplicate'::text; RETURN; END IF;
  IF (SELECT count(*) FROM public.marketplace_listings l
       WHERE l.submitted_by_organization_id = v_org AND l.status = 'pending') >= 20 THEN
    RETURN QUERY SELECT NULL::uuid, 'limit'::text; RETURN;
  END IF;

  INSERT INTO public.marketplace_listings (
    category, name, wilaya, locality, address, phone, whatsapp, email, description,
    status, submitted_by_organization_id, submitted_by_user_id, updated_by_user_id
  ) VALUES (
    p_category, trim(p_name), p_wilaya, nullif(trim(p_locality), ''), nullif(trim(p_address), ''), p_phone,
    nullif(trim(p_whatsapp), ''), nullif(trim(p_email), ''), nullif(trim(p_description), ''),
    'pending', v_org, v_user, v_user
  ) RETURNING id INTO v_id;
  INSERT INTO public.marketplace_events (listing_id, action, new_status, actor_user_id)
  VALUES (v_id, 'submitted', 'pending', v_user);
  RETURN QUERY SELECT v_id, 'submitted'::text;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.marketplace_own_submissions()
RETURNS TABLE (
  id uuid, category text, name text, wilaya text, locality text, phone text,
  status text, visible boolean, created_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app_private.marketplace_member_check();
  RETURN QUERY
    SELECT l.id, l.category, l.name, l.wilaya, l.locality, l.phone, l.status,
           (l.status = 'active' AND coalesce(l.paid_until >= (now() AT TIME ZONE 'Africa/Algiers')::date, false)),
           l.created_at
      FROM public.marketplace_listings l
     WHERE l.submitted_by_organization_id = app_private.current_org()
     ORDER BY l.created_at DESC
     LIMIT 100;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_marketplace_listings()
RETURNS TABLE (
  id uuid, category text, name text, wilaya text, locality text, address text,
  phone text, whatsapp text, email text, description text, status text,
  verified_at timestamptz, monthly_fee_minor bigint, currency text, paid_until date,
  submitted_by_clinic text, created_at timestamptz, updated_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT l.id, l.category, l.name, l.wilaya, l.locality, l.address, l.phone, l.whatsapp, l.email, l.description,
           l.status, l.verified_at, l.monthly_fee_minor, l.currency, l.paid_until,
           o.name, l.created_at, l.updated_at
      FROM public.marketplace_listings l
      LEFT JOIN public.organizations o ON o.id = l.submitted_by_organization_id
     ORDER BY (l.status = 'pending') DESC, l.wilaya, lower(l.name), l.id;
END $$;
--> statement-breakpoint

-- Creates (p_listing_id null: verified and active straight away) or edits a listing's profile and monthly fee.
CREATE OR REPLACE FUNCTION app_private.platform_marketplace_save(
  p_listing_id uuid, p_category text, p_name text, p_wilaya text, p_locality text, p_address text,
  p_phone text, p_whatsapp text, p_email text, p_description text, p_monthly_fee_minor bigint, p_currency text
)
RETURNS TABLE (listing_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := app_private.current_user_id();
  v_row public.marketplace_listings%ROWTYPE;
  v_id uuid;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  IF p_listing_id IS NULL THEN
    INSERT INTO public.marketplace_listings (
      category, name, wilaya, locality, address, phone, whatsapp, email, description,
      status, verified_at, monthly_fee_minor, currency, submitted_by_user_id, updated_by_user_id
    ) VALUES (
      p_category, trim(p_name), p_wilaya, nullif(trim(p_locality), ''), nullif(trim(p_address), ''), p_phone,
      nullif(trim(p_whatsapp), ''), nullif(trim(p_email), ''), nullif(trim(p_description), ''),
      'active', now(), p_monthly_fee_minor, p_currency, v_actor, v_actor
    ) RETURNING id INTO v_id;
    INSERT INTO public.marketplace_events (listing_id, action, new_status, actor_user_id)
    VALUES (v_id, 'created', 'active', v_actor);
    RETURN QUERY SELECT v_id;
    RETURN;
  END IF;

  SELECT * INTO v_row FROM public.marketplace_listings l WHERE l.id = p_listing_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.marketplace_listings
     SET category = p_category, name = trim(p_name), wilaya = p_wilaya, locality = nullif(trim(p_locality), ''),
         address = nullif(trim(p_address), ''), phone = p_phone, whatsapp = nullif(trim(p_whatsapp), ''),
         email = nullif(trim(p_email), ''), description = nullif(trim(p_description), ''),
         monthly_fee_minor = p_monthly_fee_minor, currency = p_currency,
         updated_by_user_id = v_actor, updated_at = now()
   WHERE id = p_listing_id;
  INSERT INTO public.marketplace_events (listing_id, action, previous_status, new_status, previous_paid_until, new_paid_until, actor_user_id)
  VALUES (p_listing_id, 'profile_updated', v_row.status, v_row.status, v_row.paid_until, v_row.paid_until, v_actor);
  RETURN QUERY SELECT p_listing_id;
END $$;
--> statement-breakpoint

-- active = verified (first time sets verified_at); suspended or archived hide the listing and need a reason.
CREATE OR REPLACE FUNCTION app_private.platform_marketplace_set_status(p_listing_id uuid, p_status text, p_reason text)
RETURNS TABLE (listing_id uuid, status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := app_private.current_user_id();
  v_row public.marketplace_listings%ROWTYPE;
  v_reason text := nullif(trim(p_reason), '');
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('active', 'suspended', 'archived')
     OR (p_status <> 'active' AND v_reason IS NULL) OR length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'invalid marketplace status';
  END IF;
  SELECT * INTO v_row FROM public.marketplace_listings l WHERE l.id = p_listing_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF v_row.status = p_status THEN RETURN QUERY SELECT p_listing_id, p_status; RETURN; END IF;

  UPDATE public.marketplace_listings
     SET status = p_status, verified_at = CASE WHEN p_status = 'active' THEN coalesce(verified_at, now()) ELSE verified_at END,
         updated_by_user_id = v_actor, updated_at = now()
   WHERE id = p_listing_id;
  INSERT INTO public.marketplace_events (listing_id, action, previous_status, new_status, previous_paid_until, new_paid_until, reason, actor_user_id)
  VALUES (p_listing_id, 'status_changed', v_row.status, p_status, v_row.paid_until, v_row.paid_until, v_reason, v_actor);
  RETURN QUERY SELECT p_listing_id, p_status;
END $$;
--> statement-breakpoint

-- Immutable receipt; the listing is shown through p_paid_until (it never changes the status).
CREATE OR REPLACE FUNCTION app_private.platform_marketplace_record_payment(
  p_listing_id uuid, p_amount_minor bigint, p_currency text, p_method text,
  p_reference text, p_received_on date, p_starts_on date, p_paid_until date, p_note text
)
RETURNS TABLE (payment_id uuid, paid_until date)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := app_private.current_user_id();
  v_row public.marketplace_listings%ROWTYPE;
  v_payment_id uuid;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  IF p_amount_minor <= 0 OR p_currency !~ '^[A-Z]{3}$'
     OR p_method NOT IN ('ccp', 'baridimob', 'bank_transfer', 'cash', 'other')
     OR p_received_on IS NULL OR p_starts_on IS NULL OR p_paid_until IS NULL OR p_paid_until < p_starts_on THEN
    RAISE EXCEPTION 'invalid marketplace payment';
  END IF;
  SELECT * INTO v_row FROM public.marketplace_listings l WHERE l.id = p_listing_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO public.marketplace_payments (
    listing_id, amount_minor, currency, method, reference, received_on, period_starts_on, period_ends_on, note, actor_user_id
  ) VALUES (
    p_listing_id, p_amount_minor, p_currency, p_method::public.subscription_payment_method, nullif(trim(p_reference), ''),
    p_received_on, p_starts_on, p_paid_until, nullif(trim(p_note), ''), v_actor
  ) RETURNING id INTO v_payment_id;
  UPDATE public.marketplace_listings
     SET paid_until = p_paid_until, updated_by_user_id = v_actor, updated_at = now()
   WHERE id = p_listing_id;
  INSERT INTO public.marketplace_events (
    listing_id, action, payment_id, previous_status, new_status, previous_paid_until, new_paid_until, actor_user_id
  ) VALUES (
    p_listing_id, 'payment_recorded', v_payment_id, v_row.status, v_row.status, v_row.paid_until, p_paid_until, v_actor
  );
  RETURN QUERY SELECT v_payment_id, p_paid_until;
END $$;
--> statement-breakpoint

-- Corrects the paid date without inventing a receipt (a free month, a mistake); null ends visibility now.
CREATE OR REPLACE FUNCTION app_private.platform_marketplace_adjust_period(p_listing_id uuid, p_paid_until date, p_reason text)
RETURNS TABLE (listing_id uuid, paid_until date)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_actor uuid := app_private.current_user_id();
  v_row public.marketplace_listings%ROWTYPE;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  IF nullif(trim(p_reason), '') IS NULL OR length(p_reason) > 1000 THEN
    RAISE EXCEPTION 'invalid marketplace period';
  END IF;
  SELECT * INTO v_row FROM public.marketplace_listings l WHERE l.id = p_listing_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.marketplace_listings
     SET paid_until = p_paid_until, updated_by_user_id = v_actor, updated_at = now()
   WHERE id = p_listing_id;
  INSERT INTO public.marketplace_events (listing_id, action, previous_status, new_status, previous_paid_until, new_paid_until, reason, actor_user_id)
  VALUES (p_listing_id, 'period_adjusted', v_row.status, v_row.status, v_row.paid_until, p_paid_until, trim(p_reason), v_actor);
  RETURN QUERY SELECT p_listing_id, p_paid_until;
END $$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_private.platform_marketplace_history(p_listing_id uuid)
RETURNS TABLE (
  id uuid, action text, payment_id uuid, previous_status text, new_status text,
  previous_paid_until date, new_paid_until date, reason text, actor_name text, occurred_at timestamptz,
  amount_minor bigint, currency text, method text, reference text, received_on date
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT e.id, e.action, e.payment_id, e.previous_status, e.new_status,
           e.previous_paid_until, e.new_paid_until, e.reason, u.full_name, e.occurred_at,
           p.amount_minor, p.currency, p.method::text, p.reference, p.received_on
      FROM public.marketplace_events e
      JOIN public.users u ON u.id = e.actor_user_id
      LEFT JOIN public.marketplace_payments p ON p.id = e.payment_id
     WHERE e.listing_id = p_listing_id
     ORDER BY e.occurred_at DESC, e.id DESC
     LIMIT 200;
END $$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app_private.marketplace_member_check() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.marketplace_directory(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.marketplace_directory_counts() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.marketplace_submit(text, text, text, text, text, text, text, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.marketplace_own_submissions() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_marketplace_listings() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_marketplace_save(uuid, text, text, text, text, text, text, text, text, text, bigint, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_marketplace_set_status(uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_marketplace_record_payment(uuid, bigint, text, text, text, date, date, date, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_marketplace_adjust_period(uuid, date, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_marketplace_history(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.marketplace_member_check() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.marketplace_directory(text, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.marketplace_directory_counts() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.marketplace_submit(text, text, text, text, text, text, text, text, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.marketplace_own_submissions() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_marketplace_listings() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_marketplace_save(uuid, text, text, text, text, text, text, text, text, text, bigint, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_marketplace_set_status(uuid, text, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_marketplace_record_payment(uuid, bigint, text, text, text, date, date, date, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_marketplace_adjust_period(uuid, date, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_marketplace_history(uuid) TO cabinet_app;
--> statement-breakpoint

-- Existing roles get the directory as new clinics do (src/server/authz/permissions.ts): owners, clinical roles and
-- reception can read it (custom roles too when they work the agenda); owners and built-in reception can propose.
-- Additive only.
UPDATE public.roles SET permissions = permissions || ARRAY['marketplace.read']::text[]
 WHERE (key = 'owner' OR 'clinical.read' = ANY(permissions) OR (is_system AND key = 'receptionist')
        OR (NOT is_system AND 'appointment.read' = ANY(permissions)))
   AND NOT ('marketplace.read' = ANY(permissions));
--> statement-breakpoint
UPDATE public.roles SET permissions = permissions || ARRAY['marketplace.manage']::text[]
 WHERE (key = 'owner' OR (is_system AND key = 'receptionist')) AND NOT ('marketplace.manage' = ANY(permissions));
--> statement-breakpoint
SELECT app_private.apply_security();
