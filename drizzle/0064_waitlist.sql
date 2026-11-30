CREATE TYPE "public"."waitlist_entry_status" AS ENUM('active', 'fulfilled', 'withdrawn', 'expired');--> statement-breakpoint
CREATE TYPE "public"."waitlist_offer_channel" AS ENUM('whatsapp', 'sms');--> statement-breakpoint
CREATE TYPE "public"."waitlist_offer_status" AS ENUM('offered', 'accepted', 'taken', 'expired', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."waitlist_priority" AS ENUM('low', 'standard', 'high');--> statement-breakpoint
CREATE TYPE "public"."waitlist_slot_reason" AS ENUM('cancelled', 'no_show', 'rescheduled', 'whatsapp_cancel');--> statement-breakpoint
CREATE TYPE "public"."waitlist_slot_status" AS ENUM('open', 'filled', 'expired');--> statement-breakpoint
CREATE TABLE "waitlist_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"preferred_provider_id" uuid,
	"preferred_branch_id" uuid,
	"appointment_type_id" uuid,
	"preferred_weekdays" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
	"window_start" time DEFAULT '08:00' NOT NULL,
	"window_end" time DEFAULT '18:00' NOT NULL,
	"duration_min" integer NOT NULL,
	"priority" "waitlist_priority" DEFAULT 'standard' NOT NULL,
	"status" "waitlist_entry_status" DEFAULT 'active' NOT NULL,
	"expires_on" date,
	"note" text,
	"created_by_user_id" uuid NOT NULL,
	"fulfilled_at" timestamp with time zone,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "waitlist_entries_duration_ck" CHECK ("waitlist_entries"."duration_min" between 5 and 480),
	CONSTRAINT "waitlist_entries_time_ck" CHECK ("waitlist_entries"."window_end" > "waitlist_entries"."window_start"),
	CONSTRAINT "waitlist_entries_weekdays_ck" CHECK ("waitlist_entries"."preferred_weekdays" <@ array[1,2,3,4,5,6,7]::smallint[]),
	CONSTRAINT "waitlist_entries_terminal_ck" CHECK (
      ("waitlist_entries"."status" = 'active' and "waitlist_entries"."fulfilled_at" is null and "waitlist_entries"."withdrawn_at" is null)
      or ("waitlist_entries"."status" = 'fulfilled' and "waitlist_entries"."fulfilled_at" is not null and "waitlist_entries"."withdrawn_at" is null)
      or ("waitlist_entries"."status" in ('withdrawn','expired') and "waitlist_entries"."fulfilled_at" is null and "waitlist_entries"."withdrawn_at" is not null)
    )
);
--> statement-breakpoint
CREATE TABLE "waitlist_offers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"slot_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"channel" "waitlist_offer_channel" NOT NULL,
	"status" "waitlist_offer_status" DEFAULT 'offered' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"offered_by_user_id" uuid NOT NULL,
	"offered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	"appointment_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_offers_result_ck" CHECK (
      ("waitlist_offers"."status" = 'accepted' and "waitlist_offers"."accepted_at" is not null and "waitlist_offers"."appointment_id" is not null)
      or ("waitlist_offers"."status" <> 'accepted' and "waitlist_offers"."accepted_at" is null and "waitlist_offers"."appointment_id" is null)
    )
);
--> statement-breakpoint
CREATE TABLE "waitlist_slots" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"source_appointment_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"provider_id" uuid NOT NULL,
	"appointment_type_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"reason" "waitlist_slot_reason" NOT NULL,
	"status" "waitlist_slot_status" DEFAULT 'open' NOT NULL,
	"created_by_user_id" uuid,
	"filled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_slots_order_ck" CHECK ("waitlist_slots"."ends_at" > "waitlist_slots"."starts_at"),
	CONSTRAINT "waitlist_slots_filled_ck" CHECK (("waitlist_slots"."status" = 'filled') = ("waitlist_slots"."filled_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_preferred_provider_id_memberships_id_fk" FOREIGN KEY ("preferred_provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_preferred_branch_id_branches_id_fk" FOREIGN KEY ("preferred_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_appointment_type_id_appointment_types_id_fk" FOREIGN KEY ("appointment_type_id") REFERENCES "public"."appointment_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_offers" ADD CONSTRAINT "waitlist_offers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_offers" ADD CONSTRAINT "waitlist_offers_entry_id_waitlist_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."waitlist_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_offers" ADD CONSTRAINT "waitlist_offers_slot_id_waitlist_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."waitlist_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_offers" ADD CONSTRAINT "waitlist_offers_offered_by_user_id_users_id_fk" FOREIGN KEY ("offered_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_offers" ADD CONSTRAINT "waitlist_offers_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_slots" ADD CONSTRAINT "waitlist_slots_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_slots" ADD CONSTRAINT "waitlist_slots_source_appointment_id_appointments_id_fk" FOREIGN KEY ("source_appointment_id") REFERENCES "public"."appointments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_slots" ADD CONSTRAINT "waitlist_slots_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_slots" ADD CONSTRAINT "waitlist_slots_provider_id_memberships_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."memberships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_slots" ADD CONSTRAINT "waitlist_slots_appointment_type_id_appointment_types_id_fk" FOREIGN KEY ("appointment_type_id") REFERENCES "public"."appointment_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_slots" ADD CONSTRAINT "waitlist_slots_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "waitlist_entries_active_idx" ON "waitlist_entries" USING btree ("organization_id","status","priority","created_at");--> statement-breakpoint
CREATE INDEX "waitlist_entries_patient_idx" ON "waitlist_entries" USING btree ("organization_id","patient_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "waitlist_offers_token_uq" ON "waitlist_offers" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "waitlist_offers_entry_slot_uq" ON "waitlist_offers" USING btree ("entry_id","slot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "waitlist_offers_appointment_uq" ON "waitlist_offers" USING btree ("appointment_id") WHERE "waitlist_offers"."appointment_id" is not null;--> statement-breakpoint
CREATE INDEX "waitlist_offers_slot_idx" ON "waitlist_offers" USING btree ("organization_id","slot_id","status");--> statement-breakpoint
CREATE INDEX "waitlist_offers_period_idx" ON "waitlist_offers" USING btree ("organization_id","offered_at");--> statement-breakpoint
CREATE INDEX "waitlist_slots_open_idx" ON "waitlist_slots" USING btree ("organization_id","status","starts_at");--> statement-breakpoint
CREATE INDEX "waitlist_slots_source_idx" ON "waitlist_slots" USING btree ("organization_id","source_appointment_id");
--> statement-breakpoint
-- Tenant ownership is checked on every reference, because the ordinary UUID
-- foreign keys alone do not prove that both rows belong to the same clinic.
CREATE OR REPLACE FUNCTION app_private.guard_waitlist_entry_refs() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = NEW.patient_id AND p.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'waitlist patient must belong to organization';
  END IF;
  IF NEW.preferred_provider_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.memberships m WHERE m.id = NEW.preferred_provider_id AND m.organization_id = NEW.organization_id AND m.status = 'active'
  ) THEN RAISE EXCEPTION 'waitlist provider must belong to organization'; END IF;
  IF NEW.preferred_branch_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.branches b WHERE b.id = NEW.preferred_branch_id AND b.organization_id = NEW.organization_id AND b.is_active
  ) THEN RAISE EXCEPTION 'waitlist branch must belong to organization'; END IF;
  IF NEW.appointment_type_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.appointment_types t WHERE t.id = NEW.appointment_type_id AND t.organization_id = NEW.organization_id AND t.is_active
  ) THEN RAISE EXCEPTION 'waitlist appointment type must belong to organization'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER waitlist_entries_refs_guard BEFORE INSERT OR UPDATE ON public.waitlist_entries
FOR EACH ROW EXECUTE FUNCTION app_private.guard_waitlist_entry_refs();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_waitlist_slot_refs() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.id = NEW.source_appointment_id AND a.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'waitlist source appointment must belong to organization';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.branches b WHERE b.id = NEW.branch_id AND b.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'waitlist slot branch must belong to organization';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.id = NEW.provider_id AND m.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'waitlist slot provider must belong to organization';
  END IF;
  IF NEW.appointment_type_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.appointment_types t WHERE t.id = NEW.appointment_type_id AND t.organization_id = NEW.organization_id
  ) THEN RAISE EXCEPTION 'waitlist slot appointment type must belong to organization'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER waitlist_slots_refs_guard BEFORE INSERT OR UPDATE ON public.waitlist_slots
FOR EACH ROW EXECUTE FUNCTION app_private.guard_waitlist_slot_refs();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_waitlist_offer_refs() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.waitlist_entries e JOIN public.waitlist_slots s ON s.id = NEW.slot_id
     WHERE e.id = NEW.entry_id AND e.organization_id = NEW.organization_id AND s.organization_id = NEW.organization_id
  ) THEN RAISE EXCEPTION 'waitlist offer references must belong to organization'; END IF;
  IF NEW.appointment_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.appointments a WHERE a.id = NEW.appointment_id AND a.organization_id = NEW.organization_id
  ) THEN RAISE EXCEPTION 'waitlist appointment must belong to organization'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER waitlist_offers_refs_guard BEFORE INSERT OR UPDATE ON public.waitlist_offers
