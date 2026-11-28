CREATE TABLE "trial_extension_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"requested_by_user_id" uuid NOT NULL,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by_user_id" uuid,
	"extension_days" integer,
	CONSTRAINT "trial_extension_requests_status_valid" CHECK ("trial_extension_requests"."status" in ('pending', 'approved', 'declined')),
	CONSTRAINT "trial_extension_requests_note_valid" CHECK ("trial_extension_requests"."note" is null or length("trial_extension_requests"."note") <= 1000),
	CONSTRAINT "trial_extension_requests_decision_valid" CHECK (("trial_extension_requests"."status" = 'pending' and "trial_extension_requests"."decided_at" is null and "trial_extension_requests"."decided_by_user_id" is null and "trial_extension_requests"."extension_days" is null)
        or ("trial_extension_requests"."status" = 'approved' and "trial_extension_requests"."decided_at" is not null and "trial_extension_requests"."decided_by_user_id" is not null and "trial_extension_requests"."extension_days" between 1 and 120)
        or ("trial_extension_requests"."status" = 'declined' and "trial_extension_requests"."decided_at" is not null and "trial_extension_requests"."decided_by_user_id" is not null and "trial_extension_requests"."extension_days" is null))
);
--> statement-breakpoint
ALTER TABLE "trial_extension_requests" ADD CONSTRAINT "trial_extension_requests_clinic_id_organizations_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trial_extension_requests" ADD CONSTRAINT "trial_extension_requests_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trial_extension_requests" ADD CONSTRAINT "trial_extension_requests_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trial_extension_requests_created_idx" ON "trial_extension_requests" USING btree ("requested_at");--> statement-breakpoint
CREATE UNIQUE INDEX "trial_extension_requests_pending_clinic_uq" ON "trial_extension_requests" USING btree ("clinic_id") WHERE "trial_extension_requests"."status" = 'pending';
--> statement-breakpoint
-- Commercial inbox data, not tenant data: no organization_id means it is never synced to a clinic computer. The app
-- role has no direct table access; clinic owners and operators use only the exact functions below.
ALTER TABLE public.trial_extension_requests ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.trial_extension_requests FROM cabinet_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_trial_extension_request() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'trial extension requests cannot be deleted'; END IF;
  IF OLD.status <> 'pending'
     OR NEW.id <> OLD.id OR NEW.clinic_id <> OLD.clinic_id
     OR NEW.requested_by_user_id <> OLD.requested_by_user_id
     OR NEW.note IS DISTINCT FROM OLD.note OR NEW.requested_at <> OLD.requested_at
     OR NEW.status NOT IN ('approved', 'declined') THEN
    RAISE EXCEPTION 'trial extension request is immutable except its first decision';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER trial_extension_request_guard
