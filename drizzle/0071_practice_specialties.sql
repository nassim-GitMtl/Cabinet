-- Specialty platform, slice 1 (docs/SPECIALTIES.md): a clinic practises one or more specialties. Existing clinics and
-- trial requests keep dentistry, so dental clinics behave exactly as before. Adding columns only: backward compatible.
ALTER TABLE "organizations" ADD COLUMN "practice_specialties" text[] DEFAULT '{dentistry}'::text[] NOT NULL;
--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_practice_specialties_ck" CHECK (cardinality("organizations"."practice_specialties") between 1 and 14 and "organizations"."practice_specialties" <@ ARRAY['dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other']::text[]);
--> statement-breakpoint
ALTER TABLE "trial_requests" ADD COLUMN "practice_specialties" text[] DEFAULT '{dentistry}'::text[] NOT NULL;
--> statement-breakpoint
ALTER TABLE "trial_requests" ADD CONSTRAINT "trial_requests_practice_specialties_ck" CHECK (cardinality("trial_requests"."practice_specialties") between 1 and 14 and "trial_requests"."practice_specialties" <@ ARRAY['dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other']::text[]);
--> statement-breakpoint
-- Public trial form with the specialties practised. v2 stays for code deployed before this migration.
CREATE OR REPLACE FUNCTION app_private.submit_trial_request_v3(
  p_clinic_name text, p_contact_name text, p_phone text, p_email text, p_city text, p_practitioners integer, p_message text, p_locale text,
  p_source text, p_source_detail text, p_referral_code text, p_practice_specialties text[]
) RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.trial_requests (clinic_name, contact_name, phone, email, city, practitioners, message, locale,
                                     source, source_detail, referred_by_organization_id, practice_specialties)
  VALUES (trim(p_clinic_name), trim(p_contact_name), trim(p_phone), lower(trim(p_email)), nullif(trim(p_city), ''), p_practitioners,
          nullif(trim(p_message), ''), CASE WHEN p_locale IN ('fr', 'en', 'ar') THEN p_locale ELSE 'fr' END,
          nullif(trim(p_source), ''), nullif(trim(p_source_detail), ''),
          (SELECT rc.referrer_organization_id FROM public.referral_codes rc WHERE rc.code = upper(trim(p_referral_code))),
          coalesce(nullif(p_practice_specialties, '{}'::text[]), '{dentistry}'::text[]))
  RETURNING id $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.platform_list_trial_requests_v3()
RETURNS TABLE (id uuid, clinic_name text, contact_name text, phone text, email text, city text, practitioners integer,
               message text, locale text, status text, converted_organization_id uuid, created_at timestamptz,
               source text, source_detail text, referred_by_organization_id uuid, referred_by_name text,
               practice_specialties text[])
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT v.*, r.practice_specialties
                 FROM app_private.platform_list_trial_requests_v2() v
                 JOIN public.trial_requests r ON r.id = v.id;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.platform_list_organizations_v5()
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
  subscription_limits jsonb, staff_count integer, site_count integer, booking_link_count integer,
  practice_specialties text[]
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT v.*, o.practice_specialties
                 FROM app_private.platform_list_organizations_v4() v
                 JOIN public.organizations o ON o.id = v.id
                ORDER BY v.created_at DESC;
END $$;
--> statement-breakpoint
-- Operator only: which specialties a clinic practises (a specialty may become a paid module, so not a clinic setting).
CREATE OR REPLACE FUNCTION app_private.platform_set_practice_specialties(p_organization_id uuid, p_specialties text[]) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501'; END IF;
  UPDATE public.organizations SET practice_specialties = p_specialties, updated_at = now() WHERE organizations.id = p_organization_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN p_organization_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.submit_trial_request_v3(text, text, text, text, text, integer, text, text, text, text, text, text[]) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_list_trial_requests_v3() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_list_organizations_v5() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_set_practice_specialties(uuid, text[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.submit_trial_request_v3(text, text, text, text, text, integer, text, text, text, text, text, text[]) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_list_trial_requests_v3() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_list_organizations_v5() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_set_practice_specialties(uuid, text[]) TO cabinet_app;
--> statement-breakpoint
SELECT app_private.apply_security();
