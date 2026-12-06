import { GENERAL_MEDICINE_COMPATIBLE_SPECIALTIES, PRACTICE_SPECIALTIES, practisesMedicine, type PracticeSpecialty } from "@/lib/practice-specialties";
import type { LocalizedText } from "../db/schema/_shared";

/**
 * Editable starter catalog seeded for new clinics.
 * PRICES ARE DEMONSTRATION VALUES ONLY (is_demo_price = true). They are not
 * official Algerian tariffs and must be replaced by the clinic during onboarding.
 */

type Unit = "procedure" | "tooth" | "surface" | "arch" | "quadrant" | "session" | "item";
type Anatomy = "none" | "tooth" | "surface" | "arch" | "quadrant";

export type StarterService = {
  code: string;
  name: LocalizedText;
  unit: Unit;
  anatomy: Anatomy;
  durationMin: number;
  /** Major units (DZD). Converted to minor units on insert. */
  demoPrice: number;
};

export type StarterCategory = {
  code: string;
  name: LocalizedText;
  /** Practitioners of this specialty see the category first in their pickers; null = shared by every specialty. */
  specialty: PracticeSpecialty | null;
  services: StarterService[];
};

const s = (
  code: string,
  fr: string,
  en: string,
  ar: string,
  demoPrice: number,
  durationMin = 30,
  unit: Unit = "procedure",
  anatomy: Anatomy = "none",
): StarterService => ({ code, name: { fr, en, ar }, unit, anatomy, durationMin, demoPrice });

