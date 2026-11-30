-- A staff member may combine several clinic roles. The legacy memberships.role_id
-- stays as the primary/display role so older application instances keep working
-- during a rolling deployment; effective authorization comes from this join table.
ALTER TABLE public.memberships
  ADD CONSTRAINT memberships_id_org_uq UNIQUE (id, organization_id);
--> statement-breakpoint
ALTER TABLE public.roles
  ADD CONSTRAINT roles_id_org_uq UNIQUE (id, organization_id);
--> statement-breakpoint
CREATE TABLE public.membership_roles (
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  membership_id uuid NOT NULL,
  role_id uuid NOT NULL,
  assigned_by_user_id uuid REFERENCES public.users(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (membership_id, role_id),
  CONSTRAINT membership_roles_membership_org_fk
    FOREIGN KEY (membership_id, organization_id)
    REFERENCES public.memberships(id, organization_id),
  CONSTRAINT membership_roles_role_org_fk
    FOREIGN KEY (role_id, organization_id)
    REFERENCES public.roles(id, organization_id)
);
--> statement-breakpoint
CREATE INDEX membership_roles_org_idx ON public.membership_roles(organization_id);
--> statement-breakpoint
CREATE INDEX membership_roles_role_idx ON public.membership_roles(role_id);
--> statement-breakpoint
INSERT INTO public.membership_roles (organization_id, membership_id, role_id, assigned_by_user_id, assigned_at)
SELECT organization_id, id, role_id, user_id, created_at
  FROM public.memberships
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Keep memberships created by an older app instance or by the invitation
-- SECURITY DEFINER function usable immediately after this migration.
CREATE OR REPLACE FUNCTION app_private.ensure_primary_membership_role() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.membership_roles
    (organization_id, membership_id, role_id, assigned_by_user_id)
  VALUES
    (NEW.organization_id, NEW.id, NEW.role_id,
     nullif(current_setting('app.user_id', true), '')::uuid)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER ensure_primary_membership_role
AFTER INSERT OR UPDATE OF role_id ON public.memberships
FOR EACH ROW EXECUTE FUNCTION app_private.ensure_primary_membership_role();
--> statement-breakpoint
SELECT app_private.apply_security();
