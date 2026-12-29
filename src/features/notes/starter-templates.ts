import { practisesDentistry, practisesMedicine, type PracticeSpecialty } from "@/lib/practice-specialties";
import type { NoteBody } from "@/server/db/schema/notes";

type NoteKind = "consultation" | "progress" | "procedure" | "post_op" | "referral" | "other";
export type StarterNoteTemplate = { name: string; kind: NoteKind; body: Partial<NoteBody>; specialty: PracticeSpecialty | null };

/**
 * Starter note templates a clinic receives with a specialty (onboarding, or taking up a specialty later). Structure only:
 * headings the clinician fills in, never findings, doses or advice. Clinics rename, rewrite or switch them off in
 * Settings → Note templates. Migration 0092 adds the general medicine list to clinics that already practised it: a test
 * keeps the two identical.
 */
const dental = (name: string, kind: NoteKind, body: Partial<NoteBody>, specialty: PracticeSpecialty | null = "dentistry"): StarterNoteTemplate => ({
  name, kind, body, specialty,
});

const DENTAL: StarterNoteTemplate[] = [
  dental("Consultation", "consultation", { chiefComplaint: "", observations: "Examen exobuccal :\nExamen endobuccal :", assessment: "", plan: "" }),
  dental("Soins conservateurs", "procedure", { performedWork: "Anesthésie :\nPréparation :\nObturation :", plan: "Contrôle :" }),
  dental("Extraction", "procedure", { performedWork: "Anesthésie :\nAvulsion :\nHémostase :", plan: "Conseils post-opératoires remis :\nContrôle :" }),
  dental("Détartrage", "procedure", { performedWork: "Détartrage sus- et sous-gingival :\nPolissage :", plan: "Prochain détartrage :" }),
  // A plain follow-up note suits any specialty.
  dental("Contrôle", "progress", { observations: "", assessment: "", plan: "" }, null),
];

/** Every medical specialty (docs/SPECIALTIES.md): kept without a specialty. */
const MEDICAL: StarterNoteTemplate[] = [
  { name: "Consultation médicale", kind: "consultation", body: { chiefComplaint: "", observations: "Examen clinique :", assessment: "", plan: "" }, specialty: null },
  { name: "SOAP", kind: "consultation", body: { chiefComplaint: "", observations: "Subjectif :\nObjectif :", assessment: "", plan: "" }, specialty: null },
  { name: "Suivi médical", kind: "progress", body: { observations: "", assessment: "", plan: "" }, specialty: null },
  { name: "Suivi chronique", kind: "progress", body: { chiefComplaint: "Évolution depuis le dernier suivi :", observations: "Constantes et résultats revus :", assessment: "", plan: "Prochain contrôle :" }, specialty: null },
];

const gp = (name: string, kind: NoteKind, body: Partial<NoteBody>): StarterNoteTemplate => ({
  name, kind, body: { assessment: "", plan: "", ...body }, specialty: "general_medicine",
});

