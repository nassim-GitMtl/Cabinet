# Medical feature catalogue — general practice and every specialty

Complete list of what a medical clinic needs in Cuspide, written at the user's request of 2026-12-04 ("the perfect
medical software for the generalist with all functionalities, then for each specialty its extra modules"). It
completes `docs/SPECIALTIES.md` (architecture, module contract, delivery order) and follows every rule of
`AGENTS.md`. Build items in the order of `docs/STATUS.md`; an item becomes ✅ only with tests.

Legend: ✅ built · 🟡 partly built · ⬜ to build · 📄 needs an official source from the user · 🔌 needs a real
external connection (until it exists the product prints documents and imports files; nothing is simulated).

## 0. Rules for every medical module

- The software records, calculates and reminds. It never diagnoses, never prescribes by itself, never fills a dose
  without the clinician's confirmation. Every score, formula and threshold shows its formula and source.
- Signed records, issued certificates, printed prescriptions and validated reports are immutable; a correction is a
  new linked version with a reason. Nothing clinical is deleted.
- French and Arabic on every printout; Algeria by default (DZD, Africa/Algiers, 69 wilayas, CNAS/CASNOS, Chifa).
- Confidentiality levels: normal, restricted (named staff), author-only (psychotherapy notes). No staff, admin or
  emergency bypass. Law 18-07 (ANPDP) applies to every screen and export.
- Each specialty is a paid module (price per module 📄 open question); a clinic can hold several.

## 1. Shared medical core (every medical clinic, the generalist first)

### 1.1 Patient file
- ✅ Identity in Latin and Arabic script, exact or approximate birth date, sex, contacts, address, preferred language.
- ✅ Duplicate check at creation; patient number; QR identity card; archived/deceased states.
- ✅ Family links, guardians and legal representative; delegated family access in the portal.
- ✅ Safety alerts (medical, allergy, medication, administrative) with severity, shown on every clinical screen.
- ✅ Problem list and diagnoses (session 98); ✅ vitals with trends and BMI; ✅ chronic follow-up programmes.
- ✅ Private documents and images with before/after comparison.
- ✅ Insurance (session 105): CNAS, CASNOS, military fund, private insurer or company convention; insured number, Chifa card number,
  insured person vs beneficiary (ayant droit), 100 % chronic-disease coverage with its end date 📄.
- ✅ Structured allergies and intolerances: substance, reaction, severity, certainty, source, date.
- ✅ Structured history (antécédents): medical, surgical (with dates), family (relative + condition), obstetric
  summary, lifestyle (tobacco in pack-years, chemma/smokeless tobacco, alcohol, activity, diet, sleep), occupation
  and exposures, social situation (lives alone, caregiver).
- ✅ Current medication list built from prescriptions plus treatments from other doctors (start, stop, prescriber).
- ✅ Blood group and Rh; organ/device implants list (shared with cardiology, orthopaedics).
- ⬜ Patient photo (consented) for identification.
- ⬜ One-page printable summary (identity, alerts, problems, treatments, last vitals, vaccinations).
- ⬜ Timeline of encounters, documents, results and prescriptions, filtered by the viewer's rights.

### 1.2 Agenda, reception and communication
- ✅ Multi-practitioner agenda with colours, appointment types, rooms, working hours, time off, online booking
  links and requests, cancellation waitlist with offers, two-way WhatsApp reminders, reception queue and
  waiting-room display with urgent priority, multi-site.
- 🟡 Resources per specialty (consultation room, ultrasound, ECG station, cubicle…): vocabulary exists, booking by
  resource type ⬜.
- ⬜ Recurring series (physiotherapy, dialysis, psychotherapy, injections) with one booking action.
- ⬜ Preparation instructions per exam type sent with the reminder (fasting, full bladder, stop a medicine).
- ⬜ Home visits: address, wilaya, travel fee, visit list for the day.
- ⬜ SMS reminders 🔌; ⬜ teleconsultation with video link and recorded consent (legal framework to confirm) 🔌.

### 1.3 Consultation (encounter)
- ✅ One encounter per visit appointment, opened by the first record of the visit.
- ✅ Notes with templates, draft → signed → amendment; SOAP and chronic follow-up templates.
- ⬜ Reason for visit (motif) from a clinic list plus free text.
- ⬜ Examination by system (general, cardiovascular, respiratory, abdominal, neurological, ENT, skin,
  musculoskeletal, psychological) with a per-system "normal" shortcut the clinician confirms.
- ✅ Encounter closing with attestation once every note is signed, co-signature of a note written by a member who
  cannot sign (resident → senior), notes added after closing shown as addenda; a closed visit never reopens (session 107).