const DENTAL_LIST: Array<Omit<StarterCategory, "specialty">> = [
  {
    code: "CONS",
    name: { fr: "Consultations et examens", en: "Consultations and examinations", ar: "الاستشارات والفحوصات" },
    services: [
      s("CONS-01", "Consultation", "Consultation", "استشارة", 1500, 20),
      s("CONS-02", "Consultation d'urgence", "Urgent consultation", "استشارة استعجالية", 2000, 20),
      s("CONS-03", "Examen bucco-dentaire", "Oral examination", "فحص الفم والأسنان", 1000, 15),
      s("CONS-04", "Visite de contrôle / suivi", "Follow-up visit", "زيارة متابعة", 1000, 15),
    ],
  },
  {
    code: "RAD",
    name: { fr: "Radiologie", en: "Radiography", ar: "الأشعة" },
    services: [
      s("RAD-01", "Radiographie rétro-alvéolaire", "Periapical radiograph", "صورة شعاعية داخل الفم", 800, 10, "item", "tooth"),
      s("RAD-02", "Radiographie panoramique", "Panoramic radiograph", "صورة بانورامية", 2500, 10, "item"),
    ],
  },
  {
    code: "PREV",
    name: { fr: "Prévention et hygiène", en: "Prevention and hygiene", ar: "الوقاية والنظافة" },
    services: [
      s("PREV-01", "Détartrage", "Scaling", "إزالة الجير", 4000, 30, "session"),
      s("PREV-02", "Polissage", "Polishing", "تلميع الأسنان", 2000, 20, "session"),
      s("PREV-03", "Application de fluor", "Fluoride application", "تطبيق الفلورايد", 1500, 15, "session"),
      s("PREV-04", "Scellement de sillons", "Fissure sealant", "سد الشقوق", 2000, 15, "tooth", "tooth"),
    ],
  },
  {
    code: "REST",
    name: { fr: "Soins conservateurs", en: "Restorative care", ar: "العلاج التحفظي" },
    services: [
      s("REST-01", "Composite 1 face", "Composite, 1 surface", "حشوة كومبوزيت سطح واحد", 4000, 30, "tooth", "surface"),
      s("REST-02", "Composite 2 faces", "Composite, 2 surfaces", "حشوة كومبوزيت سطحان", 5500, 40, "tooth", "surface"),
      s("REST-03", "Composite 3 faces ou plus", "Composite, 3+ surfaces", "حشوة كومبوزيت ثلاثة أسطح أو أكثر", 7000, 45, "tooth", "surface"),
      s("REST-04", "Ciment verre ionomère", "Glass ionomer restoration", "حشوة زجاجية شاردية", 3000, 25, "tooth", "surface"),
      s("REST-05", "Pansement provisoire", "Temporary filling", "حشوة مؤقتة", 1500, 15, "tooth", "tooth"),
    ],
  },
  {
    code: "ENDO",
    name: { fr: "Endodontie", en: "Endodontics", ar: "علاج الجذور" },
    services: [
      s("ENDO-01", "Traitement canalaire monoradiculée", "Root canal, single root", "علاج قناة الجذر - سن أحادي الجذر", 8000, 60, "tooth", "tooth"),
      s("ENDO-02", "Traitement canalaire biradiculée", "Root canal, two roots", "علاج قناة الجذر - سن ثنائي الجذر", 12000, 75, "tooth", "tooth"),
      s("ENDO-03", "Traitement canalaire pluriradiculée", "Root canal, multi-rooted", "علاج قناة الجذر - سن متعدد الجذور", 16000, 90, "tooth", "tooth"),
      s("ENDO-04", "Pulpotomie", "Pulpotomy", "بتر اللب", 4000, 30, "tooth", "tooth"),
      s("ENDO-05", "Retraitement canalaire", "Root canal retreatment", "إعادة علاج قناة الجذر", 18000, 90, "tooth", "tooth"),
    ],
  },
  {
    code: "SURG",
    name: { fr: "Chirurgie et extractions", en: "Surgery and extractions", ar: "الجراحة والقلع" },
    services: [
      s("SURG-01", "Extraction simple", "Simple extraction", "قلع بسيط", 2000, 30, "tooth", "tooth"),
      s("SURG-02", "Extraction chirurgicale", "Surgical extraction", "قلع جراحي", 6000, 45, "tooth", "tooth"),
      s("SURG-03", "Extraction dent de sagesse", "Wisdom tooth extraction", "قلع ضرس العقل", 10000, 60, "tooth", "tooth"),
    ],
  },
  {
    code: "PERIO",
    name: { fr: "Parodontologie", en: "Periodontics", ar: "علاج اللثة" },
    services: [
      s("PERIO-01", "Surfaçage radiculaire (par quadrant)", "Root planing (per quadrant)", "كشط وتسوية الجذور (لكل ربع)", 5000, 45, "quadrant", "quadrant"),
      s("PERIO-02", "Bilan parodontal", "Periodontal assessment", "تقييم اللثة", 2000, 30),
    ],
  },
  {
    code: "PROS",
    name: { fr: "Prothèse", en: "Prosthodontics", ar: "التركيبات" },
    services: [
      s("PROS-01", "Couronne céramo-métallique", "Porcelain-fused-to-metal crown", "تاج خزفي معدني", 25000, 60, "tooth", "tooth"),
      s("PROS-02", "Couronne zircone", "Zirconia crown", "تاج زيركونيا", 45000, 60, "tooth", "tooth"),
      s("PROS-03", "Élément de bridge", "Bridge unit", "عنصر جسر", 25000, 45, "tooth", "tooth"),
      s("PROS-04", "Couronne provisoire", "Temporary crown", "تاج مؤقت", 3000, 30, "tooth", "tooth"),
      s("PROS-05", "Inlay-core / faux moignon", "Post and core", "وتد وقلب", 8000, 45, "tooth", "tooth"),
      s("PROS-06", "Prothèse partielle amovible résine", "Removable partial denture (acrylic)", "طقم جزئي متحرك (راتنج)", 35000, 45, "arch", "arch"),
      s("PROS-07", "Prothèse complète (par arcade)", "Complete denture (per arch)", "طقم كامل (لكل فك)", 50000, 45, "arch", "arch"),
      s("PROS-08", "Réparation de prothèse", "Denture repair", "إصلاح الطقم", 5000, 30, "item"),
    ],
  },
  {
    code: "IMPL",
    name: { fr: "Implantologie", en: "Implantology", ar: "زراعة الأسنان" },
    services: [
      s("IMPL-01", "Pose d'implant", "Implant placement", "زرع سني", 120000, 90, "tooth", "tooth"),
      s("IMPL-02", "Couronne sur implant", "Implant-supported crown", "تاج على زرعة", 60000, 60, "tooth", "tooth"),
    ],
  },
  {
    code: "ORTHO",
    name: { fr: "Orthodontie", en: "Orthodontics", ar: "تقويم الأسنان" },
    services: [
      s("ORTHO-01", "Consultation d'orthodontie", "Orthodontic consultation", "استشارة تقويم", 2000, 30),
      s("ORTHO-02", "Appareil orthodontique fixe (par arcade)", "Fixed appliance (per arch)", "جهاز تقويم ثابت (لكل فك)", 80000, 90, "arch", "arch"),
      s("ORTHO-03", "Séance de contrôle orthodontique", "Orthodontic adjustment visit", "جلسة ضبط التقويم", 3000, 20, "session"),
    ],
  },
  {
    code: "ESTH",
    name: { fr: "Esthétique", en: "Aesthetic dentistry", ar: "تجميل الأسنان" },
    services: [s("ESTH-01", "Blanchiment", "Whitening", "تبييض الأسنان", 30000, 60, "session")],
  },
  {
    code: "PEDO",
    name: { fr: "Pédodontie", en: "Pediatric dentistry", ar: "طب أسنان الأطفال" },
    services: [
      s("PEDO-01", "Couronne pédiatrique préformée", "Pediatric preformed crown", "تاج جاهز للأطفال", 5000, 30, "tooth", "tooth"),
      s("PEDO-02", "Extraction dent temporaire", "Primary tooth extraction", "قلع سن لبني", 1500, 20, "tooth", "tooth"),
    ],
  },
];

