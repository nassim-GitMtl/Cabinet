# Specialty platform — functional architecture

Binding design for extending Cuspide from dentistry to every medical specialty, in this same repository. Written from
the user's request of 2026-11-30 ("think about each specialty and add everything … on the architecture") and
decisions of 2026-12-01. Every rule of AGENTS.md applies. Existing dental clinics must keep working exactly as today.
The complete feature list per module (general practice and every specialty, with build status) is
`docs/MEDICAL-CATALOG.md`.

## A. Principles
- One codebase, one shared core, one module per specialty. Slice 1 records the clinical scopes selected by the
  operator in `organizations.practice_specialties`; the module-system slice will bind those scopes to commercial
  entitlements. Staff and invitations now have a non-empty subset of those specialties; owners always cover the full
  clinic scope. Each person chooses one assigned specialty as their current navigation context without changing roles.
- A specialty never imports another specialty. The core never imports a specialty directly: it reads specialty
  manifests and runtime contributions through registries. Enforced by the specialty independence test.
- Dentistry is the first module: its code moves under `src/specialties/dental/` with zero behaviour change. This
  move proves the module system.
- Medical-legal safety: the software records, calculates and reminds; it never diagnoses, never prescribes on its
  own and never presents an estimate as a clinical decision. Every score or calculator shows its formula and source.
- Privacy: Algerian Law 18-07 on personal data (ANPDP). The platform operator never sees patient data. Restricted
  specialties (psychiatry, sexual and reproductive health, HIV-related follow-up) use a stricter confidentiality level.
- No invented integrations: CNAS/CASNOS, PACS, laboratory analysers, devices and external lenders are documented
  adapters until a real connection exists; until then the product prints documents and imports files.

## B. Shared core (built once, used by every specialty)
Already in the product: clinics, sites, staff, roles (several per person), MFA, audit and change log, agenda,
reception queue and waiting-room display, waitlist, patients and family links, forms and digital consent,
estimates/invoices/payments/credit notes/cash, payment schedules and financing, follow-ups and WhatsApp reminders,
patient portal, reports, offline clinic computer and sync, platform console, public home page.

New core building blocks (generic, configured by each specialty):
1. **Encounter engine**: one encounter per visit, linked to the appointment; draft → signed → amendment (new linked
   version); author, co-signer, time; template-driven sections declared by specialties (free text, structured
   fields, checklists, scores, body maps, measurements, attachments).
2. **Vitals and measurements**: typed values with unit, method, time and author (BP, pulse, temperature, weight,
   height, BMI computed, head circumference, SpO2, respiratory rate, capillary glucose, pain score); trends and
   charts; specialty-specific measurement types registered by modules.
3. **Diagnoses**: ICD-10 codes with French and Arabic labels (official source to be provided), primary/secondary,
   active/resolved problem list.
4. **Prescriptions (ordonnances)**: drugs from the official Algerian medicine nomenclature once the source is
   provided (DCI, brand, form, strength); dosage, frequency, duration, quantity, renewals; free-text lines;
   allergy, duplicate and pregnancy/age warnings shown as warnings only; printable A5/A4 in French and Arabic with
   the doctor's identity, specialty and registration number; numbered and immutable once printed; renewal creates a
   new prescription. Also: glasses, physiotherapy, lab, imaging and medical-device prescriptions as typed variants.
5. **Medical documents**: certificates (sick leave for CNAS, fitness, school, sport, pregnancy, vaccination),
   referral letters, reports, convocations; templates per clinic and specialty with placeholders; numbered and
   immutable once issued; FR/AR printing.
6. **Orders and results**: lab and imaging orders (internal or external), status tracking, result import (PDF,
   image, structured values with unit and reference range), abnormal flag, acknowledgement by the ordering doctor.
7. **Documents and images**: private storage, typed by specialty (photo, scan, ECG, audiogram, DICOM study…),
   before/after pairs, annotations; large-file policy (section H).
