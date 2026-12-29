ALTER TABLE "note_templates" ADD COLUMN "specialty" text;--> statement-breakpoint
ALTER TABLE "note_templates" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "note_templates" ADD CONSTRAINT "note_templates_specialty_ck" CHECK ("note_templates"."specialty" is null or "note_templates"."specialty" in ('dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other'));--> statement-breakpoint
-- Dental starter templates serve dentistry only (a clinic practising several specialties no longer sees them elsewhere).
-- Templates a clinic renamed or rewrote keep serving every specialty until the clinic chooses one in the settings.
UPDATE public.note_templates
   SET specialty = 'dentistry'
 WHERE specialty IS NULL
   AND (name IN ('Soins conservateurs', 'Extraction', 'Détartrage')
        OR (name = 'Consultation' AND body->>'observations' = E'Examen exobuccal :\nExamen endobuccal :'));
--> statement-breakpoint
-- General medicine starter templates for clinics that already practise it (src/features/notes/starter-templates.ts).
INSERT INTO public.note_templates (organization_id, name, kind, body, specialty)
SELECT o.id, v.name, v.kind::clinical_note_kind, v.body::jsonb, 'general_medicine'
  FROM public.organizations o
 CROSS JOIN (VALUES
   ('Bilan de santé annuel', 'consultation', '{"assessment":"","plan":"Examens prescrits :\nVaccinations :\nProchain bilan :","chiefComplaint":"Bilan annuel","observations":"Antécédents et traitements revus :\nMode de vie (tabac, alcool, activité physique) :\nPoids, taille, IMC, tension artérielle :\nExamen clinique :"}'),
   ('Visite pour certificat', 'consultation', '{"assessment":"Conclusion :","plan":"Certificat délivré :","chiefComplaint":"Certificat demandé :","observations":"Antécédents utiles :\nExamen clinique :"}'),
   ('Renouvellement d’ordonnance', 'progress', '{"assessment":"","plan":"Durée du renouvellement :\nProchain contrôle :","chiefComplaint":"Traitement renouvelé :","observations":"Tolérance et observance :\nConstantes :\nDerniers résultats :"}'),
   ('Visite à domicile', 'consultation', '{"assessment":"","plan":"","chiefComplaint":"Motif de la visite :","observations":"Contexte au domicile (entourage, autonomie) :\nExamen clinique :"}'),
   ('Consultation pré-opératoire', 'consultation', '{"assessment":"Conclusion :","plan":"Examens demandés :\nCourrier à l’équipe chirurgicale :","chiefComplaint":"Intervention prévue :\nDate :","observations":"Antécédents médicaux et chirurgicaux :\nTraitements en cours (anticoagulants, antiagrégants) :\nAllergies :\nExamen clinique :"}'),
   ('Consultation du voyageur', 'consultation', '{"assessment":"","plan":"Vaccinations :\nConseils remis :\nTraitements pour le voyage :","chiefComplaint":"Destination, durée et date de départ :","observations":"Antécédents et traitements :\nStatut vaccinal :"}'),
   ('Évaluation avant le Ramadan', 'consultation', '{"assessment":"Évaluation du risque :","plan":"Adaptation du traitement :\nSurveillance pendant le jeûne :\nSignes qui doivent faire rompre le jeûne :","chiefComplaint":"Souhait de jeûner :","observations":"Maladies chroniques et traitements :\nDéroulement des jeûnes précédents :\nConstantes et résultats récents :"}'),
   ('Fièvre', 'consultation', '{"assessment":"","plan":"","chiefComplaint":"Fièvre depuis :\nTempérature maximale :","observations":"Signes associés :\nContexte (voyage, contage, vaccinations) :\nExamen clinique :"}'),
   ('Mal de gorge', 'consultation', '{"assessment":"","plan":"","chiefComplaint":"Mal de gorge depuis :","observations":"Température :\nToux :\nAdénopathies cervicales antérieures :\nAmygdales (volume, exsudat) :\nScore de McIsaac :"}'),
   ('Toux', 'consultation', '{"assessment":"","plan":"","chiefComplaint":"Toux depuis :\nSèche ou productive :","observations":"Fièvre :\nDyspnée :\nTabagisme :\nAuscultation pulmonaire :"}'),
   ('Gastro-entérite', 'consultation', '{"assessment":"","plan":"","chiefComplaint":"Diarrhée ou vomissements depuis :","observations":"Nombre de selles par jour :\nSang dans les selles :\nFièvre :\nSignes de déshydratation :\nExamen abdominal :"}'),
   ('Infection urinaire', 'consultation', '{"assessment":"","plan":"","chiefComplaint":"Signes urinaires depuis :","observations":"Brûlures mictionnelles, pollakiurie :\nFièvre :\nDouleur lombaire :\nGrossesse possible :\nBandelette urinaire :"}'),
   ('Lombalgie', 'consultation', '{"assessment":"","plan":"","chiefComplaint":"Douleur lombaire depuis :\nCirconstances de début :","observations":"Irradiation :\nSignes d’alerte recherchés :\nExamen du rachis et neurologique :"}'),
   ('Céphalées', 'consultation', '{"assessment":"","plan":"","chiefComplaint":"Céphalées depuis :\nMode de début :","observations":"Caractéristiques de la douleur :\nSignes associés :\nSignes d’alerte recherchés :\nExamen neurologique :"}'),
   ('Éruption cutanée', 'consultation', '{"assessment":"","plan":"","chiefComplaint":"Éruption depuis :","observations":"Aspect et localisation :\nPrurit :\nFièvre :\nMédicaments récents :\nContage :"}')
 ) AS v(name, kind, body)
 WHERE 'general_medicine' = ANY(o.practice_specialties)
ON CONFLICT (organization_id, name) DO NOTHING;
--> statement-breakpoint
-- Note templates are switched off, never deleted: notes keep naming the template they started from.
CREATE OR REPLACE FUNCTION app_private.no_delete_tables() RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'payments', 'cash_sessions', 'expenses', 'appointments', 'booking_requests',
    'treatment_plans', 'clinical_notes', 'questionnaire_versions', 'inventory_items',
    'inventory_purchase_orders', 'inventory_item_identifiers', 'procedure_consumptions',
    'sterilizers', 'instrument_sets', 'sterilization_cycles', 'sterilization_packs', 'sterilization_pack_uses',
    'questionnaire_tablet_sessions', 'sync_nodes', 'provider_service_terms', 'patient_journey_items',
    'outbound_messages', 'whatsapp_replies', 'whatsapp_staff_messages',
    'waitlist_entries', 'waitlist_slots', 'waitlist_offers', 'questionnaire_assignments',
    'subscription_plans', 'medical_document_templates', 'prescription_templates', 'correspondents',
    'patient_dentitions', 'dentistry_perio_charts', 'dentistry_perio_teeth',
    'dentistry_endo_treatments', 'dentistry_endo_canals', 'dentistry_endo_sessions',
    'general_medicine_monitoring_checks', 'general_medicine_monitoring_records',
    'general_medicine_targets', 'general_medicine_home_bp_series', 'general_medicine_inr_entries',
    'note_templates'
  ]::text[] $$;
--> statement-breakpoint
SELECT app_private.apply_security();
