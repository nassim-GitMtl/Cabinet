-- Conversion funnel for the platform console: counts only, never names, patients or clinical content.
-- Cohort = the month (Africa/Algiers) a trial request arrived, grouped by its acquisition source. Clinics created without
-- a request are their own "direct" cohort, by creation month; the operator's own clinics are left out.
-- Active = staff work recorded on at least p_active_days different days (sign-ins and other auth.* events not counted).
-- Paying = the clinic is no longer on trial.
CREATE OR REPLACE FUNCTION app_private.platform_conversion_funnel(p_months integer, p_active_days integer)
RETURNS TABLE (month text, source text, requests integer, clinics_created integer, clinics_active integer, clinics_paying integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_from timestamptz;
BEGIN
  IF NOT app_private.is_platform_operator() THEN RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501'; END IF;
  IF p_months IS NULL OR p_months < 1 OR p_months > 36 OR p_active_days IS NULL OR p_active_days < 1 OR p_active_days > 60 THEN
    RAISE EXCEPTION 'invalid funnel window' USING ERRCODE = '22023';
  END IF;
  v_from := (date_trunc('month', now() AT TIME ZONE 'Africa/Algiers') - make_interval(months => p_months - 1)) AT TIME ZONE 'Africa/Algiers';
  RETURN QUERY
    WITH cohort AS (
      SELECT to_char(r.created_at AT TIME ZONE 'Africa/Algiers', 'YYYY-MM') AS month,
             coalesce(r.source, 'unknown') AS source, 1 AS is_request, r.converted_organization_id AS org
        FROM public.trial_requests r
       WHERE r.created_at >= v_from
      UNION ALL
      SELECT to_char(o.created_at AT TIME ZONE 'Africa/Algiers', 'YYYY-MM'), 'direct', 0, o.id
        FROM public.organizations o
       WHERE o.created_at >= v_from
         AND NOT EXISTS (SELECT 1 FROM public.trial_requests r WHERE r.converted_organization_id = o.id)
         AND NOT EXISTS (
           SELECT 1 FROM public.memberships m JOIN public.users u ON u.id = m.user_id
            WHERE m.organization_id = o.id AND u.platform_role = 'operator')
    ), facts AS (
      SELECT c.month, c.source, c.is_request, c.org,
             c.org IS NOT NULL AND o.trial_ends_at IS NULL AS paying,
             c.org IS NOT NULL AND (
               SELECT count(DISTINCT (e.occurred_at AT TIME ZONE 'Africa/Algiers')::date)
                 FROM public.audit_events e
                WHERE e.organization_id = c.org AND e.actor_type = 'staff' AND e.action NOT LIKE 'auth.%'
             ) >= p_active_days AS active
        FROM cohort c
        LEFT JOIN public.organizations o ON o.id = c.org
    )
    SELECT f.month, f.source, sum(f.is_request)::int, count(f.org)::int,
           count(*) FILTER (WHERE f.active)::int, count(*) FILTER (WHERE f.paying)::int
      FROM facts f
     GROUP BY f.month, f.source
     ORDER BY f.month, f.source;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_conversion_funnel(integer, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_conversion_funnel(integer, integer) TO cabinet_app;
--> statement-breakpoint
SELECT app_private.apply_security();
