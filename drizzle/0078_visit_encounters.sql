ALTER TABLE "encounters" ADD COLUMN "appointment_id" uuid;--> statement-breakpoint
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "encounters_appointment_uq" ON "encounters" USING btree ("appointment_id");--> statement-breakpoint

-- A visit encounter belongs to exactly one appointment of the same clinic and patient, even if service code is bypassed.
CREATE OR REPLACE FUNCTION app_private.validate_encounter_appointment() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.appointment_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.id = NEW.appointment_id AND a.organization_id = NEW.organization_id AND a.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'encounter appointment does not match patient';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.appointment_id IS NOT NULL AND NEW.appointment_id IS DISTINCT FROM OLD.appointment_id THEN
    RAISE EXCEPTION 'encounter appointment cannot change';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER encounters_validate_appointment BEFORE INSERT OR UPDATE OF appointment_id ON public.encounters
FOR EACH ROW EXECUTE FUNCTION app_private.validate_encounter_appointment();
--> statement-breakpoint

SELECT app_private.apply_security();
