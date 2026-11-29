CREATE TABLE "whatsapp_staff_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"inbound_reply_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"sent_by_user_id" uuid NOT NULL,
	"to_e164" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"provider_message_id" text,
	"error_code" text,
	"error_title" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_staff_messages_status_valid" CHECK ("whatsapp_staff_messages"."status" in ('queued', 'sent', 'failed')),
	CONSTRAINT "whatsapp_staff_messages_phone_valid" CHECK ("whatsapp_staff_messages"."to_e164" ~ '^\+[0-9]{8,15}$'),
	CONSTRAINT "whatsapp_staff_messages_body_valid" CHECK (length(btrim("whatsapp_staff_messages"."body")) between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "whatsapp_staff_messages" ADD CONSTRAINT "whatsapp_staff_messages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_staff_messages" ADD CONSTRAINT "whatsapp_staff_messages_inbound_reply_id_whatsapp_replies_id_fk" FOREIGN KEY ("inbound_reply_id") REFERENCES "public"."whatsapp_replies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_staff_messages" ADD CONSTRAINT "whatsapp_staff_messages_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_staff_messages" ADD CONSTRAINT "whatsapp_staff_messages_sent_by_user_id_users_id_fk" FOREIGN KEY ("sent_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_staff_messages_active_reply_uq" ON "whatsapp_staff_messages" USING btree ("inbound_reply_id") WHERE status in ('queued', 'sent');--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_staff_messages_provider_id_uq" ON "whatsapp_staff_messages" USING btree ("provider_message_id") WHERE provider_message_id is not null;--> statement-breakpoint
CREATE INDEX "whatsapp_staff_messages_org_time_idx" ON "whatsapp_staff_messages" USING btree ("organization_id","created_at");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_whatsapp_staff_message() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.status <> 'queued' OR NEW.status NOT IN ('sent', 'failed')
     OR NEW.id <> OLD.id OR NEW.organization_id <> OLD.organization_id
     OR NEW.inbound_reply_id <> OLD.inbound_reply_id OR NEW.patient_id <> OLD.patient_id
     OR NEW.sent_by_user_id <> OLD.sent_by_user_id OR NEW.to_e164 <> OLD.to_e164
     OR NEW.body <> OLD.body OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'whatsapp staff message content is immutable';
  END IF;
  IF NEW.status = 'sent' AND (NEW.provider_message_id IS NULL OR NEW.sent_at IS NULL OR NEW.error_code IS NOT NULL OR NEW.error_title IS NOT NULL) THEN
    RAISE EXCEPTION 'sent whatsapp staff message requires provider id and sent time';
  END IF;
  IF NEW.status = 'failed' AND (NEW.error_code IS NULL OR NEW.provider_message_id IS NOT NULL OR NEW.sent_at IS NOT NULL) THEN
    RAISE EXCEPTION 'failed whatsapp staff message requires an error code';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER whatsapp_staff_messages_guard BEFORE UPDATE ON public.whatsapp_staff_messages
  FOR EACH ROW EXECUTE FUNCTION app_private.guard_whatsapp_staff_message();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.no_delete_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'payments', 'cash_sessions', 'expenses', 'appointments', 'booking_requests',
    'treatment_plans', 'clinical_notes', 'questionnaire_versions', 'inventory_items',
    'inventory_purchase_orders', 'inventory_item_identifiers', 'procedure_consumptions',
    'sterilizers', 'instrument_sets', 'sterilization_cycles', 'sterilization_packs', 'sterilization_pack_uses',
    'questionnaire_tablet_sessions', 'sync_nodes', 'provider_service_terms', 'patient_journey_items',
    'outbound_messages', 'whatsapp_replies', 'whatsapp_staff_messages'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