8. **Resources**: bookable resources typed by specialty (consultation room, dental chair, physio cubicle, imaging
   machine with modality, ultrasound, ECG station, sampling station, procedure room); exam types with duration,
   required resource, preparation instructions and patient reminders.
9. **Referrals**: internal (between specialties of a polyclinic) and external (from/to outside doctors), with a
   referring-doctor directory, reason, attached documents and the report sent back.
10. **Shared alerts**: safety facts published by any specialty and shown everywhere (allergies, anticoagulants,
    pacemaker/implant, pregnancy, diabetes, epilepsy, infectious risk, contrast allergy, kidney failure).
11. **Acts and billing**: clinic act catalog per specialty, with optional official nomenclature code (NGAP) once
    the source is provided; billing stays in the existing invoice ledger; CNAS/CASNOS forms printed (feuille de
    soins), insured number and Chifa card number stored, no electronic claim until a real connection exists.
12. **Patient portal publishing**: each specialty declares what the patient may see (signed reports, results,
    prescriptions, images, growth charts, pregnancy timeline), always with an explicit "publish" action by staff.
13. **Printing engine**: A4/A5 templates, clinic header, doctor block, FR/AR, QR code to verify a document.

## C. Patient model
- **One shared patient** per clinic: identity, contacts, insurance (CNAS/CASNOS/other, insured number, Chifa),
  family links, shared alerts, allergies, current treatments, problem list, documents. Never duplicated.
- **Specialty profiles**: each specialty stores its own patient data in its own tables (`<key>_patient_profiles` and
  more), visible in its own tab of the patient file.
- **Intake**: each specialty declares its intake questionnaire, consents and required fields; clinics add extra
  fields through the forms module, never through code changes.
- **Confidentiality levels**: normal (all staff of that specialty), restricted (named staff only), author-only
  (psychotherapy notes). Shared alerts never reveal restricted content (show "restricted record" instead).
- **Patient file layout**: shared summary (identity, alerts, allergies, treatments, problems, upcoming
  appointments, balance) + one tab per specialty the user may see + timeline of encounters and documents filtered
  by the user's rights.

## D. Module contract (technical)
Folder: `src/specialties/<key>/`
- `manifest.ts`: key, billable module key, labels, icon, permission keys (`<key>.read`, `<key>.record`,
  `<key>.sign`, `<key>.manage`, plus specific ones like `radiology.report.validate`), navigation entries,
  patient-file tab, patient profile fields, intake forms and consents, encounter templates, measurement types,
  alerts it may publish, resources and exam types, documents and printouts, portal publishing rules, dashboard
  figures, catalog seed, required core blocks.
- `schema.ts` + migrations: tables prefixed with the key, `organization_id`, RLS via `apply_security()`, audit and
  change log, append-only or no-delete where records are clinical; a cross-tenant test per table.
- `server/` (services checking the module and permission keys), `actions/`, `components/`, routes under
  `/s/<key>/…` plus contributions to shared screens through the registry, `print/`, `messages/{fr,en,ar}.json`
  (namespace `specialtyModules.<key>`, registered in `src/specialties/messages.ts`, merged at load, parity tested),
  `tests/`. The dentistry module lives in `src/specialties/dental/` (key `dentistry`).
- `src/specialties/server-registry.tsx` is the only shared runtime composer for shell tools, patient extensions, visit
  sections (`visitContributions(ctx, visit)` with the patient, today's appointment and encounter, so a module can attach
  what it records to the visit) and dashboard sections (`manifest.dashboard`, rendered on `/dashboard` for the active
  module). Shared resource vocabulary is derived from manifest metadata in `registry.ts`; core screens never switch on
  dentistry themselves.
- Access is checked twice: in services (module enabled + permission + member specialty) and in the database (RLS +
  clinic module check). The active-specialty cookie only chooses navigation contributions and never grants access.