- ⬜ Encounter summary printed or sent to the patient; visit billing from the encounter in one step.
- ⬜ Informative range marks on vitals (thresholds set by the clinic, never a diagnosis).
- ⬜ Specialty measurement types registered by modules (audiogram, refraction, fundal height…).
- 📄 ICD-10 search with French and Arabic labels; ⬜ favourite diagnoses per doctor.
- ⬜ Calculators with formula and source: body surface area, eGFR (CKD-EPI), creatinine clearance (Cockcroft-Gault),
  QTc, due date and gestational age, mg/kg dose, unit conversions (glucose mmol/L ↔ g/L, creatinine µmol/L ↔ mg/L).

### 1.4 Prescriptions (ordonnances)
- 📄 Algerian medicine nomenclature: DCI, brand, form, strength, packaging, reimbursable flag, reference tariff.
- 🟡 Lines: medicine (from the list or free text), structured dosage (dose, frequency, timing vs meals, route,
  duration), quantity, "non substituable", number of renewals, free-text advice (session 101: free text only until
  the list is provided).
- ✅ Favourites and prescription templates per doctor ("angine adulte", "HTA initiale"); renew a previous one
  (session 101).
- 🟡 Warnings only: allergy match, same DCI twice, pregnancy/breastfeeding, child or elderly age, low eGFR when
  recorded; interactions from a licensed database 📄🔌 (session 101: allergy and duplicate by name, pregnancy,
  age; eGFR and interactions still to come).
- 🟡 Printing A5/A4 FR/AR: clinic header, doctor block (name, specialty, registration number 📄 format, signature and
  stamp image), patient name, age and weight for children, date, number, verification QR (session 101: all but the
  registration number and the signature image).
- ✅ Numbered and immutable once printed; cancellation with a reason; renewal creates a new prescription (session 101).
- 🟡 Typed prescriptions: laboratory tests, imaging, physiotherapy (number of sessions), home nursing care,
  glasses, contact lenses, hearing aids, medical devices/orthoses, oxygen, speech therapy (session 101: all of them as
  named lines with their own fields; glasses per eye and PD as structured values still to come).
- ✅ Public verification page from the QR: issuer, date, number and status only, never the content (session 101).
- ⬜ Published to the patient portal or sent as PDF by WhatsApp with consent.

### 1.5 Certificates, letters and medico-legal documents
- 🟡 Template editor with placeholders per clinic (session 100: built-in FR/AR/EN texts plus clinic copies per kind
  and language, switched off rather than deleted); numbered yearly register; immutable once issued (cancel or replace
  with a reason); FR/AR/EN print with the frozen clinic identity; verification QR and public check page.
  Still to build: templates per specialty; reprint marked "duplicata" (needs a reliable print event).
- 🟡 Certificates commonly issued in Algeria (session 100 built, with the clinic's free wording until official models
  arrive: sick leave with start, length, end date and extension flag; fitness; physical and mental fitness; sport;
  school; descriptive injury with ITT days; pregnancy; attendance; vaccination as free text):
  - sick leave and its extension (CNAS model 📄);
  - good health / general fitness; work hiring and periodic aptitude;
  - sport (club licence, competition) and school sport exemption;
  - school, crèche and university (aptitude, justified absence);
  - driving licence medical certificate (official model 📄);
  - prenuptial certificate (certificat prénuptial, official model 📄);
  - descriptive injury certificate with ITT days (coups et blessures) — exact wording kept, correction only by a
    new linked certificate;
  - pregnancy and maternity leave (model 📄);
  - vaccination, including the meningococcal certificate for Hajj/Umrah;
  - attendance (patient or accompanying person);
  - death certificate with its confidential medical part (official model 📄);
  - mandatory disease declaration (maladies à déclaration obligatoire, list and form 📄).
