-- Specialty tables keep tenant isolation and also refuse clinics where their module is not active (docs/SPECIALTIES.md).
-- The specialty check is wrapped in a sub-select so PostgreSQL evaluates it once per query, not once per row.
-- Keep the complete bespoke-policy registry: future apply_security() calls must not replace this policy
-- with the generic organization-only policy.
CREATE OR REPLACE FUNCTION app_private.custom_policy_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['memberships', 'audit_events', 'shared_access_events', 'odontogram_findings']::text[] $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.current_org_has_specialty(p_specialty text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organizations o
     WHERE o.id = app_private.current_org()
       AND p_specialty = ANY(o.practice_specialties)
  ) $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.current_org_has_specialty(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.current_org_has_specialty(text) TO cabinet_app;
--> statement-breakpoint
SELECT app_private.apply_security();
--> statement-breakpoint
ALTER TABLE public.odontogram_findings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON public.odontogram_findings;
--> statement-breakpoint
DROP POLICY IF EXISTS dentistry_scope ON public.odontogram_findings;
--> statement-breakpoint
CREATE POLICY dentistry_scope ON public.odontogram_findings
  USING (
    organization_id = app_private.current_org()
    AND (SELECT app_private.current_org_has_specialty('dentistry'))
  )
  WITH CHECK (
    organization_id = app_private.current_org()
    AND (SELECT app_private.current_org_has_specialty('dentistry'))
  );
--> statement-breakpoint
REVOKE ALL ON public.odontogram_findings FROM cabinet_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.odontogram_findings TO cabinet_app;
