DROP INDEX IF EXISTS "waitlist_offers_entry_slot_uq";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "waitlist_offers_active_entry_slot_uq" ON "waitlist_offers" USING btree ("entry_id","slot_id") WHERE "waitlist_offers"."status" in ('offered','accepted');--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "waitlist_slots_source_period_uq" ON "waitlist_slots" USING btree ("source_appointment_id","starts_at","ends_at");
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
