-- Keep platform_list_organizations() for old application instances during a rolling deploy.
-- v2 adds only aggregate activation facts; it never returns patient, appointment or invoice content.
CREATE OR REPLACE FUNCTION app_private.platform_list_organizations_v2()
RETURNS TABLE (
  id uuid, name text, kind text, status text, owner_name text, owner_email text,
  enabled_modules text[], created_at timestamptz, trial_ends_at timestamptz,
  patients integer, appointments_30d integer, invoices_30d integer, last_activity_at timestamptz,
  activation_prices_reviewed boolean, activation_staff_invited boolean,
  activation_first_appointment boolean, activation_first_invoice boolean,
  activation_patients_imported boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT o.id, o.name, o.kind::text, o.status::text, u.full_name, u.email,
           o.enabled_modules, o.created_at, o.trial_ends_at,
           (SELECT count(*)::int FROM public.patients p WHERE p.organization_id = o.id),
           (SELECT count(*)::int FROM public.appointments a WHERE a.organization_id = o.id AND a.created_at > now() - interval '30 days'),
           (SELECT count(*)::int FROM public.invoices i WHERE i.organization_id = o.id AND i.status = 'issued' AND i.issued_at > now() - interval '30 days'),
           (SELECT max(e.occurred_at) FROM public.audit_events e WHERE e.organization_id = o.id AND e.actor_type = 'staff'),
           EXISTS (SELECT 1 FROM public.services s WHERE s.organization_id = o.id AND s.is_active)
             AND NOT EXISTS (SELECT 1 FROM public.services s WHERE s.organization_id = o.id AND s.is_active AND s.is_demo_price),
           EXISTS (SELECT 1 FROM public.staff_invitations si WHERE si.organization_id = o.id)
             OR (SELECT count(*) FROM public.memberships mm WHERE mm.organization_id = o.id AND mm.status = 'active') > 1,
           EXISTS (SELECT 1 FROM public.appointments aa WHERE aa.organization_id = o.id),
           EXISTS (SELECT 1 FROM public.invoices ii WHERE ii.organization_id = o.id AND ii.status = 'issued'),
           EXISTS (SELECT 1 FROM public.patient_imports pi WHERE pi.organization_id = o.id AND pi.imported_count > 0)
      FROM public.organizations o
      LEFT JOIN public.roles r ON r.organization_id = o.id AND r.key = 'owner'
      LEFT JOIN public.memberships m ON m.organization_id = o.id AND m.role_id = r.id AND m.status = 'active'
      LEFT JOIN public.users u ON u.id = m.user_id
     ORDER BY o.created_at DESC;
END $$;

REVOKE ALL ON FUNCTION app_private.platform_list_organizations_v2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.platform_list_organizations_v2() TO cabinet_app;