- Sync: specialty tables follow the existing clinic-computer sync automatically; large files follow section H.

## E. Specialties (first wave, in detail)

### 1. Dentistry (existing — move only)
Patient: dental history, habits, previous treatments. Records: permanent FDI odontogram and findings, signed
clinical notes, treatment plans/estimates, procedures, images and before/after, DICOM upload, sterilization
traceability, recall. Resources: chairs. Next: primary dentition chart, periodontal chart, orthodontics follow-up,
lab cases, prescriptions through the core.

### 2. General medicine
Patient: medical/surgical/family history, lifestyle (tobacco, alcohol, activity), vaccinations, chronic conditions.
Encounter: SOAP (reason, history, exam by system, assessment, plan), vitals, diagnoses, prescriptions, certificates,
orders. Chronic follow-up programs: hypertension (BP targets, visits), diabetes type 2 (HbA1c, foot and eye
checks reminders), asthma/COPD, dyslipidaemia, thyroid, with due reminders. Documents: sick leave, fitness, sport,
school certificates, referral letters. Dashboard: chronic patients due for follow-up, overdue results.

### 3. Paediatrics
Patient: birth data (term, weight, length, head circumference, Apgar, mode of delivery, neonatal issues), feeding,
development milestones, parents and guardians (consent by guardian). Measurements: weight, height/length, head
circumference, BMI, plotted on WHO growth standards (0–5 years) and references (5–19) with percentiles and
z-scores. Vaccination: the official Algerian national calendar (source to be provided), doses given/due/late,
batch number, reminders to parents. Prescriptions: weight-based dosing helper (mg/kg) shown as help, with maximum
dose warnings, never auto-filled without confirmation. Documents: health booklet summary, school certificates,
vaccination certificates. Portal: growth chart and vaccination status for guardians.

### 4. Gynaecology and obstetrics
Patient: obstetric history (gravidity, parity, births, miscarriages, caesareans), menstrual history,
contraception, smears and HPV, mammography history, blood group and Rh. Pregnancy record: LMP and/or dating
ultrasound, due date and gestational age, visit schedule by trimester, weight and BP per visit, fundal height,
fetal heart, labs and serologies checklist (toxoplasmosis, rubella, HBV, HIV, syphilis, glucose test, group/Rh),
ultrasound reports (dating, morphology, growth) with biometry, risk factors, delivery plan, postpartum visit.
Gynaecology: consultation templates, colposcopy and procedure reports, contraception follow-up with reminders.
Resources: ultrasound room. Confidentiality: restricted level available. Portal: pregnancy timeline and
appointments. Alerts published: pregnancy (with term), Rh negative.

### 5. Cardiology
Patient: cardiovascular risk factors, family history, cardiac history, devices (pacemaker, defibrillator, valves,
stents) with dates. Exams: ECG (image/PDF upload + structured interpretation), echocardiography report (structured:
dimensions, LVEF, valves), Holter ECG/BP, stress test reports. Measurements: BP series and home BP log, heart rate,
lipids. Scores with formula and source shown (e.g. CHA2DS2-VASc, HAS-BLED, SCORE2 when validated). Anticoagulation
follow-up (INR log and target). Resources: ECG station, echo room, stress test room. Alerts published:
anticoagulant, pacemaker/defibrillator.

### 6. Dermatology (medical and aesthetic)
Patient: skin type (Fitzpatrick), skin history, allergies and photosensitivity, sun exposure. Records: lesions on a
body map with photos over time (dermoscopy upload), comparison side by side, biopsy and histology results,
procedure records (cryotherapy, excision, laser, peeling, injections with product, batch and dose). Aesthetic
consents and before/after photo consent. Portal: treatment plan and care instructions.