- 🟡 Letters: referral (lettre d'orientation) and consultation report built (session 100); reply to a referrer,
  hospitalisation request, medical summary for travel and convocation can be written as clinic templates of the
  "report" or "other" kind until they get their own kinds.
- ⬜ CNAS/CASNOS care sheet (feuille de soins) printing 📄; Chifa third-party payment 🔌.

### 1.6 Orders and results
- 🟡 Laboratory orders with panels (NFS, glycémie, HbA1c, bilan lipidique, créatinine, TSH…), urgency,
  clinical information, chosen external laboratory (session 106: built-in panels as quick-add lines on the biology
  prescription; panels defined by the clinic still to build).
- ✅ Imaging orders (X-ray, ultrasound, CT, MRI, mammography) with the clinical question (session 106).
- ✅ Tracking: ordered → sample/appointment → result received → reviewed by the doctor → patient informed (session 106).
- ✅ Result entry: structured values with unit and reference range, informative abnormal mark, PDF or photo of the
  paper report, trends and charts per analyte (session 106; corrections are new versions).
- ✅ "Results to review" and "overdue results" lists; acknowledgement by the ordering doctor (session 106, `/results`).
- 🔌 Import from partner laboratories (HL7, structured PDF, e-mail) once a real partner exists.

### 1.7 Referrals and correspondents
- ✅ Private directory of correspondents (doctors, hospitals, laboratories, imaging centres; specialty, wilaya,
  contacts); distinct from the paid professional directory ✅ (session 106).
- ✅ Outgoing referral with letter, attachments and status (sent, seen, report received) (session 106).
- ✅ Incoming referral with scanned letter; referring doctor recorded (acquisition source ✅ exists) (session 106).
- ✅ Internal referral between specialties of a polyclinic, report sent back (session 106).

### 1.8 Vaccination
- 📄 National vaccination calendar (children and adults).
- 🟡 Dose record: vaccine, lot, expiry, site, route, person who vaccinated; due/late status; catch-up plan
  confirmed by the clinician; reminders to the patient or guardian; vaccination card and certificate (session 107:
  doses, next dose set by the clinician with due/late status, reminders in Relances, printable card; a vaccination
  certificate can be written as a medical document; due doses from the national calendar wait for it 📄).
- 🟡 Adverse event after immunisation: reaction recorded on the dose ✅ (session 107); official report form 📄.
- 🟡 Vaccine stock by lot and expiry (inventory ✅); ⬜ refrigerator temperature log (cold chain).

### 1.9 Chronic care and prevention
- ✅ Follow-up programmes (hypertension, type 2 diabetes, asthma/COPD, dyslipidaemia, thyroid, anticoagulant therapy,
  other) with goals,
  plan, next review, pause/resume/complete, overdue mark.
- ✅ Programme indicators: checks due per programme (general medicine module, session 109: checks scheduled on a
  plan, frequency chosen by the clinician, done date and short result, next date from the last check done, stop,
  entered in error); targets set by the clinician per plan (office and home BP, HbA1c, fasting glucose, LDL, TSH,
  weight, INR range) with the last value against them, taken from vitals, final lab results, home BP series, the INR
  log or a check result typed as a plain number (session 110).
- 🟡 "Due and overdue patients" list: ✅ checks and INR tests late or due within 30 days across the clinic, by
  practitioner (sessions 109–110); ⬜ grouped WhatsApp reminders.
- ⬜ Screening reminders by explainable rules (age, sex, risk) from a validated source 📄, rule shown on screen.
- ⬜ CNAS chronic-disease coverage protocol document 📄; attending-doctor (médecin traitant) declaration 📄.

### 1.10 In-clinic procedures and nursing
- ✅ Act catalogue with prices per practitioner; ✅ starter list per specialty, pickers scoped to the practitioner's
  specialties, tooth/surface pricing only for dental acts (session 102); 📄 official act codes (NGAP).
- ⬜ Procedure report templates: suture, abscess drainage, joint infiltration, ECG recording, nebulisation,
  injection, dressing, stitch removal, ear irrigation, IUD/implant insertion.
- ⬜ Nursing worklist: care ordered by the doctor, done and signed by the nurse, consumables traced (inventory ✅).
- ✅ Sterilisation traceability reusable for medical instruments.

### 1.11 Billing (medical specifics)
- ✅ Estimates, invoices, payments, credit notes, refunds, cash sessions, payment schedules, practitioner fees.
- ⬜ Free follow-up visit within N days (clinic rule), shown at billing.
- ⬜ Company and insurer conventions: tariff per convention, third-party share, monthly statement to the company.
- 📄 Conventional (CNAS) tariffs next to clinic tariffs; 🔌 Chifa electronic claims.
- 🔌 Card payment (CIB/Edahabia) and online payment; BaridiMob receipts recorded today.

### 1.12 Patient portal (medical)
- ✅ Account, appointments, questionnaires, journey, family access.
- ⬜ Explicit publication of prescriptions, certificates, results, reports, vaccination card, growth chart,
  pregnancy timeline, images.
- ⬜ Pre-visit questionnaire per specialty and visit type (questionnaire engine ✅; medical clinics get a starter
  health questionnaire without dental wording, session 109).
- ⬜ Non-urgent messages to the clinic with a clear "not for emergencies" notice (optional per clinic).

### 1.13 Management, compliance and statistics
- ✅ Roles (several per person), MFA, audit and change logs, multi-site, offline clinic computer, backups.
- 🟡 Medical starter roles per specialty; ⬜ resident with co-signature, nurse, midwife, medical secretary rights.
- ⬜ Law 18-07: export of a patient's record on request, patient-visible access log.
- ⬜ Statistics: consultations per doctor and day, new vs returning patients, top diagnoses, chronic cohorts,
  certificates issued, weekly epidemiological counts for declarable diseases 📄.
- ⬜ Registers: acts, certificates, prescriptions (numbered, searchable, printable).

## 2. General medicine module (médecine générale)

- **Patient profile**: everything of 1.1 plus attending-doctor status 📄, ✅ preventive history (session 115: last date
  and result of each screening as reported, approximate dates, log), autonomy for elderly patients.
- ✅ **Visit templates** (session 112, note templates with headings only): acute consultation (SOAP), chronic
  follow-up, yearly check-up (bilan de santé), certificate visit, prescription renewal, home visit, pre-operative
  check, travel consultation, Ramadan fasting assessment. ⬜ A faster renewal path than a note (prescription copy).
- 🟡 **Clinical templates editable by the clinic** (not automatic): ✅ fever, sore throat, cough, gastroenteritis,
  urinary infection, low back pain, headache, skin rash as note templates the clinic edits in Settings → Note
  templates (session 112); ✅ the McIsaac score calculator with its formula and source, kept with the visit (session
  113).
- **Chronic programmes in detail** (🟡 session 109: every programme can schedule its checks, the usual ones offered first —
  the frequency stays the clinician's; session 110: clinician targets on every plan, the usual ones offered first;
  ⬜ the other logs and plans below):
  - hypertension: ✅ clinician targets (office and home), ✅ home BP log (series of readings with date, morning or
    evening, pulse; mean against the home target), visit rhythm, yearly checklist (creatinine, potassium, lipids,
    glucose, ECG);
  - type 2 diabetes: HbA1c every 3 months, yearly foot exam (monofilament), eye exam, eGFR and UACR, lipids,
    ✅ education (session 114: sessions with topics, topics covered), ✅ Ramadan fasting plan (session 114: per Hijri
    year, risk category chosen with its reference, advice, treatment changes, monitoring, when to break the fast; dates
    from the Umm al-Qura calendar; reminder in the visit) — official risk score 📄, printed plan ⬜;
  - asthma/COPD: control questionnaire whose licence allows it 📄, peak flow, inhaler technique check, ✅ exacerbation
    log (session 113: severity, trigger, treatment, oral corticosteroids, emergency visit, hospital stay; 12-month
    count), flu and pneumococcal vaccination;
  - dyslipidaemia, thyroid (TSH and dose changes), obesity (weight, waist, goals);
  - chronic kidney disease: eGFR trend and stage by formula, kidney warning on prescriptions;
  - ✅ vitamin K antagonist anticoagulation (session 110): INR log with dose, target range kept with each entry,
    next INR date in the clinic's due list;
  - elderly: falls, ✅ number of medicines and medication review (session 115: current-treatment count taken from the
    list, review log with changes and next date, polypharmacy note from 5 treatments with its WHO source, reminder in
    the visit), licence-free autonomy scale.
- **Prevention**: adult vaccination 📄, screening reminders 📄, cardiovascular risk score once a validated source is
  chosen 📄.
- **Small procedures**: from 1.10 with their reports and consumables.
- **Documents**: all certificates and letters of 1.5; the most used ones one click away.
- ✅ **Dashboard** (session 111, on the clinic dashboard while general medicine is the active specialty): today's
  patients, results to review, notes to co-sign and drafts, consultations left open (closable there), chronic checks
  and INR due or late, vaccine reminders, documents issued this month by kind, frequent visit diagnoses over 90 days.
- **Billing**: consultation, home visit, acts, free follow-up rule, conventions.

## 3. Specialty modules

Each module adds to the core: patient profile, visit templates, exams and measurements, scores (formula + source),
procedures, documents and typed prescriptions, follow-up programmes and reminders, resources and devices, alerts
it publishes, portal publications, dashboard figures, device adapters (🔌, documented only).

### 3.1 Dentistry (the existing product)
- ✅ FDI odontogram and findings, notes, treatment plans and estimates, procedures, images and before/after,
  sterilisation, recall, consumables traceability, practitioner fees, visit cockpit.
- ✅ Primary and mixed dentition chart: chart from the age or the practitioner's choice, eruption and shed primary
  teeth as findings (session 108).
- ✅ Periodontal chart: six sites per tooth, probing depth, recession, bleeding, plaque, mobility, furcation;
  comparison between two charts; signed charts frozen, print (session 108).
- ⬜ Orthodontics: records (photos, cephalometric uploads), appliance, monthly adjustments, aligner series, retention.
- ⬜ Implantology: implant registry (brand, lot, diameter, length, torque, date), prosthetic components, follow-up.
- ✅ Endodontic record: canals, working lengths, master file, sessions with irrigants, medication and obturation
  materials, linked procedures; completion marks the tooth chart (session 108).
- ⬜ Prosthesis laboratory cases: order, shade, due date, status, cost.
- ⬜ Dental prescriptions and certificates through the core; CBCT viewer after the storage decision.

### 3.2 Paediatrics
- Profile: term, birth weight, length and head circumference, Apgar, delivery mode, neonatal problems, feeding,
  health booklet number, guardians.
- Growth: WHO standards 0–5 years and references 5–19 (weight, length/height, head circumference, BMI-for-age) with
  percentiles and z-scores, corrected age for prematurity, target height from parents (formula shown).
- Development milestones checklist by age (source 📄), confirmed by the clinician.
- Systematic check-ups at the ages of the national health booklet 📄, each with its template.
- Vaccination: national calendar 📄, catch-up, reminders to guardians, certificate, school vaccination.
- Prescriptions: mg/kg/day help with maximum dose, syrup volume from concentration, age contraindication warnings.
- Follow-ups: neonatal jaundice values, vitamin D/iron prophylaxis reminders 📄, asthma, allergies, epilepsy.
- Documents: crèche/school/sport aptitude, vaccination certificate, booklet summary.
- Adolescents: optional confidential note level.
- Portal: growth chart and vaccination status for guardians. Dashboard: vaccines and check-ups due this week.
- Alerts published: prematurity, chronic condition, severe allergy.

### 3.3 Gynaecology and obstetrics
- Profile: gravidity/parity, births and their mode, pregnancy losses, caesareans, menstrual history, contraception
  (method, start, next change), smear and HPV history, mammography, blood group and Rh, menopause and HRT.
- Pregnancy record: LMP and/or dating ultrasound → due date and gestational age (formula shown) on every screen;
  visit plan by trimester (national protocol 📄); per visit weight, BP, fundal height, fetal heart, oedema, urine
  dipstick, movements; labs checklist (group/Rh, antibody screening, toxoplasmosis, rubella, syphilis, HBV, HIV,
  NFS, glucose tolerance at 24–28 weeks, urine); anti-D prophylaxis tracking for Rh-negative women; risk factors and
  high-risk flag; referral to maternity; birth plan; postpartum visit, breastfeeding, contraception after birth.
- Ultrasound reports: first trimester (CRL dating, nuchal translucency), morphology, growth with biometry (BPD, HC,
  AC, FL, estimated weight with formula and reference curves 📄), Doppler; images attached.
- Gynaecology: consultation templates, breast and pelvic exam, pelvic ultrasound report, colposcopy with images,
  procedures (IUD, implant insertion/removal with lot, biopsy), smear result tracking with recall.
- Fertility: couple record (linked partner), cycle monitoring (follicles by day), hormone results, ovulation
  induction log, semen analysis results, referral for assisted reproduction.
- Menopause: symptom follow-up with a licence-free scale, HRT follow-up, bone density results.
- Documents: pregnancy and maternity leave certificates 📄, ultrasound reports with images, prenuptial part.
- Confidentiality: restricted level available. Resources: ultrasound room; ultrasound DICOM import 🔌.
- Alerts published: pregnant (with term), Rh negative, breastfeeding.
- Portal: pregnancy timeline, next visits, published images. Dashboard: pregnancies by term, glucose test due,
  anti-D due, postpartum visits due, smears overdue.

### 3.4 Cardiology
- Profile: risk factors, cardiac history (infarction, stents with date and type, bypass, valve surgery and prosthesis
  type, arrhythmias), device registry (pacemaker/ICD brand, model, serial, implant date, checks).
- Exams: ECG (file + structured rhythm, rate, PR, QRS, QTc with formula, axis, conclusion); echocardiography
  structured report (dimensions, LVEF and method, valves, pulmonary pressure) with reference values 📄; stress test
  (protocol, METs, % maximal heart rate, symptoms, ST changes); Holter ECG and ambulatory BP reports; vascular
  Doppler report.
- Scores with formula and source: CHA2DS2-VASc, HAS-BLED, NYHA class, cardiovascular risk once validated 📄.
- Follow-ups: anticoagulation (INR log, target, next date), heart failure (weight log, symptoms, NT-proBNP, diuretic
  changes), after infarction, device checks schedule.
- Documents: pre-operative cardiac letter, athlete certificate with ECG, reports to referrers.
- Resources: ECG station, echo room, treadmill; Holter/ABPM device loans (who has it, return date).
- Adapters: ECG file import (PDF/XML), echo DICOM 🔌.
- Alerts published: anticoagulant, pacemaker/ICD (MRI risk), valve prosthesis.
- Dashboard: INR due, device checks due, reports to sign.

### 3.5 Dermatology (medical and aesthetic)
- Profile: Fitzpatrick type, skin history (skin cancer, atopy, psoriasis), photosensitivity, sun and work exposure.
- Lesion registry on a body map: location, description by the clinician (size, colour, ABCDE criteria), photos and
  dermoscopy over time, side-by-side comparison, status (watch, biopsied, removed).
- Scores with source and licence: PASI, SCORAD, EASI, DLQI.
- Procedures: cryotherapy, excision, biopsy, curettage, laser sessions (device and settings), peels, injections
  (botulinum toxin, fillers) with product, lot and dose per point on a face map, PRP, hair removal series.
- Pathology tracking: sample sent → result → patient informed.
- Treatments under monitoring: isotretinoin (monthly pregnancy test, lipids, liver tests), methotrexate, biologics.
- Aesthetic: consent per procedure, before/after photo consent with standard views, session packages, touch-up visit.
- Documents: care instructions per procedure, pathology request. Portal: instructions, published before/after.
- Dashboard: biopsies awaiting results, monitoring tests due, sessions due.

### 3.6 Ophthalmology
- Profile: ocular history, eye surgery, glasses/contact lenses, family glaucoma, diabetes and hypertension.
- Exam per eye: visual acuity far/near (Monoyer, Parinaud, decimal, logMAR), auto and subjective refraction
  (sphere, cylinder, axis, addition), keratometry, IOP with method and time, slit lamp by structure (lids,
  conjunctiva, cornea, anterior chamber, iris, lens), fundus (cup/disc, macula, vessels, periphery), pupils,
  motility and strabismus (cover test, prisms), colour vision; visual field, OCT and retinography uploads with
  comparison.
- Prescriptions: glasses (per eye, PD, far/near/progressive, tints) and contact lenses (base curve, diameter, power,
  brand), printable with QR for the optician.
- Follow-ups: glaucoma (target IOP, field/OCT rhythm), diabetic retinopathy screening and grading (source 📄),
  anti-VEGF injection series (eye, product, lot, interval), myopia control in children.
- Procedures: YAG/argon laser, intravitreal injection, minor surgery; cataract planning (biometry and IOL power from
  the device), post-operative visit schedule.
- Orthoptics: assessment and rehabilitation sessions.
- Documents: driving licence vision certificate 📄, school vision certificate. Resources: refraction lane, OCT,
  field analyser; device import 🔌.
- Dashboard: injections due, glaucoma checks due, post-operative visits.

### 3.7 ENT (oto-rhino-laryngology)
- Profile: hearing history, noise exposure, ENT surgery, allergic rhinitis.
- Exams: otoscopy per ear with images; pure-tone audiogram (air/bone per frequency, masking) with chart and average
  formula; speech audiometry; tympanometry type; stapedial reflexes; naso-fibroscopy/laryngoscopy report with
  images or video; vertigo tests recorded (Dix-Hallpike, head impulse); sleep apnoea questionnaire (licence-free)
  and polygraphy report upload.
- Procedures: wax removal, foreign body, nasal cautery, grommets (registry), biopsies.
- Hearing aids: typed prescription, fitting follow-up with the audioprosthetist, warranty dates.
- Documents: audiogram printout, occupational noise certificate. Resources: audiometry booth with calibration date.
- Adapters: audiometer export import 🔌.

### 3.8 Endocrinology and diabetology
- Profile: diabetes type and year, complications (eye, kidney, nerve, foot), hypoglycaemia history, thyroid,
  adrenal and pituitary history.
- Measurements: HbA1c, glucose logs (manual and CSV from meters/CGM 🔌), time in range (formula), weight, BMI,
  waist, BP, lipids, eGFR, UACR, TSH, FT4.
- Insulin: basal/bolus regimens, titration log decided by the clinician, devices; oral treatments.
- Foot: monofilament map, pulses, risk grade (source 📄), podiatry referral.
- Education: topics checklist, group sessions. Ramadan: pre-Ramadan assessment, fasting risk category (source 📄),
  clinician plan.
- Thyroid: nodule registry with ultrasound report (TI-RADS with source), cytology results (Bethesda), treatment.
- Also: obesity programme, osteoporosis (DXA results, fracture risk tool with licence 📄), PCOS, child growth with
  paediatrics.
- Documents: diabetes card, school diabetes plan, travel certificate for insulin and needles.
- Alerts published: insulin-treated diabetes, adrenal insufficiency (steroid card).
- Dashboard: HbA1c overdue, yearly eye/foot checks due, hypoglycaemia events.

### 3.9 Physiotherapy and rehabilitation (kinésithérapie)
- Profile: prescriber, prescription (sessions, technique, rhythm), diagnosis, prior agreement from the fund 📄.
- Assessment: pain (VAS/NRS), joint range of motion by goniometry, muscle strength (MRC 0–5), licence-free
  functional scales, posture and gait, photos and videos.
- Plan: goals, techniques, number and rhythm of sessions.
- Series: recurring booking, session log (done/missed), patient signature per session on the tablet, progress charts.
- Home exercise programme printed or sent by WhatsApp with images.
- End-of-treatment report to the prescriber; renewal request.
- Resources: cubicles, devices (TENS, ultrasound, shockwave), group classes. Billing per session or package;
  attendance sheet for the fund 📄.
- Dashboard: series ending, missed sessions, reports to send.

### 3.10 Psychiatry and psychology
- Confidentiality restricted by default; psychotherapy notes author-only; no bypass.
- Profile: psychiatric history, hospitalisations, substance use, family, social and legal context.
- Visit: mental status exam template, risk assessment documented by the clinician with a safety plan, diagnosis
  (ICD-10 chapter F 📄).
- Scales with scoring and source when the licence allows (PHQ-9, GAD-7 and others), trends.
- Treatment monitoring: lithium levels, clozapine blood counts, metabolic follow-up of antipsychotics (weight,
  glucose, lipids), long-acting injections calendar (product, lot, site, next date).
- Psychotherapy: session series, author-only notes, homework, attendance.
- Children: development assessments, school reports.
- Documents: certificates with minimal disclosure, reports with patient consent, hospitalisation requests, forms
  for involuntary care 📄. Teleconsultation 🔌. Portal: appointments only by default.
- Dashboard: injections due, monitoring labs due, missed sessions to follow up.

### 3.11 Radiology and medical imaging
- Requests from internal or external doctors (correspondent directory) with clinical question.
- Scheduling by modality and machine (X-ray, ultrasound, mammography, panoramic/CBCT, CT, MRI) with durations and
  preparation instructions.
- Safety questionnaires (MRI: pacemaker, implants, metal, claustrophobia; contrast: allergy, kidney function,
  metformin, pregnancy) and consent.
- Technologist worklist; acquisition by upload or from devices (DICOM worklist/C-STORE 🔌); dose recording (DLP,
  CTDI, DAP).
- Structured report templates per exam with classifications recorded with their source (BI-RADS, TI-RADS…),
  comparison with previous studies, validation and signature by the radiologist, double reading for mammography,
  critical-finding contact log.
- Delivery: printed report, images on CD/USB (burn log) or secure link with QR, referring-doctor access, patient
  portal publication. DICOM viewer after the storage decision 📄.
- Billing per exam with act codes 📄; machine maintenance log; statistics per modality and radiologist.

### 3.12 Medical laboratory
- Catalogue: tests and panels, sample type, tube, unit, method, reference ranges by sex/age/pregnancy, critical
  limits, turnaround time, price, official coefficients 📄.
- Reception: order (walk-in with prescription scan, referring doctor), preparation check (fasting), barcode labels,
  collection time and collector, home sampling.
- Worklists per bench and analyser; analyser connections (ASTM/HL7) 🔌, otherwise manual or CSV entry.
- Technical then biological validation (biologist signature), delta check with the previous result, critical value
  call log.
- Microbiology: culture stages, antibiogram S/I/R per antibiotic (standard source 📄).
- Report with history columns, PDF with QR, delivery to the doctor and the patient portal (consented WhatsApp).
- Quality: internal QC with Levey-Jennings charts and Westgard rules shown, external QC results, reagent lots and
  expiry (inventory ✅), equipment maintenance, non-conformities.
- Billing per test or panel, conventions, referring-doctor statements. Dashboard: pending validation, turnaround,
  critical values, QC failures.

### 3.13 Second-wave specialties (key modules for each)
- **Rheumatology**: 28-joint count diagram, activity scores with formula (DAS28, others with source), biologic and
  methotrexate monitoring calendar, infiltrations log, bone density results.
- **Pneumology**: spirometry values and curve upload with reference equations 📄, asthma/COPD control and
  exacerbations, sleep study reports, home oxygen and CPAP follow-up, tuberculosis treatment follow-up (declaration 📄).
- **Gastroenterology**: endoscopy and colonoscopy reports with images, bowel preparation instructions, biopsy and
  polyp tracking with surveillance recall, hepatitis B/C follow-up, inflammatory bowel disease follow-up.
- **Urology**: urinary ultrasound and post-void residual, urodynamics report, PSA trend, stone history, procedure
  reports.
- **Nephrology and dialysis**: eGFR trend and stage, dialysis sessions (machine, duration, dry weight, pre/post
  weights and BP, incidents), vascular access record, monthly labs, recurring slots per machine, transplant follow-up.
- **Neurology**: EEG/EMG report uploads, seizure diary, licence-free neurological scales, headache diary, stroke
  follow-up, botulinum injections log.
- **Orthopaedics and traumatology**: imaging-linked notes, casts and splints with removal date, implant registry,
  operative reports, fracture follow-up schedule, rehabilitation referral, sport certificates.
- **General and day surgery**: pre-operative assessment, surgical and anaesthesia consents, operating room
  scheduling, safety checklist, operative report, post-operative visits, wound care.
- **Anaesthesia**: pre-anaesthesia consultation (ASA class, airway, fasting rules), anaesthesia record, recovery
  room discharge criteria.
- **Internal medicine**: multi-system problem list, auto-immune follow-up, chronic programmes from general medicine.
- **Oncology and haematology**: cancer stage recorded with source, treatment protocol cycles (planned/given, doses
  decided by the clinician), blood count before each cycle, side effects log, multidisciplinary meeting record.
- **Infectious diseases**: declarable diseases 📄, HIV/hepatitis follow-up at restricted level, travel medicine.
- **Allergology**: skin prick tests grid, specific IgE results, desensitisation series with doses and reactions,
  emergency adrenaline plan.
- **Geriatrics**: falls, cognition and autonomy scales whose licence allows, polypharmacy review, caregiver record.
- **Vascular medicine (angiology)**: Doppler reports, ankle-brachial index, varicose vein treatments, compression
  prescriptions.
- **Aesthetic medicine and plastic surgery**: consents, standard photos, injection maps with lots, session
  packages, operative reports.
- **Occupational medicine**: company contracts, hiring and periodic visits, exposures per job, aptitude
  certificates, company statistics without medical content.
- **Sports medicine**: pre-participation exam, ECG for athletes, injury follow-up, club licence certificates.
- **Nutrition and dietetics**: anthropometry and body composition, food diary, meal plans, follow-up charts.
- **Speech therapy (orthophonie)**: assessments, session series, progress reports to the prescriber.
- **Psychomotricity**: assessments, sessions, reports.
- **Midwifery**: pregnancy follow-up with the obstetrics templates, childbirth preparation sessions, postnatal care.
- **Home nursing practice (cabinet de soins infirmiers)**: care orders from prescriptions, home visit rounds,
  injections and dressings log, wound photos, patient signature per act.
- **Urgent care / private emergency clinic**: triage level, rapid encounter, observation times, transfer letter.

## 4. Polyclinic (several specialties in one clinic)
- ✅ One patient for all specialties; ✅ staff limited to their specialties; ✅ specialty switcher.
- ⬜ One reception queue filtered by specialty and room; waiting-room display per specialty.
- 🟡 Internal referrals with the report sent back ✅ (session 106); results shared to every member with clinical read
  rights ✅; images wait for the storage decision.
- ⬜ One invoice per visit with acts from several specialties; fees per practitioner ✅.
- ⬜ Reports and dashboards per specialty and per doctor.

## 5. What the user must provide (blocks the 📄 items)
Medicine nomenclature; ICD-10 French and Arabic labels; national vaccination calendar; act nomenclature (NGAP) and
CNAS tariffs; official models (sick leave, prenuptial, driving licence, death certificate, maternity leave, care
sheet, declarable diseases); doctor registration number format; which scales the clinics may use; imaging storage
choice; brand/domain and price per module.

## 6. Build order (confirmed by the user on 2026-12-04)
1. Certificates, letters and the printing engine with QR (no source needed).
2. Prescriptions with free-text lines, favourites and printing now; the official medicine list plugs in when
   provided.
3. Structured history, allergies, current medications, insurance/Chifa fields.
4. Orders and results; referrals and the correspondent directory.
5. Vaccination (calendar source needed); encounter closing and co-signature.
6. General medicine module (section 2) with its dashboard.
7. Specialties by demand: paediatrics, gynaecology-obstetrics, cardiology, then the rest of section 3.