FOR EACH ROW EXECUTE FUNCTION app_private.guard_waitlist_offer_refs();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.guard_waitlist_transitions() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF app_private.sync_applying() THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'waitlist_entries' AND OLD.status::text <> 'active' THEN
    RAISE EXCEPTION 'terminal waitlist entry is immutable';
  ELSIF TG_TABLE_NAME = 'waitlist_slots' AND OLD.status::text <> 'open' THEN
    RAISE EXCEPTION 'terminal waitlist slot is immutable';
  ELSIF TG_TABLE_NAME = 'waitlist_offers' AND OLD.status::text <> 'offered' THEN
    RAISE EXCEPTION 'terminal waitlist offer is immutable';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER waitlist_entries_transition_guard BEFORE UPDATE ON public.waitlist_entries
FOR EACH ROW EXECUTE FUNCTION app_private.guard_waitlist_transitions();
--> statement-breakpoint
CREATE TRIGGER waitlist_slots_transition_guard BEFORE UPDATE ON public.waitlist_slots
FOR EACH ROW EXECUTE FUNCTION app_private.guard_waitlist_transitions();
--> statement-breakpoint
CREATE TRIGGER waitlist_offers_transition_guard BEFORE UPDATE ON public.waitlist_offers
FOR EACH ROW EXECUTE FUNCTION app_private.guard_waitlist_transitions();
--> statement-breakpoint
-- Secret-token boundary for the public acceptance page. It reveals only the
-- clinic and offer identifiers, never patient or appointment data.
CREATE OR REPLACE FUNCTION app_private.resolve_waitlist_offer(p_token_hash text)
RETURNS TABLE (offer_id uuid, organization_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT o.id, o.organization_id
    FROM public.waitlist_offers o
   WHERE o.token_hash = p_token_hash
   LIMIT 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_private.resolve_waitlist_offer(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_private.resolve_waitlist_offer(text) TO cabinet_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_private.no_delete_tables() RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'payments', 'cash_sessions', 'expenses', 'appointments', 'booking_requests',
    'treatment_plans', 'clinical_notes', 'questionnaire_versions', 'inventory_items',
    'inventory_purchase_orders', 'inventory_item_identifiers', 'procedure_consumptions',
    'sterilizers', 'instrument_sets', 'sterilization_cycles', 'sterilization_packs', 'sterilization_pack_uses',
    'questionnaire_tablet_sessions', 'sync_nodes', 'provider_service_terms', 'patient_journey_items',
    'outbound_messages', 'whatsapp_replies', 'whatsapp_staff_messages',
    'waitlist_entries', 'waitlist_slots', 'waitlist_offers'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