### 7. Ophthalmology
Patient: ocular history, glasses/contact lenses, family history (glaucoma), diabetes link. Exam: visual acuity
(far/near, with/without correction, per eye, decimal and Monoyer/Parinaud), refraction (sphere, cylinder, axis,
addition per eye), intraocular pressure per eye with method, slit lamp and fundus findings per eye, visual field
and OCT uploads. Prescriptions: glasses (per eye, PD, use) and contact lenses as typed prescriptions, printed.
Follow-up: glaucoma and diabetic retinopathy schedules. Resources: refraction room, imaging devices.

### 8. ENT (otorhinolaryngology)
Patient: hearing history, noise exposure, ENT surgery history. Exams: pure-tone audiogram entry (per ear,
frequencies, air/bone) with chart, tympanometry, endoscopy findings with images, vertigo assessment. Procedures and
prescriptions (hearing aid prescription as typed document). Resources: audiometry booth.

### 9. Endocrinology and diabetology
Patient: diabetes type and year, complications, treatments, thyroid history. Measurements: HbA1c, fasting and
post-meal glucose, glucose log import (CSV from meters when available), weight/BMI, BP, lipids, kidney function.
Insulin plans (types, doses, schedule) as structured prescriptions, diabetes education sessions, foot exam and eye
check reminders. Thyroid follow-up (TSH, T4, nodules with ultrasound reports). Alerts published: diabetes, insulin.

### 10. Physiotherapy and rehabilitation
Patient: prescribing doctor, diagnosis, prescription (number of sessions, technique), insurance agreement.
Records: initial assessment (pain scale, range of motion, strength, functional scores), session series with each
session logged and signed, progress charts, discharge report to the prescriber. Resources: cubicles, equipment;
recurring bookings for a series. Billing per session or per series.

### 11. Psychiatry and psychology
Patient: restricted confidentiality by default. Records: psychiatric history, mental status exam, risk assessment
(documented by the clinician), validated scales with scoring and source (PHQ-9, GAD-7 and others once licences
allow), psychotherapy notes at author-only level, treatment follow-up, recurring sessions. Prescriptions through
the core with extra warnings. Portal: appointments only by default.

### 12. Radiology and medical imaging
Workflow: exam request (from internal or external referring doctor, with clinical information and question) →
scheduling by machine and modality (X-ray, ultrasound, mammography, panoramic/CBCT, CT, MRI) → safety checks
(MRI checklist: pacemaker, implants, metal, claustrophobia; contrast: allergy, kidney function, diabetes treatment,
pregnancy) and consent → acquisition (images uploaded or received from the device through an adapter) → structured
report from templates by exam type → validation and signature by the radiologist → critical-finding flag and
direct contact log → report and images to the referring doctor and the patient portal. Viewer: DICOM viewer in the
browser for studies; dose recording per exam; comparison with previous studies. Adapters (documented, not
invented): PACS, DICOM modality worklist, DICOM C-STORE reception. Billing per exam with nomenclature code.
Alerts published: contrast allergy, MRI contraindication.

### 13. Medical laboratory
Workflow: test catalog with units, sample type, tube, reference ranges by sex and age, turnaround time → orders
(walk-in or from referring doctors) → sample collection with labels/barcodes and time → technical validation →
biological validation and signature → results with abnormal flags and history → report to doctor and patient
portal. Quality: control results log, analyser list. Adapters: analyser connections (ASTM/HL7) documented only.
Billing per test or panel.

## F. Specialties (second wave, key needs)
- **Rheumatology**: joint count charts, disease activity scores with formula, biologic treatment follow-up.
- **Pneumology**: spirometry entry and curves upload, asthma/COPD control scores, sleep study reports, oxygen.
- **Gastroenterology**: endoscopy and colonoscopy reports with images, preparation instructions, biopsy results.
- **Urology**: ultrasound and urodynamic reports, PSA follow-up, procedure reports.
- **Nephrology and dialysis**: kidney function trends, dialysis sessions (machine, duration, weights, incidents),
  vascular access, recurring scheduling per machine.
