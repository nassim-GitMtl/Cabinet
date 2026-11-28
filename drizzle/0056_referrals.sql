CREATE TABLE "referral_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"referrer_organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_codes_code_valid" CHECK ("referral_codes"."code" ~ '^[A-Z0-9]{8}$')
);
--> statement-breakpoint
CREATE TABLE "referral_rewards" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"referrer_organization_id" uuid NOT NULL,
	"referred_organization_id" uuid NOT NULL,
	"days" integer NOT NULL,
	"applied_as" text NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_rewards_days_valid" CHECK ("referral_rewards"."days" between 1 and 120),
	CONSTRAINT "referral_rewards_applied_valid" CHECK ("referral_rewards"."applied_as" in ('trial_extension', 'credit')),
	CONSTRAINT "referral_rewards_not_self" CHECK ("referral_rewards"."referrer_organization_id" <> "referral_rewards"."referred_organization_id")
);
--> statement-breakpoint
ALTER TABLE "trial_requests" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "trial_requests" ADD COLUMN "source_detail" text;--> statement-breakpoint
ALTER TABLE "trial_requests" ADD COLUMN "referred_by_organization_id" uuid;--> statement-breakpoint
ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_referrer_organization_id_organizations_id_fk" FOREIGN KEY ("referrer_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_rewards" ADD CONSTRAINT "referral_rewards_referrer_organization_id_organizations_id_fk" FOREIGN KEY ("referrer_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_rewards" ADD CONSTRAINT "referral_rewards_referred_organization_id_organizations_id_fk" FOREIGN KEY ("referred_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_rewards" ADD CONSTRAINT "referral_rewards_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "referral_codes_referrer_uq" ON "referral_codes" USING btree ("referrer_organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_rewards_referred_uq" ON "referral_rewards" USING btree ("referred_organization_id");--> statement-breakpoint
CREATE INDEX "referral_rewards_referrer_idx" ON "referral_rewards" USING btree ("referrer_organization_id");--> statement-breakpoint
ALTER TABLE "trial_requests" ADD CONSTRAINT "trial_requests_referred_by_organization_id_organizations_id_fk" FOREIGN KEY ("referred_by_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trial_requests" ADD CONSTRAINT "trial_requests_source_valid" CHECK (("trial_requests"."source" is null or "trial_requests"."source" in ('colleague', 'facebook', 'instagram', 'supplier', 'event', 'search', 'visit', 'other'))
        and ("trial_requests"."source_detail" is null or length("trial_requests"."source_detail") <= 120));--> statement-breakpoint
-- Platform data: no clinic reads these tables directly; only the functions below.
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.referral_rewards ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.referral_codes FROM cabinet_app;
--> statement-breakpoint
REVOKE ALL ON public.referral_rewards FROM cabinet_app;
--> statement-breakpoint
-- Public form, with "how did you hear about us?" and the referral code. v1 stays for instances still running during a deploy.
CREATE OR REPLACE FUNCTION app_private.submit_trial_request_v2(
  p_clinic_name text, p_contact_name text, p_phone text, p_email text, p_city text, p_practitioners integer, p_message text, p_locale text,
  p_source text, p_source_detail text, p_referral_code text
) RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.trial_requests (clinic_name, contact_name, phone, email, city, practitioners, message, locale,
                                     source, source_detail, referred_by_organization_id)
  VALUES (trim(p_clinic_name), trim(p_contact_name), trim(p_phone), lower(trim(p_email)), nullif(trim(p_city), ''), p_practitioners,
          nullif(trim(p_message), ''), CASE WHEN p_locale IN ('fr', 'en', 'ar') THEN p_locale ELSE 'fr' END,
          nullif(trim(p_source), ''), nullif(trim(p_source_detail), ''),
          (SELECT rc.referrer_organization_id FROM public.referral_codes rc WHERE rc.code = upper(trim(p_referral_code))))
  RETURNING id $$;
--> statement-breakpoint
-- The current clinic's referral code (created on first use) and what it brought. Counts only: never which clinics.
CREATE OR REPLACE FUNCTION app_private.clinic_referral_summary()
RETURNS TABLE (code text, requests integer, joined integer, reward_days_applied integer, reward_days_credit integer)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_org uuid := nullif(current_setting('app.org_id', true), '')::uuid;
  v_code text;
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION 'clinic context required' USING ERRCODE = '42501'; END IF;
  SELECT rc.code INTO v_code FROM public.referral_codes rc WHERE rc.referrer_organization_id = v_org;
  FOR attempt IN 1..5 LOOP
    EXIT WHEN v_code IS NOT NULL;
    BEGIN
      INSERT INTO public.referral_codes (code, referrer_organization_id)
      VALUES (upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)), v_org)
      RETURNING referral_codes.code INTO v_code;
    EXCEPTION WHEN unique_violation THEN
      -- Same code drawn twice, or a concurrent first visit created this clinic's code: read it and retry if needed.
      SELECT rc.code INTO v_code FROM public.referral_codes rc WHERE rc.referrer_organization_id = v_org;
    END;
  END LOOP;
  IF v_code IS NULL THEN RAISE EXCEPTION 'referral code unavailable'; END IF;
  RETURN QUERY SELECT v_code,
    (SELECT count(*)::int FROM public.trial_requests r WHERE r.referred_by_organization_id = v_org),
    (SELECT count(*)::int FROM public.trial_requests r WHERE r.referred_by_organization_id = v_org AND r.converted_organization_id IS NOT NULL),
    (SELECT coalesce(sum(w.days), 0)::int FROM public.referral_rewards w WHERE w.referrer_organization_id = v_org AND w.applied_as = 'trial_extension'),
    (SELECT coalesce(sum(w.days), 0)::int FROM public.referral_rewards w WHERE w.referrer_organization_id = v_org AND w.applied_as = 'credit');
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.platform_list_trial_requests_v2()
RETURNS TABLE (id uuid, clinic_name text, contact_name text, phone text, email text, city text, practitioners integer,
               message text, locale text, status text, converted_organization_id uuid, created_at timestamptz,
               source text, source_detail text, referred_by_organization_id uuid, referred_by_name text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT r.id, r.clinic_name, r.contact_name, r.phone, r.email, r.city, r.practitioners, r.message, r.locale,
                      r.status, r.converted_organization_id, r.created_at, r.source, r.source_detail,
                      r.referred_by_organization_id, o.name
                 FROM public.trial_requests r
                 LEFT JOIN public.organizations o ON o.id = r.referred_by_organization_id
                ORDER BY (r.status = 'new') DESC, r.created_at DESC LIMIT 200;
END $$;
--> statement-breakpoint
-- Who brought whom: one row per request that came through a referral link, with the reward given for the clinic it became.
CREATE OR REPLACE FUNCTION app_private.platform_list_referrals()
RETURNS TABLE (request_id uuid, request_status text, referrer_organization_id uuid, referrer_name text,
               referred_organization_id uuid, reward_days integer, reward_applied_as text, rewarded_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT r.id, r.status, r.referred_by_organization_id, o.name, r.converted_organization_id, w.days, w.applied_as, w.created_at
                 FROM public.trial_requests r
                 JOIN public.organizations o ON o.id = r.referred_by_organization_id
                 LEFT JOIN public.referral_rewards w ON w.referred_organization_id = r.converted_organization_id
                ORDER BY r.created_at DESC;
END $$;
--> statement-breakpoint
-- Rewards the clinic that referred p_referred, once: days added to its trial (reopening it if over), or a credit for its
-- next renewal when it already pays. Returns how it was applied.
CREATE OR REPLACE FUNCTION app_private.platform_record_referral_reward(p_referred uuid, p_referrer uuid, p_days integer)
RETURNS TABLE (applied_as text, trial_ends_at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_end timestamptz;
  v_applied text;
BEGIN
  IF NOT app_private.is_platform_operator() THEN RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.trial_requests r WHERE r.converted_organization_id = p_referred AND r.referred_by_organization_id = p_referrer) THEN
    RAISE EXCEPTION 'referral not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT o.trial_ends_at INTO v_end FROM public.organizations o WHERE o.id = p_referrer FOR UPDATE;
  IF v_end IS NULL THEN
    v_applied := 'credit';
  ELSE
    v_applied := 'trial_extension';
    v_end := greatest(now(), v_end) + make_interval(days => p_days);
    UPDATE public.organizations SET trial_ends_at = v_end, updated_at = now() WHERE id = p_referrer;
  END IF;
  INSERT INTO public.referral_rewards (referrer_organization_id, referred_organization_id, days, applied_as, created_by_user_id)
  VALUES (p_referrer, p_referred, p_days, v_applied, nullif(current_setting('app.user_id', true), '')::uuid);
  RETURN QUERY SELECT v_applied, v_end;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.submit_trial_request_v2(text, text, text, text, text, integer, text, text, text, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.clinic_referral_summary() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_list_trial_requests_v2() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_list_referrals() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_record_referral_reward(uuid, uuid, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.submit_trial_request_v2(text, text, text, text, text, integer, text, text, text, text, text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.clinic_referral_summary() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_list_trial_requests_v2() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_list_referrals() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_record_referral_reward(uuid, uuid, integer) TO cabinet_app;
--> statement-breakpoint
SELECT app_private.apply_security();