/** General medicine (catalogue §2): visit types, then the common complaints. SOAP and chronic follow-up are above. */
export const GENERAL_MEDICINE_NOTE_TEMPLATES: StarterNoteTemplate[] = [
  gp("Bilan de santé annuel", "consultation", {
    chiefComplaint: "Bilan annuel",
    observations: "Antécédents et traitements revus :\nMode de vie (tabac, alcool, activité physique) :\nPoids, taille, IMC, tension artérielle :\nExamen clinique :",
    plan: "Examens prescrits :\nVaccinations :\nProchain bilan :",
  }),
  gp("Visite pour certificat", "consultation", {
    chiefComplaint: "Certificat demandé :",
    observations: "Antécédents utiles :\nExamen clinique :",
    assessment: "Conclusion :",
    plan: "Certificat délivré :",
  }),
  gp("Renouvellement d’ordonnance", "progress", {
    chiefComplaint: "Traitement renouvelé :",
    observations: "Tolérance et observance :\nConstantes :\nDerniers résultats :",
    plan: "Durée du renouvellement :\nProchain contrôle :",
  }),
  gp("Visite à domicile", "consultation", {
    chiefComplaint: "Motif de la visite :",
    observations: "Contexte au domicile (entourage, autonomie) :\nExamen clinique :",
  }),
  gp("Consultation pré-opératoire", "consultation", {
    chiefComplaint: "Intervention prévue :\nDate :",
    observations: "Antécédents médicaux et chirurgicaux :\nTraitements en cours (anticoagulants, antiagrégants) :\nAllergies :\nExamen clinique :",
    assessment: "Conclusion :",
    plan: "Examens demandés :\nCourrier à l’équipe chirurgicale :",
  }),
  gp("Consultation du voyageur", "consultation", {
    chiefComplaint: "Destination, durée et date de départ :",
    observations: "Antécédents et traitements :\nStatut vaccinal :",
    plan: "Vaccinations :\nConseils remis :\nTraitements pour le voyage :",
  }),
  gp("Évaluation avant le Ramadan", "consultation", {
    chiefComplaint: "Souhait de jeûner :",
    observations: "Maladies chroniques et traitements :\nDéroulement des jeûnes précédents :\nConstantes et résultats récents :",
    assessment: "Évaluation du risque :",
    plan: "Adaptation du traitement :\nSurveillance pendant le jeûne :\nSignes qui doivent faire rompre le jeûne :",
  }),
  gp("Fièvre", "consultation", {
    chiefComplaint: "Fièvre depuis :\nTempérature maximale :",
    observations: "Signes associés :\nContexte (voyage, contage, vaccinations) :\nExamen clinique :",
  }),
  gp("Mal de gorge", "consultation", {
    chiefComplaint: "Mal de gorge depuis :",
    observations: "Température :\nToux :\nAdénopathies cervicales antérieures :\nAmygdales (volume, exsudat) :\nScore de McIsaac :",
  }),
  gp("Toux", "consultation", {
    chiefComplaint: "Toux depuis :\nSèche ou productive :",
    observations: "Fièvre :\nDyspnée :\nTabagisme :\nAuscultation pulmonaire :",
  }),
  gp("Gastro-entérite", "consultation", {
    chiefComplaint: "Diarrhée ou vomissements depuis :",
    observations: "Nombre de selles par jour :\nSang dans les selles :\nFièvre :\nSignes de déshydratation :\nExamen abdominal :",
  }),
  gp("Infection urinaire", "consultation", {
    chiefComplaint: "Signes urinaires depuis :",
    observations: "Brûlures mictionnelles, pollakiurie :\nFièvre :\nDouleur lombaire :\nGrossesse possible :\nBandelette urinaire :",
  }),
  gp("Lombalgie", "consultation", {
    chiefComplaint: "Douleur lombaire depuis :\nCirconstances de début :",
    observations: "Irradiation :\nSignes d’alerte recherchés :\nExamen du rachis et neurologique :",
  }),
  gp("Céphalées", "consultation", {
    chiefComplaint: "Céphalées depuis :\nMode de début :",
    observations: "Caractéristiques de la douleur :\nSignes associés :\nSignes d’alerte recherchés :\nExamen neurologique :",
  }),
  gp("Éruption cutanée", "consultation", {
    chiefComplaint: "Éruption depuis :",
    observations: "Aspect et localisation :\nPrurit :\nFièvre :\nMédicaments récents :\nContage :",
  }),
];

export function starterNoteTemplates(specialties: readonly PracticeSpecialty[]): StarterNoteTemplate[] {
  return [
    ...(practisesDentistry(specialties) ? DENTAL : []),
    ...(practisesMedicine(specialties) ? MEDICAL : []),
    ...(specialties.includes("general_medicine") ? GENERAL_MEDICINE_NOTE_TEMPLATES : []),
  ];
}