- **Neurology**: EEG/EMG report uploads, epilepsy seizure log, neurological scales.
- **Orthopaedics and traumatology**: imaging-linked notes, casts and splints, operative reports, rehab referral.
- **Surgery and day surgery**: pre-operative assessment and consent, operating room scheduling, operative report,
  anaesthesia record (with an anaesthesia module), post-operative follow-up.
- **Speech therapy (orthophonie)**: assessments, session series, progress reports.
- **Nutrition and dietetics**: anthropometry, diet plans, follow-up charts.
- **Midwifery**: pregnancy follow-up shared with obstetrics templates, childbirth preparation sessions.
- **Internal medicine**: multi-system problem list, chronic programs from general medicine.

## G. Cross-specialty workflows
Polyclinic reception (one queue, filtered by specialty), internal referrals with the report sent back, shared
results and images under the viewer's rights, one invoice per visit with acts from several specialties,
reports by specialty and by doctor, staff dashboards per specialty, waiting-room display per specialty or room.

## H. Data, storage and sync
Images and DICOM studies are large: store them in private object storage with size limits per clinic plan, keep
metadata and thumbnails in the database, sync to the clinic computer only metadata plus on-demand download, set a
retention policy per document type, and show storage use in the platform console (a billable quantity).

## I. Delivery order (track "Specialty platform" in docs/STATUS.md)
1. Clinic specialties: a clinic has one or more specialties (`organizations.practice_specialties`); new clinics get the
   staff roles and starter price list of their specialties; the console, the trial form and registration let you pick
   them; dental-only tools are hidden for clinics without dentistry. Dental clinics unchanged. Since session 102 each
   specialty has its own starter price list and service categories carry a specialty (null = shared). Pickers show only
   compatible acts; physician specialties also receive the general-medicine starter categories, while dentistry,
   physiotherapy, radiology, laboratory and an unknown `other` scope do not. Per-tooth pricing stays dental.
2. Module system (completed sessions 89–92): registry, manifest, boundaries check, per-module permissions, translations,
   shell/patient/visit contributions, shared alert declarations, resource vocabulary and module-scoped RLS; dentistry
   moved to `src/specialties/dental/` with zero loss of behaviour.
3. Staff specialties (completed session 93, migration 0074): invitation and member scopes, database subset guard,
   assignment in the team screen, invitation-to-membership copy, owner full-scope maintenance, server-side permission
   filtering and a specialty switcher that selects module navigation without changing roles.
4. Encounter engine + vitals + problem list and diagnoses (ICD-10 once the source is provided).
5. Certificates, letters and the printing engine with verification QR code (completed session 100, migration 0079;
   order changed by the user on 2026-12-04: nothing waits for an official source; see docs/MEDICAL-CATALOG.md §6).
6. Prescriptions with free-text lines now; the official medicine list plugs in when provided (completed session 101,
   migration 0080).
7. Structured history, allergies, current medications, insurance/Chifa fields.
8. Orders and results; referrals and the correspondent directory.
9. Vaccination records and encounter closing with co-signature.
10. General medicine module (first medical specialty, user decision 2026-12-01).
11. Then the other specialties by demand: paediatrics, gynaecology-obstetrics, cardiology, radiology (after the storage
   decision), laboratory, the rest of the first wave, then the second wave.

Each slice: schema → migration with RLS → service → actions → UI (unslop) → FR/EN/AR → tests → docs.

## J. Decisions and open questions
Decided (user, 2026-12-01): several specialties per clinic, each a separate module; general medicine first, then the
other specialties; brand decided later (build under Cuspide with neutral wording inside the app).
Still open (ask the user, do not guess): medical brand and domain; price per specialty module; official sources for
the medicine nomenclature, ICD-10 French/Arabic labels, the national vaccination calendar and the act nomenclature
(NGAP); imaging storage provider and limits; doctor registration number format to print; which scales may be used.
