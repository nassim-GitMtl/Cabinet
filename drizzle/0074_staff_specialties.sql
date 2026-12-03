ALTER TABLE "memberships" ADD COLUMN "practice_specialties" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD COLUMN "practice_specialties" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
UPDATE public.memberships m
   SET practice_specialties = o.practice_specialties
  FROM public.organizations o
 WHERE o.id = m.organization_id;--> statement-breakpoint
UPDATE public.staff_invitations i
   SET practice_specialties = o.practice_specialties
  FROM public.organizations o
 WHERE o.id = i.organization_id;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_practice_specialties_ck" CHECK (cardinality("memberships"."practice_specialties") between 1 and 14 and "memberships"."practice_specialties" <@ ARRAY['dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other']::text[]);--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_practice_specialties_ck" CHECK (cardinality("staff_invitations"."practice_specialties") between 1 and 14 and "staff_invitations"."practice_specialties" <@ ARRAY['dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other']::text[]);--> statement-breakpoint
-- Old application instances do not send this new column. Empty input therefore inherits the clinic scope, while
-- every explicit assignment is canonicalized and kept inside the specialties offered by that clinic.
CREATE OR REPLACE FUNCTION app_private.normalize_staff_specialties() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  clinic_specialties text[];
  known_specialties constant text[] := ARRAY[
    'dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology',
    'otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other'
  ]::text[];
BEGIN
  SELECT o.practice_specialties INTO clinic_specialties
    FROM public.organizations o WHERE o.id = NEW.organization_id;
  IF clinic_specialties IS NULL THEN
    RAISE EXCEPTION 'staff organization unavailable';
  END IF;
  IF cardinality(COALESCE(NEW.practice_specialties, '{}'::text[])) = 0 THEN
    NEW.practice_specialties := clinic_specialties;
  END IF;
  IF NOT NEW.practice_specialties <@ known_specialties
     OR NOT NEW.practice_specialties <@ clinic_specialties THEN
    RAISE EXCEPTION 'staff specialty unavailable';
  END IF;
  SELECT array_agg(specialty ORDER BY ordinal) INTO NEW.practice_specialties
    FROM unnest(known_specialties) WITH ORDINALITY AS known(specialty, ordinal)
   WHERE specialty = ANY(NEW.practice_specialties);
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER normalize_membership_specialties
BEFORE INSERT OR UPDATE OF organization_id, practice_specialties ON public.memberships
FOR EACH ROW EXECUTE FUNCTION app_private.normalize_staff_specialties();--> statement-breakpoint
CREATE TRIGGER normalize_invitation_specialties
BEFORE INSERT OR UPDATE OF organization_id, practice_specialties ON public.staff_invitations
FOR EACH ROW EXECUTE FUNCTION app_private.normalize_staff_specialties();--> statement-breakpoint
-- Copy the immutable invitation scope to the membership when the account is activated.
CREATE OR REPLACE FUNCTION app_private.accept_staff_invitation(p_token_hash text, p_password_hash text)
RETURNS TABLE (user_id uuid, organization_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE inv public.staff_invitations%ROWTYPE; existing_id uuid; new_user_id uuid;
BEGIN
  SELECT * INTO inv FROM public.staff_invitations
   WHERE token_hash = p_token_hash AND accepted_at IS NULL AND expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'staff invitation unavailable'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.id = inv.role_id AND r.organization_id = inv.organization_id) THEN
    RAISE EXCEPTION 'invitation role unavailable';
  END IF;
  SELECT u.id INTO existing_id FROM public.users u WHERE lower(u.email) = lower(inv.email) LIMIT 1;
  IF existing_id IS NULL THEN
    IF p_password_hash IS NULL THEN RAISE EXCEPTION 'password required'; END IF;
    INSERT INTO public.users (email, full_name, password_hash)
      VALUES (lower(inv.email), inv.full_name, p_password_hash) RETURNING id INTO new_user_id;
  ELSE
    new_user_id := existing_id;
  END IF;
  IF EXISTS (SELECT 1 FROM public.memberships m WHERE m.organization_id = inv.organization_id AND m.user_id = new_user_id) THEN
    RAISE EXCEPTION 'membership already exists';
  END IF;
  INSERT INTO public.memberships
    (organization_id, user_id, role_id, status, display_name, title, is_provider, practice_specialties)
  VALUES
    (inv.organization_id, new_user_id, inv.role_id, 'active', inv.full_name, inv.title, inv.is_provider,
     inv.practice_specialties);
  UPDATE public.staff_invitations SET accepted_at = now() WHERE id = inv.id;
  RETURN QUERY SELECT new_user_id, inv.organization_id;
END $$;--> statement-breakpoint
SELECT app_private.apply_security();