BEFORE UPDATE OR DELETE ON public.trial_extension_requests
FOR EACH ROW EXECUTE FUNCTION app_private.guard_trial_extension_request();
--> statement-breakpoint
-- Owner-only request boundary. The application also checks trial.extension.request; the database independently checks
-- active ownership because SECURITY DEFINER bypasses the table's RLS.
CREATE OR REPLACE FUNCTION app_private.clinic_request_trial_extension(p_note text)
RETURNS TABLE (request_id uuid, created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_org uuid := nullif(current_setting('app.org_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_id uuid;
BEGIN
  IF v_org IS NULL OR v_user IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.roles r ON r.id = m.role_id AND r.organization_id = m.organization_id
    WHERE m.organization_id = v_org AND m.user_id = v_user AND m.status = 'active' AND r.key = 'owner'
  ) THEN RAISE EXCEPTION 'clinic owner context required' USING ERRCODE = '42501'; END IF;
  IF length(coalesce(p_note, '')) > 1000 THEN RAISE EXCEPTION 'trial extension note too long' USING ERRCODE = '22001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = v_org AND o.trial_ends_at IS NOT NULL) THEN
    RAISE EXCEPTION 'clinic is not on trial' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.trial_extension_requests (clinic_id, requested_by_user_id, note)
  VALUES (v_org, v_user, nullif(trim(p_note), ''))
  ON CONFLICT (clinic_id) WHERE status = 'pending' DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN RETURN QUERY SELECT v_id, true; RETURN; END IF;
  SELECT r.id INTO v_id FROM public.trial_extension_requests r
   WHERE r.clinic_id = v_org AND r.status = 'pending' ORDER BY r.requested_at DESC LIMIT 1;
  RETURN QUERY SELECT v_id, false;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.clinic_latest_trial_extension_request()
RETURNS TABLE (id uuid, note text, status text, requested_at timestamptz, decided_at timestamptz, extension_days integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_org uuid := nullif(current_setting('app.org_id', true), '')::uuid;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF v_org IS NULL OR v_user IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.roles ro ON ro.id = m.role_id AND ro.organization_id = m.organization_id
    WHERE m.organization_id = v_org AND m.user_id = v_user AND m.status = 'active' AND ro.key = 'owner'
  ) THEN RAISE EXCEPTION 'clinic owner context required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT r.id, r.note, r.status, r.requested_at, r.decided_at, r.extension_days
    FROM public.trial_extension_requests r WHERE r.clinic_id = v_org
    ORDER BY r.requested_at DESC LIMIT 1;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.platform_list_trial_extension_requests()
RETURNS TABLE (id uuid, clinic_id uuid, clinic_name text, owner_name text, owner_email text, note text, status text,
               requested_at timestamptz, decided_at timestamptz, extension_days integer, trial_ends_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT x.id, x.clinic_id, o.name, u.full_name, u.email, x.note, x.status, x.requested_at, x.decided_at,
           x.extension_days, o.trial_ends_at
      FROM public.trial_extension_requests x
      JOIN public.organizations o ON o.id = x.clinic_id
      LEFT JOIN public.roles ro ON ro.organization_id = o.id AND ro.key = 'owner'
      LEFT JOIN public.memberships m ON m.organization_id = o.id AND m.role_id = ro.id AND m.status = 'active'
      LEFT JOIN public.users u ON u.id = m.user_id
     ORDER BY (x.status = 'pending') DESC, x.requested_at DESC LIMIT 200;
END $$;
--> statement-breakpoint
-- One-way decision. Approval and trial extension happen under the same lock and transaction, so the inbox can never
-- say "approved" without the clinic actually being reopened.
CREATE OR REPLACE FUNCTION app_private.platform_decide_trial_extension_request(p_id uuid, p_decision text, p_days integer)
RETURNS TABLE (clinic_id uuid, trial_ends_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_request public.trial_extension_requests%ROWTYPE;
  v_end timestamptz;
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_user IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_request FROM public.trial_extension_requests r WHERE r.id = p_id FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'pending' THEN RAISE EXCEPTION 'request unavailable' USING ERRCODE = 'P0002'; END IF;
  IF p_decision = 'approved' THEN
    IF p_days IS NULL OR p_days < 1 OR p_days > 120 THEN RAISE EXCEPTION 'invalid trial days'; END IF;
    UPDATE public.organizations o SET trial_ends_at = greatest(now(), o.trial_ends_at) + make_interval(days => p_days), updated_at = now()
     WHERE o.id = v_request.clinic_id AND o.trial_ends_at IS NOT NULL RETURNING o.trial_ends_at INTO v_end;
    IF NOT FOUND THEN RAISE EXCEPTION 'clinic is not on trial' USING ERRCODE = 'P0002'; END IF;
  ELSIF p_decision = 'declined' THEN
    IF p_days IS NOT NULL THEN RAISE EXCEPTION 'declined request cannot add days'; END IF;
    SELECT o.trial_ends_at INTO v_end FROM public.organizations o WHERE o.id = v_request.clinic_id;
  ELSE
    RAISE EXCEPTION 'invalid trial extension decision';
  END IF;
  UPDATE public.trial_extension_requests SET status = p_decision, decided_at = now(), decided_by_user_id = v_user,
         extension_days = CASE WHEN p_decision = 'approved' THEN p_days ELSE NULL END WHERE id = p_id;
  RETURN QUERY SELECT v_request.clinic_id, v_end;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.clinic_request_trial_extension(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.clinic_latest_trial_extension_request() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_list_trial_extension_requests() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_decide_trial_extension_request(uuid, text, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.clinic_request_trial_extension(text) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.clinic_latest_trial_extension_request() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_list_trial_extension_requests() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_decide_trial_extension_request(uuid, text, integer) TO cabinet_app;
--> statement-breakpoint
UPDATE public.roles SET permissions = permissions || ARRAY['trial.extension.request']::text[]
 WHERE key = 'owner' AND is_system AND NOT ('trial.extension.request' = ANY(permissions));
--> statement-breakpoint
SELECT app_private.apply_security();
