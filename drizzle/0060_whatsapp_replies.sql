CREATE TABLE "whatsapp_replies" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"appointment_id" uuid,
	"outbound_message_id" uuid,
	"provider_message_id" text NOT NULL,
	"kind" text NOT NULL,
	"outcome" text NOT NULL,
	"body" text,
	"received_at" timestamp with time zone NOT NULL,
	"handled_at" timestamp with time zone,
	"handled_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_replies_kind_valid" CHECK ("whatsapp_replies"."kind" in ('confirm', 'cancel', 'change', 'text', 'stop')),
	CONSTRAINT "whatsapp_replies_outcome_valid" CHECK ("whatsapp_replies"."outcome" in ('applied', 'already', 'not_applicable', 'manual', 'none')),
	CONSTRAINT "whatsapp_replies_body_valid" CHECK (("whatsapp_replies"."kind" = 'text') = ("whatsapp_replies"."body" is not null) and ("whatsapp_replies"."body" is null or length("whatsapp_replies"."body") <= 2000))
);
--> statement-breakpoint
ALTER TABLE "whatsapp_replies" ADD CONSTRAINT "whatsapp_replies_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_replies" ADD CONSTRAINT "whatsapp_replies_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_replies" ADD CONSTRAINT "whatsapp_replies_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_replies" ADD CONSTRAINT "whatsapp_replies_outbound_message_id_outbound_messages_id_fk" FOREIGN KEY ("outbound_message_id") REFERENCES "public"."outbound_messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_replies" ADD CONSTRAINT "whatsapp_replies_handled_by_user_id_users_id_fk" FOREIGN KEY ("handled_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_replies_provider_id_uq" ON "whatsapp_replies" USING btree ("provider_message_id");--> statement-breakpoint
CREATE INDEX "whatsapp_replies_org_open_idx" ON "whatsapp_replies" USING btree ("organization_id","handled_at","received_at");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_whatsapp_reply() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.handled_at IS NOT NULL OR NEW.handled_at IS NULL
     OR NEW.id <> OLD.id OR NEW.organization_id <> OLD.organization_id OR NEW.patient_id <> OLD.patient_id
     OR NEW.appointment_id IS DISTINCT FROM OLD.appointment_id OR NEW.outbound_message_id IS DISTINCT FROM OLD.outbound_message_id
     OR NEW.provider_message_id <> OLD.provider_message_id OR NEW.kind <> OLD.kind OR NEW.outcome <> OLD.outcome
     OR NEW.body IS DISTINCT FROM OLD.body OR NEW.received_at <> OLD.received_at OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'whatsapp reply can only be marked handled once';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER whatsapp_replies_guard BEFORE UPDATE ON public.whatsapp_replies
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_whatsapp_reply();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.whatsapp_reply_target(p_outbound_id uuid, p_context_id text, p_from_e164 text)
RETURNS TABLE (organization_id uuid, outbound_message_id uuid, patient_id uuid, appointment_id uuid, data_home text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF coalesce(current_setting('app.actor_type', true), '') <> 'system' OR nullif(current_setting('app.org_id', true), '') IS NOT NULL THEN
    RAISE EXCEPTION 'system context required' USING ERRCODE = '42501';
  END IF;
  IF p_from_e164 IS NULL OR p_from_e164 !~ '^\+[0-9]{8,15}$' THEN RETURN; END IF;
  RETURN QUERY
    SELECT m.organization_id, m.id, m.patient_id, m.appointment_id, o.data_home
      FROM public.outbound_messages m JOIN public.organizations o ON o.id = m.organization_id
     WHERE m.to_e164 = p_from_e164 AND m.status <> 'queued'
       AND CASE WHEN p_outbound_id IS NOT NULL THEN m.id = p_outbound_id
                WHEN p_context_id IS NOT NULL THEN m.provider_message_id = p_context_id
                ELSE m.sent_at > now() - interval '30 days' END
     ORDER BY m.sent_at DESC NULLS LAST LIMIT 1;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.whatsapp_reply_target(uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.whatsapp_reply_target(uuid, text, text) TO cabinet_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.no_delete_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'payments', 'cash_sessions', 'expenses', 'appointments', 'booking_requests',
    'treatment_plans', 'clinical_notes', 'questionnaire_versions', 'inventory_items',
    'inventory_purchase_orders', 'inventory_item_identifiers', 'procedure_consumptions',
    'sterilizers', 'instrument_sets', 'sterilization_cycles', 'sterilization_packs', 'sterilization_pack_uses',
    'questionnaire_tablet_sessions', 'sync_nodes', 'provider_service_terms', 'patient_journey_items',
    'outbound_messages', 'whatsapp_replies'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