export const STARTER_CATALOG: StarterCategory[] = DENTAL_LIST.map((category) => ({ ...category, specialty: "dentistry" }));

/**
 * Editable starting point for medical specialties (docs/SPECIALTIES.md). Demonstration prices only, never an official
 * tariff (no NGAP or CNAS until their source is provided). Each specialty has its own acts; certificates and reports
 * are shared by every medical specialty. Codes never repeat a dental code, so a clinic can practise both.
 */
export const MEDICAL_STARTER_CATALOG: StarterCategory[] = [
  {
    code: "MED-CONS",
    name: { fr: "Consultations", en: "Consultations", ar: "الاستشارات" },
    specialty: "general_medicine",
    services: [
      s("MED-CONS-01", "Première consultation", "Initial consultation", "استشارة أولى", 2000, 30),
      s("MED-CONS-02", "Consultation de suivi", "Follow-up consultation", "استشارة متابعة", 1500, 20),
      s("MED-CONS-03", "Consultation urgente", "Urgent consultation", "استشارة استعجالية", 2500, 20),
      s("MED-CONS-04", "Téléconsultation", "Teleconsultation", "استشارة عن بعد", 1500, 20),
    ],
  },
  {
    code: "MED-CARE",
    name: { fr: "Actes et soins", en: "Procedures and care", ar: "الإجراءات والرعاية" },
    specialty: "general_medicine",
    services: [
      s("MED-CARE-01", "Acte au cabinet", "In-clinic procedure", "إجراء في العيادة", 2000, 30),
      s("MED-CARE-02", "Pansement", "Dressing", "ضماد", 1000, 15),
      s("MED-CARE-03", "Injection", "Injection", "حقن", 800, 10),
      s("MED-CARE-04", "Visite à domicile", "Home visit", "زيارة منزلية", 4000, 45),
    ],
  },
  {
    code: "PED",
    name: { fr: "Pédiatrie", en: "Paediatrics", ar: "طب الأطفال" },
    specialty: "pediatrics",
    services: [
      s("PED-01", "Consultation pédiatrique", "Paediatric consultation", "استشارة طب الأطفال", 2000, 30),
      s("PED-02", "Consultation du nourrisson", "Infant check-up", "فحص الرضيع", 2000, 30),
      s("PED-03", "Suivi de croissance", "Growth check", "متابعة النمو", 1500, 20),
      s("PED-04", "Vaccination", "Vaccination", "تلقيح", 1000, 15),
      s("PED-05", "Nébulisation", "Nebuliser treatment", "جلسة إرذاذ", 800, 20, "session"),
      s("PED-06", "Consultation urgente", "Urgent consultation", "استشارة استعجالية", 2500, 20),
    ],
  },
  {
    code: "GYN",
    name: { fr: "Gynécologie-obstétrique", en: "Gynaecology and obstetrics", ar: "أمراض النساء والتوليد" },
    specialty: "gynecology_obstetrics",
    services: [
      s("GYN-01", "Consultation gynécologique", "Gynaecology consultation", "استشارة أمراض النساء", 2500, 30),
      s("GYN-02", "Consultation prénatale", "Antenatal visit", "فحص ما قبل الولادة", 2500, 30),
      s("GYN-03", "Échographie obstétricale", "Obstetric ultrasound", "تصوير الحمل بالصدى", 3000, 20),
      s("GYN-04", "Échographie pelvienne", "Pelvic ultrasound", "تصوير الحوض بالصدى", 2500, 20),
      s("GYN-05", "Frottis cervico-vaginal", "Cervical smear", "مسحة عنق الرحم", 2000, 15),
      s("GYN-06", "Pose de stérilet", "IUD insertion", "تركيب اللولب", 5000, 30),
      s("GYN-07", "Colposcopie", "Colposcopy", "تنظير عنق الرحم", 4000, 30),
      s("GYN-08", "Monitoring fœtal", "Fetal monitoring", "مراقبة نبض الجنين", 2000, 30),
    ],
  },
  {
    code: "CARD",
    name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    specialty: "cardiology",
    services: [
      s("CARD-01", "Consultation de cardiologie", "Cardiology consultation", "استشارة أمراض القلب", 3000, 30),
      s("CARD-02", "Électrocardiogramme (ECG)", "Electrocardiogram (ECG)", "تخطيط القلب الكهربائي", 1500, 15),
      s("CARD-03", "Échocardiographie", "Echocardiography", "تصوير القلب بالصدى", 5000, 30),
      s("CARD-04", "Holter ECG 24 h", "24-hour Holter ECG", "هولتر القلب 24 ساعة", 7000, 20),
      s("CARD-05", "MAPA 24 h", "24-hour blood pressure monitoring", "مراقبة ضغط الدم 24 ساعة", 6000, 20),
      s("CARD-06", "Épreuve d'effort", "Exercise stress test", "اختبار الجهد", 8000, 45),
      s("CARD-07", "Écho-Doppler vasculaire", "Vascular Doppler ultrasound", "الدوبلر الوعائي", 5000, 30),
    ],
  },
  {
    code: "DERM",
    name: { fr: "Dermatologie", en: "Dermatology", ar: "الأمراض الجلدية" },
    specialty: "dermatology",
    services: [
      s("DERM-01", "Consultation de dermatologie", "Dermatology consultation", "استشارة الأمراض الجلدية", 2500, 20),
      s("DERM-02", "Dermoscopie", "Dermoscopy", "تنظير الجلد", 2000, 20),
      s("DERM-03", "Cryothérapie", "Cryotherapy", "العلاج بالتبريد", 2000, 15, "session"),
      s("DERM-04", "Biopsie cutanée", "Skin biopsy", "خزعة جلدية", 5000, 30),
      s("DERM-05", "Exérèse de lésion", "Lesion excision", "استئصال آفة جلدية", 10000, 45),
      s("DERM-06", "Peeling", "Chemical peel", "تقشير كيميائي", 6000, 45, "session"),
      s("DERM-07", "Laser", "Laser treatment", "العلاج بالليزر", 8000, 30, "session"),
    ],
  },
  {
    code: "OPH",
    name: { fr: "Ophtalmologie", en: "Ophthalmology", ar: "طب العيون" },
    specialty: "ophthalmology",
    services: [
      s("OPH-01", "Consultation d'ophtalmologie", "Ophthalmology consultation", "استشارة طب العيون", 2500, 20),
      s("OPH-02", "Mesure de la réfraction", "Refraction test", "قياس النظر", 1000, 15),
      s("OPH-03", "Fond d'œil", "Fundus examination", "فحص قاع العين", 1500, 15),
      s("OPH-04", "Tonométrie", "Eye pressure test", "قياس ضغط العين", 800, 10),
      s("OPH-05", "Champ visuel", "Visual field test", "فحص المجال البصري", 3000, 30),
      s("OPH-06", "OCT", "Optical coherence tomography (OCT)", "التصوير المقطعي البصري (OCT)", 5000, 20),
      s("OPH-07", "Adaptation de lentilles de contact", "Contact lens fitting", "تركيب العدسات اللاصقة", 3000, 30),
    ],
  },
  {
    code: "ORL",
    name: { fr: "ORL", en: "ENT", ar: "أنف وأذن وحنجرة" },
    specialty: "otolaryngology",
    services: [
      s("ORL-01", "Consultation ORL", "ENT consultation", "استشارة الأنف والأذن والحنجرة", 2500, 20),
      s("ORL-02", "Audiométrie", "Hearing test", "تخطيط السمع", 2000, 30),
      s("ORL-03", "Tympanométrie", "Tympanometry", "قياس ضغط الأذن الوسطى", 1500, 15),
      s("ORL-04", "Nasofibroscopie", "Nasal endoscopy", "تنظير الأنف", 3000, 20),
      s("ORL-05", "Lavage d'oreille", "Ear irrigation", "غسل الأذن", 1000, 15),
      s("ORL-06", "Adaptation d'appareil auditif", "Hearing aid fitting", "تركيب السماعة الطبية", 3000, 45),
    ],
  },
  {
    code: "ENDOC",
    name: { fr: "Endocrinologie-diabétologie", en: "Endocrinology and diabetes", ar: "الغدد الصماء والسكري" },
    specialty: "endocrinology",
    services: [
      s("ENDOC-01", "Consultation d'endocrinologie", "Endocrinology consultation", "استشارة الغدد الصماء", 3000, 30),
      s("ENDOC-02", "Consultation de diabétologie", "Diabetes consultation", "استشارة السكري", 2500, 30),
      s("ENDOC-03", "Séance d'éducation thérapeutique", "Diabetes education session", "جلسة تثقيف علاجي", 1500, 45, "session"),
      s("ENDOC-04", "Échographie thyroïdienne", "Thyroid ultrasound", "تصوير الغدة الدرقية بالصدى", 3000, 20),
      s("ENDOC-05", "Examen du pied diabétique", "Diabetic foot examination", "فحص القدم السكرية", 1500, 20),
      s("ENDOC-06", "Pose de capteur de glucose", "Glucose sensor fitting", "تركيب جهاز قياس السكر المستمر", 2000, 20),
    ],
  },
  {
    code: "KINE",
    name: { fr: "Kinésithérapie", en: "Physiotherapy", ar: "العلاج الطبيعي" },
    specialty: "physiotherapy",
    services: [
      s("KINE-01", "Bilan kinésithérapique", "Physiotherapy assessment", "تقييم العلاج الطبيعي", 2000, 45),
      s("KINE-02", "Séance de rééducation", "Rehabilitation session", "جلسة إعادة التأهيل", 1500, 45, "session"),
      s("KINE-03", "Kinésithérapie respiratoire", "Respiratory physiotherapy", "العلاج التنفسي", 1500, 30, "session"),
      s("KINE-04", "Massage thérapeutique", "Therapeutic massage", "تدليك علاجي", 1500, 30, "session"),
      s("KINE-05", "Électrothérapie", "Electrotherapy", "العلاج الكهربائي", 1000, 20, "session"),
      s("KINE-06", "Ondes de choc", "Shockwave therapy", "العلاج بالموجات الصدمية", 3000, 20, "session"),
      s("KINE-07", "Forfait 10 séances", "10-session package", "باقة 10 جلسات", 13000, 45, "item"),
    ],
  },
  {
    code: "PSY",
    name: { fr: "Psychiatrie et psychologie", en: "Psychiatry and psychology", ar: "الطب النفسي وعلم النفس" },
    specialty: "psychiatry",
    services: [
      s("PSY-01", "Consultation de psychiatrie", "Psychiatry consultation", "استشارة الطب النفسي", 3000, 45),
      s("PSY-02", "Consultation de suivi", "Follow-up consultation", "استشارة متابعة", 2500, 30),
      s("PSY-03", "Séance de psychothérapie", "Psychotherapy session", "جلسة علاج نفسي", 3000, 50, "session"),
      s("PSY-04", "Bilan psychologique", "Psychological assessment", "تقييم نفسي", 5000, 90),
      s("PSY-05", "Thérapie de couple ou familiale", "Couple or family therapy", "علاج زوجي أو عائلي", 4000, 60, "session"),
    ],
  },
  {
    code: "IMG",
    name: { fr: "Radiologie et imagerie", en: "Radiology and imaging", ar: "الأشعة والتصوير الطبي" },
    specialty: "radiology",
    services: [
      s("IMG-01", "Radiographie standard", "Plain X-ray", "تصوير بالأشعة السينية", 1500, 15),
      s("IMG-02", "Échographie abdominale", "Abdominal ultrasound", "تصوير البطن بالصدى", 3000, 20),
      s("IMG-03", "Échographie des parties molles", "Soft-tissue ultrasound", "تصوير الأنسجة الرخوة بالصدى", 2500, 20),
      s("IMG-04", "Mammographie", "Mammography", "تصوير الثدي بالأشعة", 4000, 20),
      s("IMG-05", "Scanner (TDM)", "CT scan", "التصوير المقطعي (سكانير)", 12000, 20),
      s("IMG-06", "IRM", "MRI", "التصوير بالرنين المغناطيسي", 25000, 45),
      s("IMG-07", "Panoramique dentaire", "Dental panoramic X-ray", "صورة بانورامية للأسنان", 2000, 15),
      s("IMG-08", "Ostéodensitométrie", "Bone density scan", "قياس كثافة العظام", 5000, 20),
    ],
  },
  {
    code: "LAB",
    name: { fr: "Analyses de laboratoire", en: "Laboratory tests", ar: "التحاليل المخبرية" },
    specialty: "laboratory",
    services: [
      s("LAB-01", "Prélèvement sanguin", "Blood sample", "سحب الدم", 300, 10),
      s("LAB-02", "FNS", "Full blood count", "تعداد الدم الكامل (FNS)", 800, 5),
      s("LAB-03", "Glycémie à jeun", "Fasting blood glucose", "نسبة السكر في الدم على الريق", 300, 5),
      s("LAB-04", "HbA1c", "HbA1c", "الهيموغلوبين السكري (HbA1c)", 1500, 5),
      s("LAB-05", "Bilan lipidique", "Lipid panel", "تحليل الدهون", 1500, 5),
      s("LAB-06", "Bilan rénal (urée, créatinine)", "Kidney function (urea, creatinine)", "وظائف الكلى (اليوريا، الكرياتينين)", 800, 5),
      s("LAB-07", "Bilan hépatique", "Liver function tests", "وظائف الكبد", 1500, 5),
      s("LAB-08", "TSH", "TSH", "هرمون TSH", 1500, 5),
      s("LAB-09", "ECBU", "Urine culture", "زرع البول (ECBU)", 1500, 5),
      s("LAB-10", "β-hCG", "β-hCG pregnancy test", "اختبار الحمل في الدم (β-hCG)", 1500, 5),
    ],
  },
  {
    code: "OTH",
    name: { fr: "Consultations et actes", en: "Consultations and procedures", ar: "الاستشارات والإجراءات" },
    specialty: "other",
    services: [
      s("OTH-01", "Consultation", "Consultation", "استشارة", 2000, 30),
      s("OTH-02", "Consultation de suivi", "Follow-up consultation", "استشارة متابعة", 1500, 20),
      s("OTH-03", "Acte au cabinet", "In-clinic procedure", "إجراء في العيادة", 2000, 30),
    ],
  },
  {
    code: "MED-DOC",
    name: { fr: "Documents médicaux", en: "Medical documents", ar: "الوثائق الطبية" },
    specialty: null,
    services: [
      s("MED-DOC-01", "Certificat médical", "Medical certificate", "شهادة طبية", 1000, 10),
      s("MED-DOC-02", "Compte rendu", "Medical report", "تقرير طبي", 1000, 15),
    ],
  },
];

/** Every starter list, dental and medical, for the catalogue's "add a starter list" action and the tests. */
export const ALL_STARTER_CATEGORIES: readonly StarterCategory[] = [...STARTER_CATALOG, ...MEDICAL_STARTER_CATALOG];

/**
 * Price lists a clinic starts with: each of its specialties brings its own categories (in the canonical specialty
 * order), and any medical specialty adds the shared medical documents.
 */
export function starterCatalogFor(specialties: readonly string[]): StarterCategory[] {
  const scope = new Set(specialties);
  if (specialties.some((key) => GENERAL_MEDICINE_COMPATIBLE_SPECIALTIES.includes(key as PracticeSpecialty))) {
    scope.add("general_medicine");
  }
  const chosen = PRACTICE_SPECIALTIES.filter((key) => scope.has(key));
  return [
    ...chosen.flatMap((key) => ALL_STARTER_CATEGORIES.filter((category) => category.specialty === key)),
    ...(practisesMedicine(specialties) ? ALL_STARTER_CATEGORIES.filter((category) => category.specialty === null) : []),
  ];
}
