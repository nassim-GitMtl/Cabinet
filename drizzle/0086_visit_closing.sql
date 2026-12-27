ALTER TABLE "encounters" ADD COLUMN "closed_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_closed_by_user_id_users_id_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_closed_ck" CHECK ("encounters"."closed_by_user_id" is null or ("encounters"."status" = 'completed' and "encounters"."completed_at" is not null and "encounters"."appointment_id" is not null));--> statement-breakpoint
-- A closed visit stays closed: later records are addenda, never a reopening. The closer is a member of the clinic.
CREATE OR REPLACE FUNCTION app_private.guard_encounter_closing() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.closed_by_user_id IS NOT NULL AND (
    NEW.status IS DISTINCT FROM OLD.status OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
    OR NEW.closed_by_user_id IS DISTINCT FROM OLD.closed_by_user_id
  ) THEN
    RAISE EXCEPTION 'closed visit cannot reopen';
  END IF;
  IF NEW.closed_by_user_id IS NOT NULL AND OLD.closed_by_user_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = NEW.closed_by_user_id AND m.organization_id = NEW.organization_id AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'visit closer does not belong to organization';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER encounters_guard_closing BEFORE UPDATE ON public.encounters
FOR EACH ROW EXECUTE FUNCTION app_private.guard_encounter_closing();
--> statement-breakpoint
SELECT app_private.apply_security();
