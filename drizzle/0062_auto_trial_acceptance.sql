CREATE TABLE "platform_setting_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"setting" text NOT NULL,
	"previous_value" boolean NOT NULL,
	"new_value" boolean NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_setting_events_setting_ck" CHECK ("platform_setting_events"."setting" in ('auto_accept_trials'))
);
--> statement-breakpoint
CREATE TABLE "platform_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"auto_accept_trials" boolean DEFAULT false NOT NULL,
	"authorized_by_user_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_settings_singleton_ck" CHECK ("platform_settings"."singleton" = true),
	CONSTRAINT "platform_settings_auto_authorizer_ck" CHECK (not "platform_settings"."auto_accept_trials" or "platform_settings"."authorized_by_user_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "platform_setting_events" ADD CONSTRAINT "platform_setting_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_authorized_by_user_id_users_id_fk" FOREIGN KEY ("authorized_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_setting_events_time_idx" ON "platform_setting_events" USING btree ("occurred_at");
--> statement-breakpoint
INSERT INTO public.platform_settings (singleton, auto_accept_trials) VALUES (true, false)
ON CONFLICT (singleton) DO NOTHING;
--> statement-breakpoint
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_setting_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.platform_settings FROM cabinet_app;
--> statement-breakpoint
REVOKE ALL ON public.platform_setting_events FROM cabinet_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.prevent_platform_setting_event_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'platform setting events are append-only';
END $$;
--> statement-breakpoint
CREATE TRIGGER platform_setting_events_append_only
  BEFORE UPDATE OR DELETE ON public.platform_setting_events
  FOR EACH ROW WHEN (NOT app_private.sync_applying())
  EXECUTE FUNCTION app_private.prevent_platform_setting_event_changes();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.platform_get_trial_automation()
RETURNS TABLE (enabled boolean, authorized_by_user_id uuid, updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app_private.is_platform_operator() THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT s.auto_accept_trials, s.authorized_by_user_id, s.updated_at
      FROM public.platform_settings s WHERE s.singleton = true;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.platform_set_auto_accept_trials(p_enabled boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_previous boolean;
BEGIN
  IF NOT app_private.is_platform_operator() OR v_user IS NULL THEN
    RAISE EXCEPTION 'platform access denied' USING ERRCODE = '42501';
  END IF;
  SELECT s.auto_accept_trials INTO v_previous FROM public.platform_settings s WHERE s.singleton = true FOR UPDATE;
  IF v_previous IS DISTINCT FROM p_enabled THEN
    UPDATE public.platform_settings
       SET auto_accept_trials = p_enabled,
           authorized_by_user_id = CASE WHEN p_enabled THEN v_user ELSE NULL END,
           updated_at = now()
     WHERE singleton = true;
    INSERT INTO public.platform_setting_events (setting, previous_value, new_value, actor_user_id)
    VALUES ('auto_accept_trials', v_previous, p_enabled, v_user);
  END IF;
  RETURN p_enabled;
END $$;
--> statement-breakpoint
-- Narrow server-side read used after the public form has already passed validation, honeypot and IP throttling.
CREATE OR REPLACE FUNCTION app_private.auto_trial_authorizer()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE
    WHEN s.auto_accept_trials AND u.platform_role = 'operator' AND u.status = 'active' THEN s.authorized_by_user_id
    ELSE NULL
  END
    FROM public.platform_settings s
    LEFT JOIN public.users u ON u.id = s.authorized_by_user_id
   WHERE s.singleton = true
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_get_trial_automation() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.platform_set_auto_accept_trials(boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.auto_trial_authorizer() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_get_trial_automation() TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.platform_set_auto_accept_trials(boolean) TO cabinet_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.auto_trial_authorizer() TO cabinet_app;
