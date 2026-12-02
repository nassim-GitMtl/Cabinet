-- Specialty platform, slice 2 (docs/SPECIALTIES.md): the tooth chart moved into the dentistry module, guarded by the
-- module's own permission keys (src/specialties/dental/manifest.ts). Every existing role keeps exactly the access it
-- had: whoever could read, write or sign clinical records gets the same right on the tooth chart; owners and dentists
-- also get the module's manage key, as new clinics do (src/server/authz/permissions.ts). The built-in medical roles
-- (practitioner, clinical assistant) do not chart teeth, as in new clinics. Additive only.
UPDATE public.roles SET permissions = permissions || ARRAY['dentistry.read']::text[]
 WHERE (key = 'owner' OR 'clinical.read' = ANY(permissions))
   AND NOT (is_system AND key IN ('practitioner', 'clinical_assistant')) AND NOT ('dentistry.read' = ANY(permissions));
--> statement-breakpoint
UPDATE public.roles SET permissions = permissions || ARRAY['dentistry.record']::text[]
 WHERE (key = 'owner' OR 'clinical.write' = ANY(permissions))
   AND NOT (is_system AND key IN ('practitioner', 'clinical_assistant')) AND NOT ('dentistry.record' = ANY(permissions));
--> statement-breakpoint
UPDATE public.roles SET permissions = permissions || ARRAY['dentistry.sign']::text[]
 WHERE (key = 'owner' OR 'clinical.sign' = ANY(permissions))
   AND NOT (is_system AND key IN ('practitioner', 'clinical_assistant')) AND NOT ('dentistry.sign' = ANY(permissions));
--> statement-breakpoint
UPDATE public.roles SET permissions = permissions || ARRAY['dentistry.manage']::text[]
 WHERE key IN ('owner', 'dentist') AND is_system AND NOT ('dentistry.manage' = ANY(permissions));
