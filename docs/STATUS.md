# Build status and handoff

**Read this first when the user says "continue".** Work the first unchecked item in "Next steps", keep the
checks green, then update this file (move items, add notes) before ending your turn. Claude and Codex
alternate on this repo; this file is the shared memory between them.

Last updated: 2026-12-29 by Claude (session 115 — general medicine 10E1: screening history and medication review).

Session 115 (Claude): General medicine 10E1, **screening history and medication review** (catalogue §2, patient
profile, elderly and prevention). 10E was split: 10E1 (this), 10E2 (elderly falls and a licence-free autonomy scale) and
the 📄 items waiting for sources. **Data** — migration 0095: `general_medicine_screening_records` (test from a fixed list
checked by the database, a name required with "other" and refused otherwise, date done, "approximate date" flag, result
as reported) and `general_medicine_medication_reviews` (review date, number of current treatments at that moment, changes
decided, next review date after the review), both per patient (no plan), module-scoped (custom-policy list), in
`no_delete_tables()` (full list redefined), guarded by `guard_follow_up_entry()` (owner, patient of the clinic, only
"entered in error" after insertion). **Logic** — `general_medicine/prevention.ts`: last record of each test (others
grouped by their name, case and spaces ignored) and how many; polypharmacy threshold 5 with its source (WHO, Medication
Safety in Polypharmacy, 2019) shown under the note; `medicationReviewDue` (from 5 treatments: never reviewed, or the next
review date the practitioner chose late or within the month). No screening schedule is proposed (that waits for the
official calendar 📄). **Services** — `server/prevention.ts`: `addScreeningRecord` / `markScreeningRecordInError` (module
record + `clinical.write`: assistants record what the patient reports; date not in the future and at most 40 years
back), `addMedicationReview` / `markMedicationReviewInError` (module sign + `clinical.sign`; the treatment count is taken
by the server from the current-treatment list — latest event of each medicine, active — never typed; next review within
24 months), `getPrevention` (one line per test, full log, current count, last valid review and state of its next date).
Audit `general_medicine.screening_*` and `general_medicine.medication_review_*` (ids only). **UI** — clinical tab,
"Prévention" panel under the scores: "Dépistages" card (one line per test: name, result, last date with "date
approximative", how many times; log with entered-in-error; dialog with the test list, a name field for "other", the
approximate-date box) and "Revue des traitements" card (current count, last review and its count at the time, next review
with its due state, changes, the polypharmacy note with its source from 5 treatments; log; dialog that says how many
treatments will be noted). The visit's follow-up section lists a review to do (5+ treatments never reviewed, or next
review late or within the month). FR/EN/AR strings, activity and table labels. **Verification** —
`src/specialties/general_medicine/tests/prevention.test.ts` (last screenings, grouping of other tests, entered in error,
review due states, both schemas, labels); `tests/integration/general-medicine-prevention.test.ts` (screenings with
approximate date and result, future and too-old dates, entered in error once, database code/name checks, no update or
delete, audit without content; current count following stopped, entered-in-error and resumed treatments, review count
taken at the time, next state late/ok, the previous review back when the last is marked in error, 24-month limit,
database count and next-date checks; assistants record screenings but no review, receptionist and dental-only refused,
another clinic); `grants` test lists the two tables. Browser pass FR/EN/AR at 1280 and 390 (visit lists "5 traitements en
cours · jamais revus — Revue à faire" before the review and nothing after; empty forms and next-before-review show their
errors; other test with its name; Arabic cards and dialogs), no console errors, no horizontal overflow. Local demo data:
five current treatments, two screenings and one review on the demo patient. Gate: 521/521 tests, tsc 0, eslint 0,
build 0.

Session 114 (Claude): General medicine 10D3, **diabetes education and Ramadan fasting plan** (catalogue §2, type 2
diabetes). **Data** — migration 0094: `general_medicine_education_sessions` (date, topics from a fixed list checked by
the database, a free topic required with "other", note) and `general_medicine_ramadan_plans` (Hijri year, date
discussed, risk category low/moderate/high chosen by the practitioner with the reference they used — required, the app
computes no risk — advice: may fast / may fast with changes / advised not to fast, treatment changes, monitoring, when to
break the fast), both on a follow-up plan, module-scoped (custom-policy list), in `no_delete_tables()` (full list
redefined), guarded by the 0093 `guard_follow_up_entry()` (owner, plan of the patient, only "entered in error" after
insertion). **Calendar** — `general_medicine/diabetes.ts`: Ramadan dates from the Umm al-Qura calendar through `Intl`
(`islamic-umalqura`; shown with a note that the official start follows the crescent sighting), the Ramadan under way or
next, years a plan can be made for (that one and the next), the reminder window (60 days before and during), topics
covered, the plan in force per year (latest valid; earlier ones "replaced"). **Services** — `server/diabetes.ts`:
`addEducationSession` / `markEducationSessionInError` (module record + `clinical.write`: educators and assistants),
`addRamadanPlan` / `markRamadanPlanInError` (module sign + `clinical.sign`), diabetes plans only (`notDiabetesPlan`),
dates checked like the other logs, Hijri year limited (`ramadanYear`); `getDiabetesLogs` gives per plan the sessions,
the last, the topics covered, and the Ramadan period, plan in force and history. Audit `general_medicine.education_*`
and `general_medicine.ramadan_plan_*` (plan id and Hijri year or topic count only). The follow-up helpers
(`openPlan`, `activeProvider`, `checkPastDate`, access checks) are now exported from `server/follow-up.ts`. **UI** —
diabetes plan cards gain "Éducation thérapeutique" (last session, the ten topics with covered ones ticked, log, dialog
with one checkbox per topic) and "Ramadan 1448" (dates, plan in force as a definition list, other years and replaced
plans in a log, dialog); the visit's chronic follow-up section lists a diabetes plan without a plan for the coming
Ramadan (its description now reads "what is due or to review"). FR/EN/AR strings, activity and table labels. Not built:
a printed fasting plan for the patient, an official fasting-risk score (📄). **Verification** —
`src/specialties/general_medicine/tests/diabetes.test.ts` (Hijri dates and Ramadan 1447/1448 bounds, reminder window,
covered topics, plan in force, schemas, labels); `tests/integration/general-medicine-diabetes.test.ts` (sessions and
covered topics, non-diabetes plan, future date, entered in error once, database topic/other/owner checks, no update or
delete, audit without content; plans per year with replacement, out-of-range years, the previous plan back in force when
the current one is marked in error, risk reference required by the database; assistants record education but no plan,
receptionist and dental-only refused, another clinic); `grants` test lists the two tables. Browser pass FR/EN/AR at
1280 and 390 (visit flags Ramadan 1448 before the plan and not after, empty forms show their errors, session with a
free topic, full plan, Arabic dialogs and logs), no console errors, no horizontal overflow. Gate: 509/509 tests, tsc 0,
eslint 0, build 0.

Session 113 (Claude): General medicine 10D2, **McIsaac score and exacerbation log** (catalogue §2). **Data** — migration
0093: `general_medicine_sore_throat_scores` (the four signs, the age band, whether the band came from an exact birth
date, the total, the visit encounter when taken during one; a check recomputes the total) and
`general_medicine_exacerbations` (start date, severity as the clinician records it, trigger, treatment, oral
corticosteroids / emergency visit / hospital stay, on a follow-up plan). Both module-scoped (`general_medicine_scope`,
custom-policy list), in `no_delete_tables()` (full list redefined), SELECT/INSERT/UPDATE only; the shared
`guard_follow_up_entry()` now reads the care plan of any table that has one and checks a visit encounter belongs to the
patient; after insertion a row can only be marked entered in error, once. **Score** — `general_medicine/scores.ts`:
one point a sign, age 3–14 +1, 15–44 0, ≥ 45 −1 (−1 to 5), not applicable under 3; the band comes from an exact birth
date (the form's band is ignored then), otherwise the clinician chooses it. The formula and the source (McIsaac et al.,
CMAJ 1998;158(1):75–83) are shown with every score; no treatment advice. **Services** — `server/scores.ts`
(`addSoreThroatScore`, `markSoreThroatScoreInError`, `getSoreThroatScores`; record = module record + `clinical.write`,
the visit's appointment opens or reuses its encounter like vitals); `server/follow-up.ts` `addExacerbation` (open
asthma/COPD plan only, date within 24 months and not future), `markExacerbationInError`, and each plan view gains
`exacerbations` (shown on asthma/COPD plans or when one exists: entries, last, valid ones of the last 12 months with
how many needed oral corticosteroids or an emergency visit/hospital stay). Audit `general_medicine.sore_throat_scored`,
`…sore_throat_score_entered_in_error`, `…exacerbation_recorded`, `…exacerbation_entered_in_error` (no clinical content).
**Registry** — `visitContributions(ctx, visit)` now receives `VisitContext` (patient, appointment, encounter, closed) so
modules can attach visit records; the visit page computes it after loading the visit. **UI** — clinical tab: an
exacerbation block on asthma/COPD plan cards (12-month count, last, log, dialog) and a "Scores cliniques" section
(list, dialog with the four signs, the age band, live total, formula and source); visit screen: a "Scores cliniques"
section (scores of this visit, the same dialog joined to the appointment, hidden once the visit is closed) and an
exacerbation row in the chronic follow-up section. Note editor and amendment form show the teeth field only in
dentistry or when the note already has teeth. FR/EN/AR strings (signed numbers isolated left-to-right in Arabic),
activity and table labels. The asthma control questionnaire is not built (licence 📄). **Verification** —
`src/specialties/general_medicine/tests/scores.test.ts` (bands, totals, 12-month window, schemas, labels);
`tests/integration/general-medicine-scores.test.ts` (bands from birth dates and chosen, under 3, visit encounter and
another patient's appointment, database total and encounter checks, entered in error once, no update/delete, audit
without content; exacerbations on asthma plans only, dates, counts, plan of another patient; assistant records,
receptionist and dental-only refused, another clinic); `grants` test lists the two tables. Browser pass FR/EN/AR at 1280
and 390 (exacerbation recorded with a missing-severity error first, score +2 from the patient file, visit sections,
Arabic dialogs and log, GM draft note without teeth field), no console errors, no horizontal overflow. Gate: 498/498
tests, tsc 0, eslint 0, build 0.

Session 112 (Claude): General medicine 10D1, **note templates by specialty, edited by the clinic** (catalogue §2 visit
and clinical templates). 10D is split in three (see Next steps). **Data** — migration 0092: `note_templates` gains
`specialty` (a practice specialty key, null = every specialty, checked) and `updated_at`; the dental starters
("Consultation" with the dental exam headings, "Soins conservateurs", "Extraction", "Détartrage") move to dentistry, a
template a clinic rewrote stays for every specialty; clinics already practising general medicine receive its 15
starter templates (`ON CONFLICT (organization_id, name) DO NOTHING`); `note_templates` joins `no_delete_tables()`
(full list redefined): templates are switched off, never deleted. **Starters** — `src/features/notes/
starter-templates.ts` holds every list (moved out of onboarding): dental, shared medical (SOAP, chronic follow-up…),
and general medicine visit types (yearly check-up, certificate visit, prescription renewal, home visit, pre-operative,
travel, before Ramadan) and complaints (fever, sore throat, cough, gastroenteritis, urinary infection, low back pain,
headache, skin rash) — headings to fill in, no findings, doses or advice. A unit test checks the general medicine
lines are headings and that migration 0092 holds exactly the same templates. **Service** — `features/notes/server.ts`:
`listNoteTemplates` offers active templates for every specialty or the member's active one; `listAllNoteTemplates` and
`saveNoteTemplate` (create/edit/switch off; name 1–120 and unique, kind, specialty practised by the clinic, sections
≤ 4 000 characters, trailing blank lines dropped) need `clinical.sign`; audit `note_template.created/updated` (kind,
specialty, active — no text); names sorted ignoring accents and case. `createNote` now refuses a template switched off
(or of another clinic) instead of using it silently. **UI** — Settings → "Modèles de notes" (`/settings/note-templates`,
link next to the document templates): grouped by specialty when there are several, dialog with name, type, specialty,
the five sections, "offered when writing". FR/EN/AR strings, activity and table labels. **Verification** —
`src/features/notes/starter-templates.test.ts`; `tests/integration/note-templates.test.ts` (dentistry vs general
medicine pickers in a clinic practising both, create/edit/switch off, copied headings, switched-off and foreign
templates refused, duplicate/empty/unpractised specialty/too long, no delete, assistant and receptionist refused,
another clinic, a dental clinic taking up general medicine); `practice-specialties` and `grants` tests updated. Browser
pass FR/EN/AR at 1280 and 390 (settings list and groups, edit with an empty-name error, note created from the edited
"Mal de gorge" in general medicine mode with no dental template offered), no console errors, no horizontal overflow.
Gate: 489/489 tests, tsc 0, eslint 0, build 0.

Session 111 (Claude): General medicine 10C, **GP dashboard** (catalogue §2). No migration. **Registry** — manifests
declare `dashboard` sections (`SpecialtyManifest.dashboard`, dentistry none yet); `specialtyDashboardSections(ctx,
today)` in `server-registry.tsx` renders those of the active module on `/dashboard`, above the clinic's own blocks.
**Service** — `src/specialties/general_medicine/server/dashboard.ts` `getPracticeDashboard`: module read +
`clinical.read` + `patient.read`, each block behind its own key. A practitioner sees their own day; a member who is not
a practitioner (assistant, manager) sees the whole clinic. Blocks: today's appointments at the current site (agenda
service, Reception's lateness rule), consultations opened by a clinical record and not closed — earlier days
included — with their unsigned notes (`clinical.sign`), my draft notes (`clinical.write`), results to review and notes
to co-sign (the badge counts, practitioners only), checks and INR late or due within 30 days (10A/10B worklists),
vaccine reminders (`countVaccinationReminders` in `features/follow-ups/server.ts`: same rule as the follow-up tab,
shared through `vaccinationReminderWhere`), documents issued since the 1st and not cancelled by kind (a replaced
certificate counts once), visit diagnoses (primary/secondary, current snapshot, first recorded within 90 days) grouped
by code system + code or by label, top 5. **UI** — `components/dashboard.tsx`: "Votre journée de consultation":
"Patients du jour" (time, patient, type, status, link to the visit screen), "À traiter" (figures that open the page
counting the same thing), "Consultations à clôturer" / "Brouillons de notes", then "Documents délivrés" and
"Diagnostics fréquents" as ranked lists with thin bars. The visit screen only covers today, so a consultation left open
on an earlier day closes from the dashboard (`close-visit-dialog.tsx`: same attestation form and `closeVisit` service);
one with unsigned notes points to the file instead. FR/EN/AR strings, wording aligned with the visit screen
("consultation" in French). **Verification** — `tests/integration/general-medicine-dashboard.test.ts` (today's list,
open consultations oldest first with unsigned notes, closing one from an earlier day, drafts, co-signature, result
without order, INR late/soon, vaccine figure equal to the follow-up tab, documents with a replacement, diagnoses grouped
by code across wordings and system case, chronic problems left out; assistant sees the clinic without signer blocks;
receptionist and dental-only clinic refused; another clinic sees nothing). Browser pass FR/EN/AR at 1280 and 390 on the
demo clinic, a consultation left open on 04/12 closed from the dashboard, no console errors, no horizontal overflow.
Gate: 483/483 tests, tsc 0, eslint 0, build 0.

Session 110 (Claude): General medicine 10B, **targets, home blood pressure and INR log** (catalogue §1.9, §2).
**Data** — migration 0091: core programme `anticoagulation` added to `chronic_care_program` (before "other"; the
module's usual checks list is empty for it, it is followed through the INR log). `general_medicine_targets` (plan,
measure from a fixed list — office BP, home BP, HbA1c, fasting glucose, LDL, TSH, weight, INR — bounds checked per
measure, practitioner; `active → ended`, one active target per measure and plan; setting a new one ends the old, the
history stays), `general_medicine_home_bp_series` (patient, not tied to one plan; note ≤ 500, practitioner; only
marked entered in error; the card shows with a hypertension plan, a home BP target or earlier series) with `general_medicine_home_bp_readings` (1–60 per series, date, morning /
evening / other, systolic, diastolic < systolic, optional pulse; append-only and written only with their series, in
the same transaction), and `general_medicine_inr_entries` (anticoagulation plan, date, INR 0.5–20, the plan's target
range at that time kept on the row, optional daily dose text, next INR date ≥ test date; only marked entered in
error). Triggers refuse another clinic's or another patient's plan, practitioner or series, a target created ended or
changed other than ended, an entry changed other than marked in error, readings added later to a series; module-scoped
policy, full `custom_policy_tables()`, `no_delete_tables()` and `append_only_tables()`. **Service** —
`server/follow-up.ts`: set/end target, add/mark home series, add/mark INR entry (dates not in the future, home readings
≤ 24 months back, next INR ≤ 6 months ahead), `getPatientFollowUp` (per open plan: active targets with the last value
against them — newest of the vital sign, the current final lab result by analyte code, the mean of the last home
series, the INR log, or a check result typed as a plain number with the same unit; another unit is shown as "not
comparable", never converted — the usual targets not yet set, the INR log), and `listDueInr` for the worklist.
Recording home series needs `general_medicine.record` + `clinical.write` (assistants can enter the patient's
notebook); targets and INR entries need `general_medicine.sign` + `clinical.sign` (practitioners). The software offers
which targets usually belong to a programme and never proposes a value. Audit `general_medicine.target_set /
target_ended / home_bp_added / home_bp_entered_in_error / inr_recorded / inr_entered_in_error` (no values in
metadata). **UI** — the clinical tab section is now "Cibles et contrôles des suivis": per plan, targets (value, last
measure and its source, above/below/in range mark), then the INR block for anticoagulation plans (last INR, dose,
next date, log with error marking), then the scheduled checks; a "Relevés d'automesure" card (mean of the last
series against the home target, history with readings). The home series dialog takes up to 60 rows (date, moment,
systolic, diastolic, pulse; empty rows ignored, live mean, error on the row concerned; two-line blocks on phones).
`/s/general_medicine/monitoring` lists INR tests due or late with the checks; the visit section "Suivi chronique"
adds targets out of range and INR due. **Fix** — `fieldErrorsOf` (`src/lib/action-state.ts`) refused message keys
containing `_`, so every `specialtyModules.general_medicine.*` field error showed "required" (10A was affected too).
eGFR trend and CKD stage stay 📄 until a formula source is chosen. **Verification** —
`src/specialties/general_medicine/tests/follow-up.test.ts` (usual targets, comparison rules, check-result parsing,
series mean, formatting, form validation) and `tests/integration/general-medicine-follow-up.test.ts` (full flow:
targets against a vital, a lab result, a home series, the INR log and a check result; replacement history, error
fallback, database guards, paused and completed plans, worklist, audits without values; roles, dental-only clinic,
cross-tenant writes, module removal); `grants.test.ts` covers the new no-delete and append-only tables. Browser pass
FR/EN/AR at 1280 and 390 (targets with range error, INR entry, home series with a row error kept on the right row and
moment, worklist, visit section), no console errors, no horizontal overflow. Gate: 481/481 tests, tsc 0, eslint 0,
build 0.

Session 109 (Claude): General medicine 10A, **module and scheduled checks on chronic follow-up plans** (catalogue §2,
§1.9). The user asked on 2026-12-28 to "continue other specialities": dentistry D4–D7 stay open in the list. **Module**
— `src/specialties/general_medicine/` registered (manifest, contributions, messages), permissions
`general_medicine.read/record/sign/manage` in the practitioner (all four) and clinical assistant (read, record)
templates; migration 0090 gives them to every clinic's existing roles as 0072 did for dentistry (owners; roles that
read/write/sign clinical records; owner and practitioner manage; dental system roles left out) — the keys do nothing
until the clinic practises general medicine. Module pages appear in the sidebar and the mobile "More" sheet, next to
Results (`specialtyPages()` in `server-registry.tsx`, `navigation[].icon` in the manifest type). **Data** — migration 0090:
`general_medicine_monitoring_checks` (patient, chronic plan `care_plan_id`, code from a fixed list or "other" with a
name, interval 1–60 months, first due date, practitioner; `active → stopped`; one active check per code and plan) and
`general_medicine_monitoring_records` (done date, short result ≤ 500, practitioner; never edited, only marked entered in
error with a reason). Triggers refuse another clinic's patient, practitioner or check, a plan of another patient, a
check created stopped, any change of owner or of a stopped check, a record on a stopped check; module-scoped policy,
full `custom_policy_tables()` and `no_delete_tables()`. **Service** — `server/monitoring.ts`: list per patient (open
plans, their active checks, last valid record, next date = last done + interval or the first due date, state late /
due within 30 days / ok, the programme's usual checks not yet scheduled), add (same advisory lock as the core's plan
changes; refused on a completed plan), change interval, stop, record (not in the future; refused once the plan is
completed), mark record in error, and the clinic worklist (active plans only, archived/deceased patients left out,
late only or by practitioner, 500 rows with a "first 500" note). The software suggests which checks usually belong to
a programme and never proposes a frequency. Audit `general_medicine.check_added / check_interval_changed /
check_stopped / check_recorded / record_entered_in_error` (no result or reason in metadata); the activity filter
"Clinical" now also covers `periodontal.`, `endodontic.` and `general_medicine.` (dental actions were missing).
**Starter questionnaire** — clinics without dentistry get `MEDICAL_STARTER_QUESTIONS` (bleeding question without dental
wording); a clinic practising dentistry keeps the dental version. **UI** — clinical tab "Contrôles programmés": one
card per open plan (paused marked and explained), check rows (frequency, last done and result, due badge), "Noter
fait" dialog, history with entered-in-error marking, frequency change and two-step stop, usual-check shortcuts that
open the scheduling dialog pre-filled (frequency left empty on purpose); `/s/general_medicine/monitoring` "Contrôles à
faire" (30 days / late, all practitioners / my patients); visit screen section "Contrôles du suivi" when a check is
late or due. Typed results without letters ("7,2 %") are set left to right so Arabic does not move the unit.
FR/EN/AR strings, activity and table labels. **Verification** — `src/specialties/general_medicine/tests/monitoring.test.ts`
(usual checks per programme, labels, next date and month ends, states, input rules, role templates, medical starter
questionnaire) and `tests/integration/general-medicine-monitoring.test.ts` (full flow: scheduling, duplicates, dates out
of range, record, error marking, immutability, no delete, interval change, stop and re-schedule, worklist filters,
paused and completed plans, audit without clinical content; roles, dental-only clinic refused, another patient's plan,
cross-tenant writes, module removal). Browser pass FR/EN/AR at 1280 and 390 (plan cards, scheduling with error echo,
record, history, worklist, More sheet, visit section), no console errors, no horizontal overflow. Gate: 471/471
tests, tsc 0, eslint 0, build 0.

Session 108 (Claude): Dentistry D3, **endodontic record** (catalogue §3.1). **Data** — migration 0089:
`dentistry_endo_treatments` (one tooth, permanent or primary; initial or retreatment; optional pulpal and periapical
diagnosis in AAE 2009 terms, chosen by the practitioner; start, practitioner, comment; `open → completed | abandoned`,
`completed → entered_in_error`, reasons required; one open treatment per tooth, unique partial index),
`dentistry_endo_canals` (code from a fixed list, reference point, working length in tenths of mm 3.0–40.0 by 0.5,
apex locator/radiograph, ISO master file and taper; changed only while open, "removed" instead of deleted) and
`dentistry_endo_sessions` (date, practitioner, steps, irrigants, intracanal medication, obturation technique and
sealer, optional performed procedure of the same patient and tooth; never edited, only marked entered in error while
open). Checks tie materials to their step (technique iff obturation, medication only with its step). Triggers refuse
another clinic's patient, practitioner, treatment or procedure, a session before the start, any change once the
treatment is closed; dentistry-scoped policy, full `custom_policy_tables()` and `no_delete_tables()`. Code lists live in
`src/specialties/dental/endo.ts` (no `@/` imports: the schema reads them). **Service** — `server/endo.ts`: open
(advisory lock per patient), update details (start cannot pass the first session), save/remove canal, record session,
mark session in error, complete (dentistry.sign + clinical.sign, attestation, every canal with a working length and a
valid obturation session; dated on the last obturation; adds an odontogram `root_canal` finding unless the tooth already
shows one, linked to the obturation procedure when it is on that tooth), abandon, mark in error (the odontogram is
left to the practitioner). Audit `endodontic.treatment_opened / session_recorded / session_entered_in_error /
treatment_completed / treatment_abandoned / treatment_entered_in_error` (+ `odontogram.finding_created`). **UI** —
clinical tab "Traitements canalaires" (tooth, status, canals and sessions counts, opening dialog with the patient's
chart teeth); `/s/dentistry/patients/[id]/endodontic/[treatmentId]` (diagnoses, details form, one card per canal with
the tooth's usual canals as shortcuts, session list and form whose medication/obturation fields follow the ticked
steps, completion panel listing what is missing, abandon, mark in error; read-only table once closed); visit screen
section "Traitements canalaires en cours". Forms remount with the echoed values after an error (React resets
uncontrolled selects otherwise). FR/EN/AR strings, activity and table labels. **Verification** —
`src/specialties/dental/tests/endo.test.ts` (usual canals, master file notation, completion gaps, obturation date,
input rules) and `tests/integration/endo.test.ts` (full flow to completion and odontogram finding, database freeze,
immutable sessions, abandon then retreatment without a second finding, roles, medical clinic, future date,
cross-tenant writes, another patient's procedure, module removal). Browser pass FR/EN/AR at 1280 and 390 (opening with
error echo, canals, sessions, completion, panel, visit section), no console errors. Gate: 464/464 tests, tsc 0, eslint 0, build 0.

Session 108 (Claude): Dentistry D2, **periodontal chart** (catalogue §3.1). **Data** — migration 0088:
`dentistry_perio_charts` (patient, examination date, practitioner, comment; `draft → signed | discarded`,
`signed → entered_in_error` with reason) and `dentistry_perio_teeth` (one row per tooth: missing, implant, mobility,
buccal/lingual furcation, six-site arrays for probing 0–15, recession −5–15, bleeding, plaque, suppuration; site order
buccal D/M/M then lingual D/M/M). Checks on ranges, array sizes and "a missing tooth has no measurement"; triggers refuse
a patient/practitioner/chart of another clinic, any change to a signed chart except marking it in error, any change to a
closed chart, and any tooth change unless its chart is a draft. Both tables are dentistry-scoped (policy like
`odontogram_findings`, full `custom_policy_tables()`), never deleted (`no_delete_tables()`), grants set by the migration.
**Driver note** — postgres.js hands `NULL` items of an `int2[]` over as `NaN`; the module uses custom column types
(`siteNumbers`, `siteFlags` in `src/specialties/dental/schema.ts`) that turn them back into null. Reuse them for any
future numeric array. **Rules** — `src/specialties/dental/perio.ts`: viewer-left-to-right site order per quadrant,
probing round 18→28 then 38→48, figures (bleeding and plaque % of measured sites, sites ≥ 4 and ≥ 6 mm, mean depth and
attachment = depth + recession, never a diagnosis or stage), site-by-site comparison with a 2 mm threshold.
**Service** — `server/perio.ts`: create (teeth missing or implanted on the odontogram start that way), save one tooth
(draft autosave, not audited, row changes logged by the database), update draft details, sign (dentistry.sign +
clinical.sign, attestation, at least one measured site), discard, mark in error; audit `periodontal.chart_created /
chart_signed / chart_discarded / chart_entered_in_error`. **UI** — patient clinical tab "Bilan parodontal" (charts
with figures, new chart dialog, "compare the last two"); `/s/dentistry/patients/[id]/periodontal/[chartId]` (live
figures, the chart in arch halves, per-tooth editor with depth/recession inputs and bleeding/plaque/suppuration toggles,
"save and next tooth", details, sign/discard, mark in error, compare links); `/…/periodontal/compare?from=&to=` (figures
with "before", change row per site, counts improved/worsened); `/print/s/dentistry/periodontal/[chartId]` (signed
charts). FR/EN/AR module strings, activity and table labels. **Verification** —
`src/specialties/dental/tests/perio.test.ts` (site order, figures, comparison, tooth validation) and
`tests/integration/perio.test.ts` (prefill, autosave, sign freeze by service and database, error marking, discard,
list/compare, roles assistant/signer/receptionist/practitioner, medical clinic, cross-tenant writes, module removal)
pass. Browser pass FR/EN/AR at 1280 and 390 (draft entry, signed chart, panel, comparison, print), no console errors.
The local database container restarted once during the session: the Mac had about 3 GB of free disk. Gate: 453/453 tests, tsc 0, eslint 0, build 0.

Session 108 (Claude): **user changed the order** — finish every dentistry module first (D1–D7 in "Next steps"), then
every specialty module completely, one item each. Dentistry D1, **primary and mixed dentition chart** (catalogue §3.1).
**Data** — migration 0087: `patient_dentitions` (one row per patient, `permanent | mixed | primary`, who set it; updated
in place, never deleted: in `no_delete_tables()`; dentistry-scoped policy like `odontogram_findings`, registered in the
full `custom_policy_tables()`, grants SELECT/INSERT/UPDATE set by the migration; trigger refuses a patient or author
from another clinic and a patient change); `odontogram_finding_kind` gains `unerupted`, `erupting`, `exfoliated`, and
check `odontogram_findings_exfoliated_primary` keeps a shed tooth on a primary tooth (51–85). **Rules** —
`src/specialties/dental/dentition.ts`: chart from the practitioner's choice, otherwise from the age (under 6 primary,
6–12 mixed, 13+ permanent), otherwise permanent; `teethOf()` 32/20/52 teeth. **Service** — `getOdontogram` returns
`dentition {value, source, age}`; `setPatientDentition` (dentistry.record + clinical.write, audit
`odontogram.dentition_changed` with the chart only); shed only on a primary tooth (zod + service + database). **UI** —
the odontogram gets a Permanente/Mixte/Temporaire switch with the reason shown (age, practitioner, unknown age); the
mixed chart puts each primary tooth under the permanent tooth that replaces it, primary teeth are round and smaller; a
notice lists teeth with active findings hidden by the current chart; "shed" is offered only on primary teeth; the
tooth-number guide gains the primary teeth. FR/EN/AR strings (module messages, `errors.primaryToothOnly`, activity
label and table label). **Verification** — `src/specialties/dental/tests/dentition.test.ts` (age rules, teeth sets,
shed validation) and `tests/integration/dentition.test.ts` (age default and choice, audit, no delete; primary findings,
eruption, shed refused on a permanent tooth by service and database; permissions, module removal, cross-tenant and
outside author) pass; the existing odontogram tests still pass. Browser pass FR/EN/AR at 1280 and 390 (default,
mixed, primary, guide), no console errors. Full gate: `npm test` 446/446 (108 files), `tsc --noEmit`, `eslint src
tests scripts` and `next build` all exit 0.

Session 107 (Claude): Specialty step 9, slice B, **visit closing and co-signature** (catalogue §1.3). **Data** —
migration 0086: `encounters.closed_by_user_id` (FK users) with check `encounters_closed_ck` (a closed encounter is
`completed`, has `completed_at` and belongs to an appointment) and trigger `app_private.guard_encounter_closing()`: a
closed visit never changes status, completion time or closer ("closed visit cannot reopen"), and the closer must be an
active member of the clinic. Additive only. **Service** — `closeVisit(ctx, patientId, appointmentId, attested)`
(`clinical.sign`, attestation required, same advisory lock as the encounter's opening, `for update`): refused while a
note of the visit is draft or in review (`notesUnsigned`), when nothing was recorded yet (`nothingToClose`) or when
already closed; audit `encounter.closed` (metadata: appointment id only). `getVisitCockpit` returns the encounter
(`closed`, `closedAt`, `closedBy`) and flags notes of a closed visit written after its closing as `addendum` (they still
join the same encounter, the visit stays closed). Co-signature: `signNote` already let a signer sign an `in_review` note
written by an assistant; the audit now carries `{ cosignature: true }` when signer ≠ author, the note page labels the
original version "contresignée par …", `listNotesToCosign(ctx, "mine" | "all")` (clinical.read) lists notes waiting
for signature and `countNotesToCosignIn` feeds a new `notesToCosign` notification (signers, links to
`/results#notes-to-cosign`). **UI** — visit cockpit: a "Clôture" card in the aside (not started / notes to sign with
links / attestation + "Clôturer la consultation" for signers / "Clôturée le … par …"), a 7th checklist step when the
visit has an appointment, an "added after closing" badge on addendum notes; `/results` gains a "Notes à contresigner"
section (Mine/All scope) for signers. FR/EN/AR strings, activity label `encounter_closed`. **Verification** —
`tests/integration/visit-closing.test.ts` (3 scenarios: assistant's note co-signed then visit closed, refusals for
attestation, permission and unsigned notes, addendum flag, audit metadata, notification count; database refuses
reopening by status, closer or completion time; cross-tenant isolation, outside closer and the check constraint) passes.
Browser pass on the demo clinic (local appointment copied to today) FR/EN/AR at 1280 and 390: not-started, blocked,
ready, closed states, co-sign list and addendum badge, no console errors; the Arabic "closed by" line isolates the
date and the Latin name. Full gate: `npm test` 440/440 (106 files), `tsc --noEmit`, `eslint src tests scripts` and
`next build` all exit 0.

Session 107 (Claude): Specialty step 9, slice A, **vaccination record** (catalogue §1.8). **Data** — migration 0085:
`vaccination_events` (append-only series `vaccination_id` + `supersedes_id`, one root and one successor: vaccine from a
list of 21 names or a typed one, brand, dose number or booster, date given, given here by a member or elsewhere with a
place and how it is known (booklet, patient, relative, other doctor), lot and expiry, route and site (no site for oral
and nasal), next dose date set by the clinician, reaction observed, note, entered in error with a reason); a trigger
checks patient, vaccinator and superseded event belong to the same clinic; `follow_up_reason` gains
`vaccination_due` and the `patient_contacts_reference` check accepts it like `recall`. No vaccination calendar is
applied: the official one is still to be provided. **Rules** — `clinical.read`/`clinical.write`; no future date; next
dose after the date given; the latest dose of a vaccine answers an earlier "next dose" date; a correction keeps where
it was given and the reaction; audited `vaccination.*` without clinical text. **Screens** — patient file → Santé →
Vaccinations (next doses late / due within 30 days / planned, doses grouped by vaccine, record/correct/reaction/error
dialogs, expired-lot warning); printable vaccination card `/print/vaccinations/[patientId]` (interface language, next
planned doses); Relances → Vaccins (shown in clinics practising medicine or when a dose is due): next doses within
7 days or up to 90 days late, one row per patient with the date only, the message never names the vaccine, 14-day
snooze. **Verification** — `tests/integration/vaccination.test.ts` (4 scenarios: record/next doses/events/append-only
and database checks/audit without clinical text/card; rules and permissions; follow-ups with snooze; cross-tenant),
`src/features/vaccination/model.test.ts`; browser pass FR 1280, EN 1280/390, AR 1280/390 (section, dialog, card,
Relances): same-day doses now keep their first-recorded order and "corrected" shows only after a correction.

Session 106 (Claude): Specialty step 8, slice B, **laboratory and imaging orders and their results** (catalogue §1.6).
**Data** — migration 0084 (additive): order details on biology/imaging prescriptions (`urgency`, `clinical_info`,
performing correspondent `performer_id` or typed `performer_name`; a check keeps them off other kinds);
`diagnostic_order_events` (append-only, each kind once: sample/exam performed, closed without result with a reason);
`diagnostic_results` (append-only series `result_id` + `supersedes_id`, one root and one successor: kind, linked order,
laboratory, title, collection and report dates, conclusion, scanned report from the patient's documents, final or
entered in error with a reason), `diagnostic_result_values` (up to 60 lines: analysis code from a list of 20 or free
label, numeric or text value, unit, range low/high/text, informative mark low/high/abnormal) and
`diagnostic_result_events` (reviewed, patient informed; tied to one version). Triggers check that patient, order (same
patient and kind), laboratory, file and members belong to the same clinic. **Rules** — entering and correcting results,
closing orders and "patient informed" need `clinical.write`; "reviewed" needs `clinical.sign`. A correction is a new
version and asks for a new reading; an order with a result cannot be closed; dates are never in the future or before
the order. Marks come from the laboratory's own range and never replace the reading. Overdue: 14 days for biology,
30 for imaging, without a result. Audited `diagnostic_order.*` and `diagnostic_result.*`, no values in the metadata.
**Screens** — prescription dialog (biology/imaging): quick-add panels or exams in the prescription language, clinical
information, laboratory from the directory, urgent; printed on the order. Patient file → new tab **Examens**: pending
orders with their steps, results (values table with fixed columns, marks, scanned report, read/informed lines,
correction and "entered in error"), curves per analysis with at least two numeric points (the range as a band; a unit
change starts a new curve), finished orders folded. **`/results`** (nav "Résultats", count of results to read for
signers, notification): results to read in place (mine = orders I signed + results without order; or the whole
clinic), overdue orders, open referrals (to answer, awaiting a report). Values display in the interface language
("1,32" in French, Latin digits in Arabic) and read back through the same parser. **Verification** —
`tests/integration/diagnostics.test.ts` (5 scenarios: order details and print, overdue, results with review/correction/
error/append-only/audit, validation and curves, cross-tenant), `src/features/diagnostics/model.test.ts` (12 tests);
full suite 429/429, `tsc`, `eslint`, `next build` green; browser pass on the demo clinic (urgent biology order with
three panels → print → two older HbA1c → full answer → read from `/results`) FR 1280, EN 1280, AR 1280/390: fixed after
review: French decimal commas, value and unit kept as one left-to-right run in Arabic, marks reduced to their arrow on
narrow cards so nothing scrolls out of view.

Session 106 (Claude): Specialty step 8, slice A, **correspondent directory and referrals** (catalogue §1.7). **Data** —
migration 0083: `correspondents` (doctor, hospital/clinic, laboratory, imaging centre or other; name, specialty, wilaya
code, address, phone, e-mail, notes; archived, never deleted: registered in `no_delete_tables()`),
`patient_referrals` (append-only: outgoing to a correspondent, incoming from one, or internal to another specialty of
the clinic with an optional colleague; reason, urgency, date, referral letter issued from the clinic or scanned letter
received; the correspondent's name is copied on the day) and `patient_referral_events` (append-only, each kind once:
sent, seen, report received, report sent back, cancelled with a reason). Triggers check patient, correspondent,
members, letters and files belong to the same clinic and patient. **Rules** — `clinical.read`/`clinical.write`
(directory included; the settings page is linked for `clinical.read`). Steps only move forward (a step may be
skipped): outgoing sent → seen → report received; incoming and internal seen → report sent; cancelled until the report
closes it. No date in the future or before the referral. Internal referrals need a specialty the clinic practises and
cannot name oneself; they appear to members of that specialty (or to the named colleague) until answered. Ids from
forms are checked before any query. Audited `correspondent.*` and `patient_referral.*`, metadata without clinical
content. **Screens** — Settings → Correspondants (search, grouped by kind, archive/restore, tel/mailto links); patient
file → Dossier médical → Orientations (new referral dialog with directory or typed name, "add to the directory" inline,
letter or scanned file picked from the patient's documents, step buttons with date, note, report attachment).
**Verification** — `tests/integration/correspondence.test.ts` (5 scenarios incl. cross-tenant and database refusals),
`src/features/correspondence/model.test.ts` (steps, labels for every value and error in FR/EN/AR); full suite 412/412,
`tsc`, `eslint`, `next build` green; browser pass on the demo clinic FR/EN 1280, AR 1280/390 (directory, referral list,
dialog): the referral rows now stack below 42rem of their card, and the cancel step reads "Annuler l’orientation".


Session 105 (Claude): Specialty step 7, **structured history, allergies, current medications, insurance/Chifa**
(catalogue §1.1). **Data** — migration 0082: five append-only event tables, each item a series (`*_id` + `supersedes_id`,
one root and one successor per event, enforced by unique indexes): `patient_allergy_events` (allergy or intolerance,
category, substance, reaction, severity unknown→life-threatening, suspected/confirmed, source, onset date; active,
inactive or entered in error, a reason required for the last two), `patient_history_events` (medical, surgical with
year or exact date, family with the relative, implants and devices with brand/serial in the details; removal with a
reason), `patient_profile_events` (one series per patient, each save a full snapshot of one section: blood group and
Rh, "no known allergies", tobacco status with pack-years and quit year, chemma/smokeless tobacco, alcohol, activity,
diet, sleep, occupation and exposures, lives alone, caregiver, obstetric G/P, caesareans, losses, living children),
`patient_medication_events` (current treatments: this clinic's prescription line, another doctor's or
self-medication; stop with date and reason, resume, entered in error; a prescription line is taken once) and
`patient_coverage_events` (CNAS, CASNOS, military fund, private insurer or company with its name, insured number, Chifa
card number, insured person or dependant with the insured's name and relation, 100 % chronic cover with end date,
rights valid until; ended with a reason). `app_private.validate_medical_record_links()` checks patient, series and
prescription line (same clinic, same patient, not another patient's line). Check constraints use `coalesce`: a bare
`length(trim(x)) >= 1` is NULL for a NULL `x`, and PostgreSQL lets a NULL check pass (found by the tests). **Rules** —
history, allergies, profile and treatments need `clinical.read`/`clinical.write`; insurance cover is administrative
(`patient.read`/`patient.update`: reception records it, the accountant reads it). Recording an allergy withdraws "no
known allergies"; "no known allergies" is refused while one is active. Obstetric summary refused only for a patient
recorded as male, with consistent totals. No date in the future; no official number format is assumed for the insured
or Chifa numbers (said on screen). Audited `allergy.*`, `history.*`, `medical_profile.updated` (section only),
`medication.*`, `coverage.*`, never with clinical content. **Safety** — active structured allergies join the patient
header alerts and the visit cockpit safety card (most dangerous first, severe and life-threatening shown as critical),
and the prescription notices (matched like the free-text allergy alerts). **Screens** — "Santé" tab: medical record
above the questionnaire (allergies, current treatments with "prescribed here, not yet in the list" from the last 12
months of medicine prescriptions, history in four groups, profile sections each edited alone, pack-years calculator
with its formula); "Informations" tab: insurance cover card. Columns follow the container width (stacked next to the
patient sidebar). **Tests** — `src/features/medical-record/model.test.ts` (pack-years, profile rules, sections, alert
level, a label for every value and every error code in FR/EN/AR) and `tests/integration/medical-record.test.ts`
(7 scenarios: allergy lifecycle and "no known allergies", prescription notices, history, profile sections, treatments
from prescriptions and cancelled ones, insurance cover by reception, permissions, other clinics, RLS, immutability,
database checks). **Browser pass** (local `web-localdb`, fictitious demo clinic, Playwright): every form filled through
the UI, FR and EN at 1280 px, AR at 1280 and 390 px, details tab, visit cockpit; no console errors. Fixed during the
pass: two-column cards were too narrow next to the patient sidebar (text under the buttons), the allergy list and header
put a mild intolerance before a life-threatening allergy, and Latin user text in `dir="auto"` blocks hugged the left
edge in Arabic (now `<bdi>`). Verification: 400/400 tests (99 files), typecheck, repository-wide lint, Drizzle drift
check (no changes) and `next build` are green. **Not built** — patient photo, one-page printable summary and the
timeline (the rest of §1.1), official insured/Chifa number formats, Chifa electronic claims, insurer conventions in
billing (§1.11), structured medication codes (needs the medicine nomenclature).

Session 104 (Codex): refined **services by specialty** to match the user's clinical rule. The session 102 picker treated
specialty as a ranking and exposed every unrelated category through “show other specialties”; favourites and recents
also bypassed it. Specialty is now an enforced scope: catalogue, procedure picker, treatment-plan picker, favourites
and recents show only shared categories, the practitioner's/active specialty, and compatible general-medicine
categories. General medicine is inherited by physician specialties (paediatrics, gynaecology-obstetrics, cardiology,
dermatology, ophthalmology, ENT, endocrinology and psychiatry), never by dentistry, physiotherapy, radiology,
laboratory or unknown `other`. Those physician clinics are seeded with `MED-CONS` and `MED-CARE`; existing clinics see
them in “starter lists available” and can add them without changing their own prices. Server checks refuse an
incompatible service even if a client forges a procedure or treatment-plan request. The catalogue page is scoped to
the device's active specialty, its copy explains the rule in FR/EN/AR, and changing the performing clinician clears a
selection that is no longer permitted. Verification: 386/386 tests (97 files), typecheck, repository-wide lint,
Drizzle drift check and the Webpack production build (60 static pages) are green. The required Turbopack build reaches
only the existing runner `print.css.css` helper-port `EPERM`, normally and after escalation. The local server started
successfully for the required unslop check, but the in-app browser security gate refused localhost observation before
the page could be inspected; session 102 remains the latest visual browser pass for this unchanged catalogue layout.

Session 103 (Claude): **Prescriptions browser pass** (owed since session 101), on the `web-localdb` preview with a
throwaway clinic (dentistry + cardiology). **Checked** — the dialog in FR and AR (allergies box, kind, language, line
editor, live preview, notices, favourites), issuing in both languages, the A5 and A4 printouts in FR and in AR (RTL title,
Latin medicine names isolated, "as needed" line, advice, doctor box, QR footer shown when `PUBLIC_APP_URL` is public),
the list and the dialog at 375 px, and `/verify/<token>` signed out (curl without cookies: clinic, doctor, type, number,
date, nothing about the patient or the content; unknown code → "document not found"; `noindex`), in FR and AR.
**Fixed** — (1) frequency and duration: the bare "Nombre" box sat apart from its unit; each is now one fieldset (count +
unit side by side) whose count is named for what it counts ("Nombre de prises" / "Nombre d’heures" / "Nombre de jours,
semaines ou mois"), and "hours" reads "heures entre les prises". (2) The list row in Arabic was left-aligned (`dir="auto"`
on the whole line); each medicine name is now its own `<bdi>`. (3) The success state's buttons read "A4" alone; they
now say "Imprimer (A5)" / "Imprimer (A4)" (FR/EN/AR). (4) At 375 px the three row actions took half the row and cut the
medicine names; they now sit under the text on a phone, beside it from `sm`. (5) Printouts and the verification page
said "Dr Dr …" when the doctor typed "Dr" in their own name: prescriptions and certificates now use `withTitle`, moved to
`src/lib/person-name.ts`, which also no longer drops the title for surnames such as "Drici" or "Draoui" (the old check
was a bare prefix); `src/lib/person-name.test.ts`. (6) Then the rest of the app (user, "fix them now"): 47 places in 29
files that joined `title` and the name by hand (agenda, requests, waitlist, reception, dashboard, patient file, visit,
notes, procedures, odontogram, invoices and their printout, honoraria, reports, settings, team, portal, public waitlist
and booking) now call `withTitle`; 14 screens fetched with the test clinic show no "Dr Dr". Any new display of a
practitioner's name should use `withTitle(title, name)` from `src/lib/person-name.ts`, never a hand join. (7) Test
fix: `tests/integration/clinical-core.test.ts` recorded vitals at "today 09:15" Algiers time, which the service
rightly refuses as a future measurement when the suite runs before 09:15 there (it failed at 02:05); it now uses
yesterday 09:15.

Session 102 (Claude): **Services by specialty** (user, 2026-12-05: "prestations are different between dentists and
other doctors and specialities"). Before: dentistry had the dental starter list and every medical specialty got the same
10 generic `MED-*` services, all shown to every practitioner. **Data** — migration 0081: optional
`service_categories.practice_specialty` (one of the 14 keys, null = shared by every specialty, check constraint). The
migration files existing price lists: the 12 dental starter codes become `dentistry`; `MED-CONS`/`MED-CARE` become
general medicine, else "other", else the clinic's single medical specialty, else shared; `MED-DOC` stays shared.
**Starter lists** (`src/server/catalog/starter-catalog.ts`, demonstration prices in DZD, FR/EN/AR names, never an
official tariff): each specialty has its own: general medicine (`MED-CONS`, `MED-CARE`), paediatrics `PED`,
gynaecology-obstetrics `GYN`, cardiology `CARD`, dermatology `DERM`, ophthalmology `OPH`, ENT `ORL`, endocrinology
`ENDOC`, physiotherapy `KINE` (sessions and a 10-session package), psychiatry/psychology `PSY`, radiology `IMG`,
laboratory `LAB`, other `OTH`; any medical specialty adds the shared `MED-DOC` (certificate, report). Registration and
an operator adding a specialty seed the lists of the clinic's specialties. **Rules** — tooth, surface, arch and
quadrant (unit or anatomy) only in dental categories, or shared ones where the clinic practises dentistry
(`allowsDentalAnatomy`, checked by `createService`/`updateService` and by moving a category). **Pickers** — procedure
entry lists the performing practitioner's specialties and the shared categories first (the clinic's whole list when
they have none of their own); treatment plans use the signed-in member's; "Show other specialties (n categories)" opens
the rest; favourites and recent stay unfiltered. The picker popover now fits the screen height so the toggle stays
reachable on phones. **Catalogue page** — specialty filter and per-category specialty label when the clinic has
several specialties; create/edit category (code, FR/EN/AR names, specialty); "Starter lists available for your
specialties" card adds the missing lists of the clinic's specialties with their demonstration prices, never touching
existing categories or service codes (audited `catalog.category.created/updated`, `catalog.starter_added`); the
service dialog hides tooth/surface options for non-dental categories. **Tests** — `src/server/catalog/
starter-catalog.test.ts` (a list per specialty, unique codes, three languages, no dental units outside dentistry,
lists per clinic, migration codes match, picker scoping) and `tests/integration/service-specialties.test.ts` (seeding
with specialties, dental anatomy refusal, categories with audit and duplicate/specialty checks, adding missing lists
once without touching prices, roles, other clinics and RLS, database check, the migration's filing of old lists);
`practice-specialties.test.ts` updated (a dentistry + paediatrics clinic now gets `PED-*`, not `MED-CONS-*`).
**Browser pass** (local `web-localdb` preview, fictitious test clinic): catalogue in AR (RTL, 632 px) and FR (1280 px),
filter, starter card and adding lists, category dialog and creation, service dialog without tooth options for
cardiology, procedure picker scoped to the dentist with the toggle. Fixed during the pass: the specialty label
repeated the category name and sat inside the heading; the picker ran 80 px below a 806 px screen; the toolbar wrapped
at 1280 px. **Local preview note**: the `web` preview reads `DATABASE_URL` from `.env.local`, whose database is behind
(no `branches.wilaya`, migration 0076), so registration fails and the demo login is refused there; use the
`web-localdb` preview configuration for browser checks. **Not built** — official act codes (NGAP) and CNAS tariffs
(need the user's source), price per practitioner per specialty beyond the existing provider terms.


Session 101 (Claude): Specialty step 6, prescriptions. **Data** — migration 0080: append-only `prescriptions`
(11 kinds: medicines, lab tests, imaging, physiotherapy, nursing, speech therapy, glasses, contact lenses, hearing aid,
medical device, oxygen; yearly register number `RX-2026-00012` from `counters`; language fr/ar/en; frozen patient
snapshot with name in the prescription's script, age, and weight with its date for children under 15; frozen clinic
identity and doctor with specialty label; notices seen at issue; optional visit encounter; `renews_id`; 256-bit
verification token), append-only `prescription_items` (structured line: name, dose, frequency, as needed, timing,
route, duration, quantity, non-substitutable, refills, sessions, instructions, plus the printed sentence composed once
in the prescription's language), append-only `prescription_events` (one cancellation with its reason) and
`prescription_templates` (each practitioner's favourites, never deleted, switched off). Triggers check clinic, patient,
active practitioner, encounter and renewed prescription; a line can only be written in the transaction that creates
its prescription. `app_private.verify_prescription(token)` (SECURITY DEFINER) returns clinic, kind, number, date,
doctor and cancellation only. **Migration runner** — `scripts/migrate.ts` now applies one transaction per file with
Drizzle's bookkeeping unchanged: Drizzle's single transaction over all 80 files of an empty database (tests, a clinic
computer, a new Neon branch) ran out of PostgreSQL's lock table ("out of shared memory") once 0080 was added.
**Service** (`src/features/prescriptions/`) — each kind asks only for its own fields; issuing needs `clinical.sign` and
an active practitioner membership, an open file, and recomputes the notices on the server: a medicine name close to a
recorded allergy (words of 4+ letters, accents and case ignored, generic words skipped), the same medicine twice,
pregnancy or breastfeeding (latest non-withdrawn questionnaire answer or an active alert, never for a male patient),
child under 15 (and no recorded weight), patient 75 or older. Notices never block and are kept with the prescription;
the dialog says that drug classes and interactions are not checked. Cancel needs a reason (author, or
`org.settings.manage` for a colleague's); renewal issues a new prescription pointing to the old one. Favourites are per
practitioner, saved from the dialog under a name (saving again under that name updates it). Audited
`prescription.issued/cancelled` and `prescription_template.created/updated`. **Screens** — "Ordonnances" on the
patient file's clinical tab and in the visit cockpit (joins the visit encounter): list with kind, line names, number,
date, doctor, cancelled and renewal marks and the count of notices seen; dialog with recorded allergies (always shown),
child age and weight, type, language (patient's by default), favourite, line editor per kind with the printed wording
previewed, advice, live notices, save as favourite / remove favourite. Print page `/print/prescriptions/<id>`: A5 by
default, `?format=a4` for A4; frozen header, number, date, patient, kind title, numbered lines with the medicine name
isolated for Arabic, advice, doctor and specialty, signature and stamp box, QR to `/verify/<token>` (hidden on a
clinic-only address) and a red banner when cancelled. `/verify/<token>` now also answers for prescriptions.
**Tests** — `src/features/prescriptions/model.test.ts` (wording in FR/EN/AR, per-kind fields and limits, notices,
numbering, every label in every language) and `tests/integration/prescriptions.test.ts` (6 scenarios: numbering,
frozen lines, Arabic snapshot, public check without patient data, immutability and no late lines, child with allergy
and weight, cancel and renew, favourites per practitioner, visit encounter, roles, non-practitioners, other clinics and
RLS). **Not built yet** — the official medicine list, interactions and eGFR (need a licensed source and lab values),
the doctor's registration number and signature image on the printout, publishing to the portal or WhatsApp, a weight
dosing helper. Browser pass done in session 103 (dialog, FR/AR printouts, 375 px, signed-out
verification), with the fixes listed there.

Session 100 (Claude): Specialty step 5, certificates and letters. **Data** — migration 0079 `medical_documents`:
`medical_document_templates` (clinic copies per kind and language; never deleted, switched off), append-only
`medical_documents` (yearly register number `2026-00012` from `counters`, frozen title, text, structured values,
clinic identity snapshot, doctor snapshot, issue date in clinic time, 256-bit verification token, optional visit
encounter, `replaces_id` with one replacement per document) and append-only `medical_document_events` (one cancellation
per document, with its reason). A trigger checks clinic, patient, active practitioner, encounter, template and replaced
document; `app_private.verify_medical_document(token)` (SECURITY DEFINER) returns only clinic, kind, number, date,
doctor and status. **Service** (`src/features/medical-documents/server.ts`) — 12 kinds (sick leave with start, length,
end date and extension flag; fitness; physical and mental fitness; sport; school; descriptive injury with ITT days;
pregnancy; attendance; vaccination; referral letter; report; other); built-in FR/AR/EN texts live in the message files
(`medicalDocuments.builtin.*`) with `[placeholder]` fields filled from the file (patient in the document's script,
birth date, age, date, doctor, clinic) and the kind's values; the doctor edits the text before issuing. Issuing needs
`clinical.sign` and an active practitioner membership; the patient must not be archived or deceased. Cancel or replace
needs a reason; another author's document needs `org.settings.manage`; concurrent double withdrawals are stopped by
unique indexes and reported as "already cancelled". Audited `medical_document.issued/cancelled` and
`medical_document_template.created/updated`. **Screens** — "Certificats et courriers" on the patient file's clinical
tab and in the visit cockpit (issued there, the document joins the visit encounter): register with status, print,
replace, cancel; issue dialog (kind, document language defaulting to the patient's, template, kind fields, live text
until edited, "restore the template text"). Settings → "Certificats et courriers" for clinic templates (also shown to
signing practitioners, who now see Settings). A4 print page with the frozen header, number, text, "Fait le", doctor,
signature and stamp box, a QR code to `/verify/<token>` (hidden when the address is only reachable inside the clinic)
and a red banner when cancelled or replaced. Public page `/verify/<token>` (no sign-in, noindex): valid, cancelled,
replaced or not found, with no patient identity or content. The doctor's registration number is not printed yet (its
format is an open question in the catalogue §5); official models (CNAS sick leave, prenuptial, driving licence, death,
MDO) plug in as new kinds when the user provides them; reprints are not marked "duplicata" yet. Tests: unit (template
rendering, inclusive leave end date, numbering, every built-in text uses only known placeholders and its kind's
fields, field validation) and 5 integration scenarios (numbered frozen documents and public check without patient
data, database refusal of update/delete, audit metadata; replace and cancel with reasons, double withdrawal refused,
public status, colleague refused; clinic template in Arabic, duplicate name, switched off, never deleted, issued text
unchanged; visit encounter link and another patient's appointment refused; non-practitioner, role, cross-tenant and
database RLS refusals).
Browser check on a local production build (FR and AR, 1280 and 375 px): issue dialog with live text, French sick leave
and Arabic attendance issued, replacement with reason, register badges, A4 printouts (FR and RTL Arabic, QR shown with
a public address, hidden on localhost), replaced banner, public check page signed out (200, noindex, no patient data)
in FR and AR, templates dialog on mobile. Fixes from that check: the printout label group overwrote the "Imprimer"
button label (renamed `printout`, unit test added); after Arabic text the bidi algorithm showed `00002-2026`
(register numbers inside sentences are now wrapped in a left-to-right isolate); the check page title read
"Cuspide · Cuspide"; the doctor's name broke across lines on mobile. The local demo database keeps three fictitious
documents for demo patient Yacine Benali (append-only). Verification: 355/355 tests (92 files), typecheck, repository-wide lint
and `next build` green.

Session 99 (Claude): at the user's request ("the perfect medical software for the generalist, then each specialty's
modules, list them all"), wrote `docs/MEDICAL-CATALOG.md`: the shared medical core (patient file, agenda, encounter,
prescriptions, certificates common in Algeria, orders/results, referrals, vaccination, chronic care, procedures,
billing, portal, compliance), the general medicine module, and the modules of every first- and second-wave specialty,
each item marked built, partly built, to build, needs a source, or needs an external connection. Its section 6
proposes a new order for the Specialty track (certificates first; prescriptions with free-text lines without waiting
for the medicine list). The user confirmed that order the same day; the track below follows it. Documentation only; no code changed.

Session 98 (Claude): finished Codex's uncommitted Specialty step 4. Codex had stopped mid-change: `encounters` had an
`appointment_id` in the Drizzle schema without a migration, which would have broken every encounter insert (fast
procedure entry, plan conversion). **Data** — migration 0077 `clinical_core` (Codex): append-only `vital_observations`,
`patient_problem_events` and `chronic_care_events` (event series linked by `supersedes_id`, one successor each; a trigger
checks clinic, patient, active provider, encounter and series); SOAP and "Suivi chronique" note templates for medical
clinics. Migration 0078 `visit_encounters` (Claude): `encounters.appointment_id` (FK, unique; trigger: same clinic and
patient, never re-pointed). **Visit encounter** — the first vital, problem or note recorded in the visit cockpit opens one
`open` encounter for that day's active appointment (practitioner, site and date taken from the appointment, audited
`encounter.opened`); later records reuse it; records entered from the patient file have none
(`src/features/clinical-core/visit-encounter.ts`). **Vitals** — 10 typed measures with fixed units and plausibility
ranges (systolic above diastolic), method, real time in clinic zone, responsible practitioner, BMI from the latest
weight and height, one trend line per measure; "entered by" appears only when the typist is not the practitioner.
**Problems/diagnoses** — label typed by the clinician (ICD-10 waits for the official FR/AR source; the dialog says so),
longitudinal/primary/secondary, onset date, resolve/reopen as new events (resolution date in clinic time).
**Chronic follow-up** — hypertension, type 2 diabetes, asthma/COPD, dyslipidaemia, thyroid, other: clinician-set goals,
plan and next review date; pause/resume/complete as events; overdue marker; a completed plan is closed to change; shown
only when the clinic practises something besides dentistry. The panel sits on the visit cockpit and the patient file's
clinical tab, and its columns follow its own width (container queries). Claude's review fixes: resolution date used
the UTC day; "IMC" was hard-coded French; chronic follow-up showed in dental-only clinics; "resolve" threw on a double
click; dialogs too narrow for their two-column fields; the signed-in practitioner is now preselected. Tests: 5
integration scenarios (immutable vitals and BMI; resolve/reopen with clinic-day date and repeated-state refusal;
chronic states and closed plan; visit encounter shared by vital, problem and note with one audit event, refusals of
another patient's appointment in the services and in the database; cross-tenant and role refusals) and the updated
starter-template expectations. Verification: 344/344 tests (90 files), typecheck, repository-wide lint and `next build` green;
both migrations applied to local PostgreSQL. Browser (local production build on local PostgreSQL, fictitious demo
patient): booked a same-day appointment, recorded a blood pressure, a problem and a hypertension follow-up from the
visit cockpit; the database shows them on the appointment's open encounter. A dental-only clinic shows vitals and
problems without chronic follow-up (the medical view was checked by temporarily adding general medicine to the local
demo clinic, then reverted). Arabic RTL at 1280 px and 375 px without horizontal overflow; no console or server
errors. Not built yet: closing/signing at encounter level and co-signer, specialty-declared encounter sections (comes
with the general medicine module, step 8), procedures recorded from the visit still create their own completed
encounter, ICD-10 codes (source needed).

Session 97 (Codex): refined the directory list after the user's review. Results now render in calm groups of 12;
when more exist, the list footer states how many are visible and adds the next 12 through a URL-preserving
"Afficher plus" action, so large wilaya/all-Algeria searches do not produce an unbounded first screen. Service
descriptions stay at two lines and receive an accessible "Voir plus / Voir moins" control only when the rendered text
actually overflows (responsive `ResizeObserver`, not an arbitrary character count). Filters and searches reset the
progressive count, while loading more preserves the current query, trade and wilaya. Added matching FR/EN/AR copy.
The `unslop` browser check covered the real French directory at 390 px: the five local active listings render without
an unnecessary pagination/description control and without horizontal overflow. Verification: 339/339 tests (89
files), typecheck, repository-wide lint and the Webpack production build (59 static pages) are green. The required
Turbopack build again reaches only the existing runner `print.css.css` helper-port `EPERM` boundary.

Session 96 (Codex): redesigned the clinic-facing professional directory after auditing the real screen with the
`unslop` workflow. The generic three-column card catalogue is now a compact professional address book: search by name,
service, commune, address, description or wilaya; wilaya and trade filters live in one toolbar and remain in the URL;
the result count and active query are explicit; every row has a stable trade marker, the wilaya code/name signature and
a contact hierarchy where calling is primary, WhatsApp secondary and email tertiary. Empty searches can be cleared
without losing the current scope. The proposal action is deliberately secondary to search, and the verification/privacy
note has a quiet trust marker. FR/EN/AR strings remain in parity. Browser verification against local PostgreSQL covered
the real seeded directory in French, a successful `Hydra` search (5 to 1 result), Arabic RTL and a 390 px viewport
(no horizontal overflow); French and the default viewport were restored afterward. Verification: 339/339 tests (89
files), typecheck, repository-wide lint and the Webpack production build (59 static pages) are green. The required
Turbopack build still reaches the existing runner-only `print.css.css` helper-port `EPERM`, both normally and after
escalation; it reports no application compile error before that sandbox boundary.

Session 95 (Claude): finished the user's request to Codex — a directory ("marketplace") of nurses, pharmacies, resident
doctors, care assistants, suppliers, laboratories, ambulances, biomedical technicians and other trades that pay the
platform monthly to be shown to the clinics of their area. Codex had left an unapplied, generated-only migration
(free-text `city`, no RLS, revoke or functions) plus schema, constants and permission keys; nothing had run anywhere, so
the migration was rewritten as 0076 `marketplace`. Decisions: locality is the two-digit **wilaya code** (69 wilayas since
law 26-06 of April 2026, `src/lib/wilayas.ts`; codes 59–69 from decree 26-206), never free text; the directory opens on
the wilaya of the site the person works at (`branches.wilaya`, set in Settings → Sites) and can widen to another wilaya
or all of Algeria. Clinic staff propose (owner + built-in reception, `marketplace.manage`); everyone with clinical or
agenda access reads (`marketplace.read`, core keys, free for clinics; existing roles updated by the migration). A
proposal stays hidden until the operator verifies it and a recorded payment covers today (Africa/Algiers); members pay
the operator directly (CCP, BaridiMob, transfer, cash) and the operator records an immutable receipt — no checkout.
Order is alphabetical and cannot be bought; nothing is deleted (suspend/withdraw with a reason); every operator change
is an event with its author. Contacts: call, WhatsApp, email. Hidden on the clinic computer (platform data is not
synced). Duplicate phone per trade refused; 20 pending proposals per clinic at most. Tests: 5 integration scenarios
(proposal hidden until verified and paid, wilaya/category filters, site default and wilaya check, expiry/suspension and
history, duplicates/limit/input, no direct table access, non-member and role refusals) and a wilaya unit test.
Verification: 339/339 tests (89 files), typecheck, repository-wide lint and `next build` green; migration applied to
local PostgreSQL. Browser (local production build on local PostgreSQL, fictitious listings): directory FR at 1280 px,
empty state with other wilayas, Arabic RTL, 375 px mobile, site form wilaya select, platform console verify → payment →
visible → history; no console or server errors. Not built: a public page where professionals sign up or pay themselves
(they go through the operator for now).

Session 94 (Codex): completed the user's two requested controls. Migration 0075 adds a constrained, accessible agenda
colour to each practitioner and assigns distinct colours to existing practitioners per clinic. Owners can change the
colour from Agenda settings; the day view uses a calm section stripe and dot, while the week view marks each appointment
without replacing its semantic status colour. The mutation requires `org.settings.manage`, stays tenant-scoped and is
audited. The platform console now creates a single-use 24-hour password-reset link for the active clinic owner, optionally
resetting MFA only when the owner uses it; each new link revokes older links and the operator never sees or chooses the
password. Cross-tenant and non-operator cases are integration-tested. Browser audit covered the real mobile agenda/settings
screens, the owner-recovery dialog, French and Arabic RTL; a demo practitioner's colour was changed to violet end to end.
Migration 0075 was applied to local PostgreSQL and the Drizzle schema has no drift. Verification: 330/330 tests (87
files), typecheck, repository-wide lint and the supported Webpack production build (58 static pages) are green. The
required Turbopack build still reaches the documented runner-only `print.css.css` helper-port `EPERM`, normally and after
escalation; it reports no application compile error before that sandbox boundary.

Session 93 (Codex): completed **staff specialties and navigation by specialty** end to end. Migration 0074 gives every
membership and pending invitation a non-empty, canonical specialty subset; existing rows inherit their clinic scope, a
database trigger refuses unknown or out-of-clinic assignments, and invitation acceptance copies the immutable scope to
the new member. The team screen assigns specialties when inviting or editing staff, shows them on protected owners and
invitation history, and keeps multi-role permissions cumulative. Owners automatically receive every active clinic
specialty. Session permissions are now filtered by the member's assigned specialties, then a device cookie selects one
assigned specialty for module-owned shell, patient and visit contributions without granting access. The calm clinical
switcher is hidden for single-specialty staff. Migration 0074 applied to local PostgreSQL and the configured Neon
development branch. Browser audit on the real `/settings/team` screen covered mobile and 1440 px desktop in French plus
Arabic RTL: selecting general medicine removes the FDI tool and returning to dentistry restores it; French/dentistry
were restored afterward. Verification: 328/328 tests (87 files), typecheck, repository-wide lint, Drizzle drift check
and the Turbopack production build (58 pages) are green.

Session 92 (Claude): reviewed and committed Codex's session 91, which stopped at its usage limit before committing.
Corrections: (1) wording. "Ressource de soins" is not a word clinicians use and it had replaced "Fauteuil" in every
dental clinic's errors, activity log and settings. Screens that know the clinic use `clinicalResources.<kind>` through
`useClinicalResourceLabels()` (Fauteuil / Salle de consultation / Fauteuil ou salle); static strings (errors, activity
log, record-change table, site and agenda-settings subtitles) say "fauteuil ou salle", as the queue already did. Unused
keys removed (`agenda.chair|noChair`, `agenda.queue.chair|unassigned`, `agendaSettings.chairs|chairName|chairPlaceholder`).
(2) The public home page keeps its dental wording until the brand decision (Codex had removed "les dents concernées").
(3) Practice type `pediatric` reads "Cabinet pour enfants" (stored value unchanged; Codex's "Pédiatrie" mislabelled
pediatric dental clinics and duplicated the specialty checkbox); the other practice types keep their former labels.
(4) The visit card of the dentistry module uses the shared `VisitSection` (same look as the core sections, tooth icon
instead of sparkles) and its strings moved to the module (`specialtyModules.dentistry.visit|toothGuide`). The two-card
row stacks beside the checklist column (it overflowed in French at 1280 px) and a narrow card puts its action under the
description. (5) The unused `sharedAlertKinds()` helper was removed; manifests only declare alert kinds for now.
(6) Migration 0073 wraps the specialty check in a sub-select (evaluated once per query, not per row); the policy is
otherwise Codex's. Database note: `.env` `DATABASE_URL` points at a Neon development database (not production, checked
by endpoint); `DATABASE_URL_ADMIN` and `npm run db:migrate` use local PostgreSQL. Codex applied migrations to that Neon
database (its own 0073 text, same behaviour). Verification: 327/327 tests, typecheck, lint, `next build` (Turbopack,
58 pages) green. Browser, local production build against local PostgreSQL, FR/EN/AR (RTL), 375/1024/1280 px: a mixed
clinic shows "Fauteuils et salles", the FDI guide and the tooth-chart card; dentistry only shows "Fauteuil"; general
medicine only shows "Salles de consultation", no FDI guide, no tooth chart in the patient file or on the visit screen;
no console or server errors.

Session 91 (Codex): completed the **specialty module system** end to end. The shared shell, patient record and visit
cockpit no longer import dental UI or queries: `src/specialties/server-registry.tsx` selects specialty-owned shell tools,
patient extensions and visit sections from the clinic scope and the staff permission. The FDI guide moved into the
dentistry module; the agenda now derives "Fauteuil", "Salle de consultation" or a mixed "Ressource de soin" vocabulary
from registered manifests, including settings, booking, queue, transfer and rescheduling screens. Registration practice
types are neutral (notably Pédiatrie, not Pédodontie). Safety-alert kinds are declared by each manifest and exposed as a
shared registry contribution; existing clinical alerts remain universal. Migration 0073 makes the odontogram policy
check both tenant and active dentistry scope, keeps its append-only grants, and prevents a clinic that removed dentistry
from reading or adding findings even through a direct application-role transaction. `/unslop` browser checks against the
actual Neon application database covered registration, dashboard, agenda, FDI tool, patient odontogram and visit
contribution; a narrow-card button truncation was found and fixed. The configured application URL used Neon while the
admin migration URL still targeted old local PostgreSQL, so migrations were also applied through the configured Neon
owner URL (no secrets changed or printed). Verification: 327/327 tests (+3 registry/resource-policy checks), typecheck,
repository-wide lint and Drizzle drift check pass; the Webpack production build is green for all 58 pages. The required
Turbopack build still reaches the documented runner-only `print.css.css` worker-port `EPERM`, normally and after
escalation.

Session 90 (Claude): finished Codex's interrupted start of the **module system** (Codex had moved the tooth chart into
`src/specialties/dental/`, added the registry, manifest and `dentistry.*` keys, then stopped at its usage limit with the
tree not compiling). Done: the dentistry module stays in the `core` commercial module (Codex had put it under
`advanced_clinical`, which would have removed the tooth chart from clinics without that module); migration 0072 gives every
existing role the `dentistry.read|record|sign` keys matching its `clinical.read|write|sign` rights (owners and dentists
also `dentistry.manage`; built-in medical roles none), checked on the local database (0 roles left without their
grant); a specialty's keys are dropped from the session and the custom-role editor when the clinic does not practise it,
and saving a role keeps the hidden ones; the visit screen reads tooth-chart findings only with `dentistry.read`; the
tooth-chart strings moved to the module's own FR/EN/AR files (`specialtyModules.dentistry`), merged at load with a parity
test; imports fixed (schema re-export with relative paths: drizzle snapshot identical). Verification: 324/324 tests
(+5: module refusal for a clinic without dentistry and for roles without the keys, custom roles per specialty, module
message parity, Codex's registry/independence tests), typecheck, lint, build; browser check in the notes below.

Session 89 (Codex): reconciled and independently reviewed Claude's uncommitted specialty-platform slice rather than
overwriting the concurrent work. Removed a temporary production-launch entry containing local development secrets from
`.claude/launch.json`; it is not part of the product. The public trial page now describes care rooms and clinical notes
instead of dental chairs and the odontogram, and its acquisition option says medical supplier, so the commercial entry
point is coherent for every offered specialty while the existing dental product remains unchanged. Browser-checked the
styled French `/essai` form: all 14 translated choices render as accessible multi-select controls, dentistry is selected
by default and the layout remains readable. Migration 0071 applied to the local main database. Verification repeated
after reconciliation: 125/125 unit tests and 194/194 integration tests (319 total), typecheck, repository-wide lint and
Drizzle migration/snapshot check pass. The Webpack production build is green for all 58 pages. The required Turbopack
build still reaches the documented runner-only `print.css.css` worker-port `EPERM`, normally and after escalation.

Session 88 (Claude): the user asked Codex to "start the other doctors specialties from this one"; Codex stopped at its
usage limit with an uncommitted single-specialty draft. The user then decided (2026-12-01): **several specialties per
clinic, each a separate module; general medicine first, then the other specialties; brand decided later**. The binding
design is now `docs/SPECIALTIES.md` (shared core, module contract, every specialty's needs, delivery order) with a summary
in ARCHITECTURE "Specialty platform". Slice 1 done: migration 0071 adds `organizations.practice_specialties` and
`trial_requests.practice_specialties` (text arrays, default `{dentistry}`, check constraint on 14 known keys, at least
one), `submit_trial_request_v3`, `platform_list_trial_requests_v3`, `platform_list_organizations_v5` and the operator-only
`platform_set_practice_specialties`. A new clinic gets the roles, price list, note templates, appointment types and
first room of its specialties: dental clinics are unchanged ("Fauteuil 1", dental roles and list); medical clinics get
`practitioner` and `clinical_assistant` roles (same rights as dentist/assistant), the neutral `MED-*` demo price list
(consultations, care, medical documents), medical note templates, consultation/care/follow-up/emergency types and
"Salle 1"; a clinic with both gets both. Sign-up, the public trial form and the console ask for one or more specialties
(dentistry ticked by default); the console shows them on requests and clinic cards and lets the operator change them:
an added specialty brings what it needs without touching the clinic's own prices, a removed one only hides its tools.
Clinics without dentistry no longer see the tooth chart (patient file, visit cockpit) or the FDI guide. FR/EN/AR strings.
Verification: 319/319 tests (+5: unit normalisation, 4 integration covering seeds per specialty, the database check,
operator-only change and idempotence, trial form), typecheck, lint, build; browser check in the notes below.

Session 87 (Codex): reviewed the completed marketing home after Claude's concurrent session 86 delivery. The desktop
hero, full function tour and compact mobile composition render correctly; every visual is a real product capture from
the isolated fictitious demo, with French screenshots for FR/EN and mirrored Arabic screenshots for AR. The temporary
password-less development sign-in route that had been left uncommitted during capture work was removed rather than
retained or shipped; its five temporary headless/curl sessions were revoked, and the repository is clean. The
previously committed session 86 verification remains the code verification basis and was repeated after cleanup:
313/313 tests, typecheck, repository-wide lint and the Webpack
production build for all 58 pages are green. The required Turbopack build still reaches the documented runner-only
`print.css.css` worker-port `EPERM`, normally and after escalation.

Session 86 (Claude): finished the user's request to Codex "make the website more attractive and list all functions
with real screenshots". `scripts/seed.ts` now adds
a fictitious working day through the real services: today's appointments in every state, past care with FDI findings,
issued invoices paid in cash/card in an open cash day, an accepted estimate on a 6-month plan with its deposit, a late
installment and a proposed estimate. Screenshots (`public/marketing/*-{fr,ar}.jpg`, 14 files, 1.3 MB) were taken from a
separate clean local database seeded only with that demo (production build on port 3011, normal sign-in), never from
the development database (it holds real-looking test names). Home page: real agenda screenshot in the hero and a
"Toutes les fonctions" section with six areas (agenda/reception, patient file, estimates/financing, invoices/cash,
follow-ups, management), each with its screenshot and only existing features (FR/EN/AR; Arabic visitors see Arabic
screens); the illustrated `ProductPreview` was removed. `/marketing/` added to the public paths (proxy test).
313/313 tests, typecheck, lint, build; checked in Arabic (RTL) and French at phone width (no sideways scroll).

Session 85 (Codex): completed the first remaining **SaaS subscription control** slice: the platform operator now owns a
versioned FR/EN/AR catalogue of stable plan codes, minor-unit prices/currencies, billing periods, included modules and
default capacity limits. Published prices/content are immutable revisions; archive/reactivate and every exact clinic
assignment require a reason, and assignment history freezes the selected version, effective modules and effective
limits. A clinic card shows its plan plus real usage against patient, active-team, active-site and online-booking-link
limits. Migration 0070 keeps catalogue/history platform-only and makes versions/events/assignments append-only; guarded
PostgreSQL triggers enforce limits across forms, activation, APIs and bulk patient imports under per-clinic advisory
locks, while other tenants remain unaffected. Errors are translated in FR/EN/AR. `/unslop` shaped the console as a calm
tariff/contract ledger rather than promotional pricing cards. Graphify was installed and used on the platform feature;
its focused graph found the console → actions → server/operator-function paths (the benchmark had no matching nodes for
its generic sample questions, so it was not treated as a verification result). Verification: migration 0070 applies on
the isolated test database and the
configured Neon owner connection; the restricted Neon application role correctly refuses schema changes; schema check,
312/312 tests, typecheck, repository-wide lint and Drizzle drift check pass. The Webpack production build is green for
all 58 pages including `/platform`. The required Turbopack build still reaches the known runner-only `print.css.css`
worker-port `EPERM`, normally and after escalation. The authenticated browser check could not be completed because the
local demo password differs from the repository default; credentials were deliberately not reset.

Session 84 (Codex): continued **treatment financing** with the patient-facing boundary. The portal now derives an exact
financing register from the current immutable schedule, posted receipts minus refunds, and current append-only promises:
paid/remaining/overdue amounts, exact days late, upcoming installments and missed commitments remain visibly distinct.
A patient can open and print the immutable FR/AR/bilingual agreement, but only after `patient_portal_links()` proves the
network identity and a second tenant transaction filters the exact clinic, local patient and current schedule. Forged
patient and clinic contexts return no agreement (integration-tested). The page deliberately exposes no checkout: it says
that only a clinic receipt proves collection, while the documented future adapter requires an idempotent signed webhook,
tenant re-validation and no clinical data in provider references. `/unslop` removed the portal's decorative background
wash and makes financing one documentary register rather than another stack of cards. No schema change was needed because
the slice is a read-only projection of migrations 0037/0068/0069. Verification: 307/307 tests, typecheck, repository-wide
lint and schema-drift check pass; the Webpack production build is green for all 58 pages including the new patient
agreement route. The required Turbopack build still reaches the known runner-only `print.css.css` worker-port `EPERM`,
normally and after escalation. Browser-checked the updated portal login/shell; populated and cross-patient behavior are
covered by integration tests.

Session 83 (Claude): finished Codex's **plan status and late-payment workflow** (Codex stopped at its usage limit
before the migration, strings and tests). `src/lib/payment-schedule.ts` derives each schedule's status (settled,
overdue, due today, on track), paid/remaining/overdue amounts and oldest days late from real receipts (never stored).
Migration 0069: append-only `payment_installment_commitments` (promise to pay one installment: date, amount, note;
a new promise or a reasoned withdrawal supersedes the current one; insert guard keeps installment, schedule, patient
and clinic consistent). Recording a promise also logs the contact (`patient.followup` + `payment.read`); Relances lists
late installments with days late and the promise, and brings back a promise not kept. Estimate page: status summary;
notification "installments overdue". Claude also fixed the redefined append-only list, which had dropped
`payment_schedule_agreements` from 0068 (signed agreements would have become editable; local database repaired).
307/307 tests (+1 integration), typecheck, lint, build; browser-checked the estimate summary (real overdue case) and
the Relances card with its promise form in English and Arabic (nothing recorded).

Session 82 (Codex): continued next step 10, **treatment financing**, with an immutable agreement tied to the exact
current payment schedule. Staff can review and record the patient or representative's acceptance in French, Arabic or
bilingual form, including the signer's relationship and an optional witness; the frozen clinic/patient/estimate names,
version, total, currency, every installment, exact terms, language, staff actor and signing time produce a SHA-256
evidence hash and a printable patient copy. Signing or receiving any installment now prevents schedule replacement.
Migration 0068 makes agreements tenant-scoped and append-only, repeats snapshot/actor/current-schedule checks in database
triggers, and uses a plan-scoped advisory lock to close concurrent replacement/signing races. Cross-clinic access and
append-only grants are covered. `/unslop` keeps the signing dialog and print page documentary rather than promotional;
the dialog was browser-checked in French and bilingual mode without signing demo data. Verification: 304/304 tests,
typecheck, repository-wide lint and schema-drift check pass; the supported Webpack production build is green for all 58
pages. The required Turbopack build still reaches the documented runner-only `print.css.css` worker-port `EPERM`,
normally and after escalation.

Session 81 (Claude): first slice of next step 10, **treatment financing**. Clinic rules in Settings → Financement des
soins (minimum deposit %, longest duration in months; audited `financing.rules_updated`, `org.settings.manage`), a
comparison of financing options in the schedule dialog (pay in full, deposit + 3/6/10/12/18/24 monthly payments within
the rules, exact whole-dinar amounts and last date, one click fills the editable rows) and server-side enforcement
re-read inside the transaction (`depositTooLow`, `tooLong`). No fees or interest. 303/303 tests (+5 unit, +1
integration), typecheck, lint, build. Browser-checked the settings page and its live example (English); the schedule
dialog itself was not checked visually (the browser pane stopped responding; the list component is the same one).

Session 80 (Claude): committed Codex's **subscription control** (user request: "more control on subscription, by dates,
and I can revoke"), left uncommitted when Codex hit its usage limit during the docs. Migration 0067: per-clinic
`subscription_starts_on` / inclusive `subscription_paid_until` (date-only) and `subscription_access`
(active / suspended / revoked, with reason and time); platform-only, append-only `subscription_payments` (CCP,
BaridiMob, transfer, cash, other) and `subscription_events`; a guard so only the operator functions change these
columns; `platform_list_organizations_v3` (v2 kept for rolling deploys). Past due or suspended = view, reports and
export only, no public booking or automatic reminders; revoked = the clinic cannot be opened. Recording a payment
restores access; every correction or access change needs a reason. The clinic banner warns 15 days before the end,
urgently in the last 3. Console: renewal and suspended/revoked counters, "Record payment", period correction,
Suspend/Revoke and history per clinic. Claude verified: snapshot/journal consistent (no drift), 297/297 tests,
typecheck, lint, build, console and payment form checked in the browser (Codex had checked FR and Arabic).

Session 79 (Codex): aligned **Reception and the waiting-room display with the clinic's real name-based workflow**.
New arrivals no longer allocate or show a ticket; reception calls a patient directly, and the authenticated room screen
shows only today's waiting/called names plus the frozen chair or room destination. Phone, patient number, appointment
type, notes, priority reason and clinical information remain excluded. Legacy ticket columns are retained but unused for
backward-compatible rollout. `/unslop` replaced the decorative display gradients, oversized ticket cards and pill-like
name chips with one restrained name-to-destination ledger that mirrors in Arabic. Browser-checked `/reception` and the
empty waiting-room display in French and Arabic RTL; neither reproduced the captured error. Verification: 293/293 tests,
typecheck and repository-wide lint pass; the supported Webpack production build is green for all 57 pages. The required
Turbopack build still reaches the documented runner-only `print.css.css` worker-port `EPERM`, normally and after
escalation.

Session 78 (Codex): completed **patient forms and digital consent** end to end. Clinics can create reusable admission,
clinical and consent templates with exact FR/EN/AR wording, stable field identifiers and immutable version history; a
separate clinical approval publishes a version before assignment. A patient record now tracks assigned, completed and
cancelled forms; completion runs at the staff desk or through a hashed, 30-minute, single-use tablet handoff. Consent
documents require the patient's typed signature and can carry witness and staff signatures, each append-only with its
statement, time, language and evidence hash. Corrections create a linked replacement instead of rewriting the original,
withdrawals append a reasoned event, and the same frozen document can be printed/saved as PDF or downloaded as structured
evidence with content/signature hashes. Migration 0066 adds tenant guards, forward-only assignment workflow, immutable
responses/signatures/events, RLS, no-delete grants and cross-clinic coverage. `/unslop` keeps the workflow documentary:
one quiet assignment-to-signature-to-evidence record, exact wording and version numbers instead of generic cards. The
French guide and architecture invariants are updated. Browser-checked the empty template library and builder in French
and mirrored Arabic RTL at compact width; the check caught and fixed a Next.js 16 server-action export error before
release. Verification: 293/293 tests, typecheck and repository-wide lint pass; Drizzle reports no schema drift and the
supported Webpack production build is green for all 57 pages. The required Turbopack build still reaches the documented
runner-only `print.css.css` worker-port `EPERM`, normally and after escalation.

Session 77 (Codex): completed the **public Cuspide home page**. `/` is now an unauthenticated, indexable product page
instead of redirecting directly to the staff application; `/login` and every staff route remain protected, with a unit
test covering that exact proxy boundary. The page names only shipped functions and provides a direct trial request,
sign-in, concrete clinic workflow, offline/online installation explanation and five-question FAQ in FR/EN/AR. Its
primary visual is a responsive composition of the real agenda and patient-record vocabulary, explicitly labelled as
fictitious and containing no patient identity or financial total; unlike a raster demo screenshot, it stays translated,
mirrors in Arabic and cannot expose seed data. The `/unslop` direction is calm, exact and quietly warm: asymmetric hero,
one forest-green product moment, quiet hairlines, no claims, gradients, glows or repeated promotional cards, with FDI
numbers as the product-specific signature. Architecture and the French user guide document the public/private boundary
and trial entry. Browser-checked the complete page, product preview and expanded FAQ in French and Arabic RTL at the
compact viewport. Verification: 289/289 tests, typecheck and repository-wide lint pass; the supported Webpack build is
green for all 56 pages. The required Turbopack build still reaches the documented runner-only `print.css.css` worker-port
`EPERM`, normally and after escalation.

Session 76 (Codex): completed the **cancellation waitlist** end to end. Reception can register a patient's exact
provider, site, appointment type, weekday, time-window, duration and priority preferences; cancellations, no-shows,
safe moves and valid WhatsApp cancellations preserve the released future capacity as a matching slot. The agenda
waitlist board shows only exact eligible matches and creates an expiring, single-use WhatsApp or SMS link without
storing its raw token. Public acceptance runs in one tenant-scoped transaction, locks the shared slot before the offer,
creates the confirmed appointment and tells competing recipients that the slot has gone; a two-patient concurrency test
proves there is exactly one winner. New tenant tables have reference guards, forward-only status guards, RLS, audited
mutations, a cross-tenant test and no-delete registration. Matching work is counted globally in notifications, while
reports and CSV/XLS exports include active demand, offers, accepted offers and refilled slots. The French guide and
architecture invariants are updated, all UI/copy exists in FR/EN/AR, and the restrained ledger-style board was
browser-checked in French and mirrored Arabic RTL. Verification: 288/288 tests, typecheck and repository-wide lint pass;
Drizzle reports no schema drift and the supported Webpack production build is green for all 56 pages. The required
Turbopack command still reaches the documented runner-only `print.css.css` worker-port `EPERM`, including after
escalation.

Session 68 (Claude): finished Codex's **several roles per team member** (user request: permissions add up, no role
switch), left uncommitted when Codex hit its usage limit. Migration 0063 (`membership_roles`, tenant-bound composite
foreign keys, backfill from `memberships.role_id`, trigger keeping the primary role assigned for older instances);
effective permissions are the union of every assigned role (`getClinicContext`), owner role never assignable or
removable here, invitation sets an initial role. Claude added the missing Drizzle snapshot for 0063 (schema names
aligned with the hand-written SQL, `db:generate` reports no changes; the journal keeps Codex's timestamp so local
databases that already ran it are not re-run), tidied the role loading and remounted the role form after a save
(Base UI uncontrolled-checkbox warning). 285/285 tests, typecheck, lint, build. Browser-checked on the local
database: Nadia (accountant) given Receptionist too → her menu showed both sets and "Accountant · Receptionist";
then restored. AGENTS.md now asks every UI change to go through the unslop skill (user instruction to Codex).

Session 75 (Codex): **Cuspide brand adoption from the user-approved shared logo.** The exact transparent PNG wordmark
is now a local, offline-safe asset rendered through one shared `BrandLogo` in the authenticated shell, authentication,
public booking, public clinic and patient portal headers. A matching compact gradient C/tooth mark replaces the old
PWA/mobile icon; the logo and icon are public proxy resources, and the service-worker cache was versioned so clinic
computers receive them. The user-facing product name is now Cuspide in FR/EN/AR metadata, titles, emails, trial and
referral messages, MFA issuer, manifest, installers and current Markdown guides; clinic names and internal deployment
identifiers remain unchanged. The first browser render caught and fixed an auth-proxy redirect on the new asset.
Browser-checked the final Arabic RTL authenticated shell; logo, icon and manifest return 200 locally. Verification:
283/283 tests, typecheck and repository-wide lint pass; the supported Webpack production build is green for all 55
pages. The required Turbopack command still reaches the documented runner-only `print.css.css` worker-port `EPERM`,
including after escalation.

Session 74 (Codex): **public booking design pass** in the approved calm clinical direction. `/book/[token]` is now one
continuous appointment sheet instead of a narrow stack of repeated cards: numbered sections establish the order,
appointment reasons separate the visit name from its duration, days remain horizontally browsable, and time slots use
an aligned monospace grid. The selected appointment is repeated as a restrained documentary summary immediately above
the contact form. That form now uses the available width on larger screens while remaining single-column on phones;
phone and email inputs keep LTR entry with locale-aware alignment. The public shell loses its decorative colour wash in
favour of the neutral background and a hairline identity header. Clinic/provider names remain bidi-isolated and all
layout borders and alignment use logical directions. No availability, request, approval, validation, anti-spam,
throttling, service or data logic changed. Browser-checked the complete reason → day → time → contact path against the
fictitious local seed; every route returned 200. 283/283 tests, typecheck and repository-wide lint pass; the supported
Webpack production build is green for all 55 pages. The required Turbopack command still reaches the documented
runner-only `print.css.css` worker-port `EPERM`, including after escalation.

Session 73 (Codex): **public trial page design pass** in the approved calm clinical direction. `/essai` is now a
purpose-built two-part intake sheet instead of a generic centered form card: the clinic-specific trial promise and the
real included functions form a restrained documentary panel, while the request fields have their own clear heading and
single primary action. The shared public/auth shell loses its decorative green colour wash in favour of the neutral
design-system background and hairline header. Feature checks now form one aligned control line rather than competing
tiles; referral, privacy and existing-account messages remain quiet supporting information. Phone and email keep LTR
entry with locale-aware alignment, and the complete composition mirrors cleanly in Arabic. No trial duration,
provisioning, referral, validation, honeypot, throttle, server action or data logic changed. Browser-checked the page in
English and forced-locale Arabic RTL against the local server; `/essai`, health and notification endpoints returned 200.
283/283 tests, typecheck and repository-wide lint pass; the supported Webpack production build is green for all 55
pages. The required Turbopack command still reaches the documented runner-only `print.css.css` worker-port `EPERM`,
including after escalation.

Session 72 (Codex): **cash closeout design pass** in the approved calm clinical direction. The selected day now reads
as a controlled closeout sheet: expected cash leads, the opening float and cash movements form an aligned ledger, and
counted cash reconciles directly against the discrepancy with its reason attached. Open/closed/approved pills became
restrained semantic status dots, non-cash receipts and manual movements stay in separate documentary sections, and the
opening/closing/approval events are no longer compressed into one audit sentence. Recent closeouts now align date,
variance and status; user-entered site and movement/reason text plus dates and monetary figures have bidi isolation.
Print can be rendered as a secondary shared action, so it no longer competes with the cash workflow. No cash calculation,
workflow, permission, service or data logic changed. Audited the empty state and browser-checked the populated approved
day against the fictitious local seed in Arabic RTL and the compact phone shell; the page, health and notification
endpoints returned 200. 283/283 tests, typecheck and repository-wide lint pass; the supported Webpack production build
is green. The required Turbopack command still reaches the documented runner-only CSS worker-port `EPERM`, including
after escalation.

Session 71 (Codex): **invoice register design pass** in the approved calm clinical direction. The ready-to-invoice
worklist is now a compact ledger queue instead of a tinted promotional card: patient/procedure context stays together,
amounts align in a financial column and the real invoice action is the only accent. Search and date controls became a
quiet secondary toolbar, invoice-state filters use a documentary underline, and the filtered totals reconcile in one
divided financial strip with the remaining balance leading. Mobile invoice rows and the desktop table now isolate
document numbers, patient numbers, dates and money for predictable FR/EN/AR bidirectional display; the invoice action
also uses the required `ButtonLink`. No billing calculation, workflow, permission, service or data logic changed.
Browser-checked the populated register against the fictitious local seed in Arabic RTL and the compact phone shell;
the page, health and notification endpoints returned 200. 283/283 tests, typecheck and repository-wide lint pass; the
supported Webpack production build is green. The required Turbopack command still reaches the documented runner-only
CSS worker-port `EPERM`, including after escalation.

Session 70 (Codex): **patient record design pass** in the approved calm clinical direction. The persistent identity
area is now a restrained chart header with clearer name, patient number, age, birth date, practitioner and contact
hierarchy; user-entered names, email and alert text have explicit bidi isolation. Clinical safety prompts and alerts
remain immediately visible without decorative badge containers. The seven competing actions are now a compact,
priority-ordered toolbar, while the record tabs use one quiet documentary rule instead of a second floating card with
an icon for every label. The overview's three promotional cards became one permission-aware divided instrument for the
next appointment, active plans and balance, with tabular dates and amounts. No workflow, permission, service or data
logic changed. Browser-checked the populated record against the fictitious local seed in Arabic RTL; the final route and
health/notification endpoints returned 200. 283/283 tests, typecheck and repository-wide lint pass; the supported
Webpack production build is green. The required Turbopack command still reaches the documented runner-only CSS
worker-port `EPERM`, including after escalation.

Session 69 (Codex): **reception design pass** in the approved calm clinical direction. The three badge counters are
now one divided operational summary; the waiting, treatment and expected groups use a restrained semantic dot and a
quiet count. Appointment cards became ordered full-width rows, so time, patient, current status and the next workflow
action scan together; waiting-room chair, call, priority and transfer controls remain attached below the relevant
patient instead of becoming separate cards. Added `agenda.todayAppointments` in FR/EN/AR. No workflow, permission or
data logic changed. Browser-checked empty and populated states with the fictitious local seed, including Arabic RTL and
the compact phone shell; temporary preview appointments were restored to cancelled. 283/283 tests, typecheck and lint
pass; the supported Webpack production build is green. The required Turbopack command still reaches the documented
runner-only CSS worker-port `EPERM`.

Session 68 (Codex): **dashboard design pass** in the approved calm, exact, quietly warm direction. The generic
"Hello, …" greeting is replaced by the page title and clinic date; today's real activity is grouped into one quiet
instrument instead of three repeated cards. Recent clinical activity now leads the page while recent patients stays
secondary, and the clinic overview uses one divided metric row. Decorative heading icons were removed and dates and
counts use tabular figures. No permissions, server logic or data changed. Browser-checked against the fictitious local
seed in French and Arabic (mirrored RTL). 283/283 tests, typecheck and lint pass; the supported Webpack production build
is green. The required Turbopack command still reaches the documented runner-only CSS worker-port `EPERM`.

Session 67 (Claude): **agenda design pass** (user-approved plan). One line per appointment: start time large, end
time small, patient, type/chair only when set, and one status (`src/features/agenda/status.ts`: visit once the patient
is here, else declined → late → confirmation; green confirmed/in treatment, amber arrived/waiting/reschedule, red
late/declined, grey to confirm). Finished visits dimmed; a "Now · HH:MM" line (clinic time) between past and upcoming
appointments on today; "Late" when not arrived after the start (also on Reception, which shares the line). One
dentist uses the full width; quiet toolbar and Day/Week switch; week view as one card with a status dot per
appointment. New strings `agenda.late/now/count` (FR/EN/AR). 283/283 tests (+2 unit), typecheck, lint, build;
browser-checked with a fictitious local day (cancelled afterwards) in English, Arabic (mirrored), week view, Reception
and phone width with touch. Known: the phone's floating quick-action button can cover the end of a row.

Session 66 (Claude): **design system pass (unslop) on the shared look**, user-approved direction: IBM Plex everywhere,
quiet selected menu item, light theme only. Tokens, fonts, shared components (`src/components/ui`), app shell, page
header and tooth guide only; pages keep their own classes until their own pass. See ARCHITECTURE "Design system".
Verified: 281/281 tests, typecheck, lint, build; browser-checked on the local database in English and Arabic (RTL
mirror, Plex Latin + Arabic in one line), at phone width with touch emulation (controls 44px, docked bottom bar) and
the tooth guide with the new chip. Also fixed: the compact language picker in the phone top bar was 44px wide and hid
its label. Next design passes, one page per run: public pages (next: `/c`, then portal).

**Session 65:** `/platform` now has a disabled-by-default switch that lets the platform operator automatically accept
new public trial requests. A valid request atomically creates a 30-day clinic, grants the safe trial modules (never the
cost-bearing WhatsApp or unfinished Laboratory modules), records immutable platform authorization/audit, converts the
request and returns a seven-day owner password-activation link on the confirmation page. Validation, honeypot and IP
throttling stay active; any provisioning failure rolls back the clinic and leaves the request in the manual inbox.
Removing the authorizing operator stops automatic creation. Clinic users cannot read or mutate the platform setting.
281/281 tests pass; typecheck and lint are clean. The required Turbopack command still hits the documented runner-only
CSS worker-port `EPERM` even after escalation; the supported Webpack production build is green.

**Next step 6 software is complete.** Staff can now answer an inbound patient message during Meta's 24-hour conversation
window, failed sends remain actionable, clinic-computer cabinets get a manual WhatsApp handoff, and daily/monthly reports
show sent, response, confirmation, cancellation and change-request rates. The only remaining activity is deployment
activation against a real approved Meta three-button template; it requires the user's Meta approval and operator
credentials, so it is tracked as an external activation prerequisite rather than unfinished application code. No
application check is failing; the standard Turbopack build still reaches the known runner-only CSS worker-port `EPERM`
normally and outside the sandbox, while the supported Webpack production build is green.

## Recently completed: offline clinic computer + cloud sync

User chose "Clinic PC + cloud sync" (like Dentus). Design: docs/ARCHITECTURE.md "Offline clinic computer and cloud sync".
- ✅ Step 1–2 (committed): migration 0043 (sync login `cabinet_sync`, change log, trigger bypass, read-only guard for
  the cloud copy, pairing functions), engine `src/server/sync/{types,engine,pairing,secret,connection}.ts`, cloud
  pairing service `src/features/sync/server.ts`; `tests/integration/sync.test.ts` runs both copies (peer database
  `cabinet_test_peer`, created by the test setup).
- ✅ Step 3 (committed): cloud endpoints `/api/sync/{pair,snapshot,push,pull}` (node key, schema-version header, body
  limits; cloud node only) and the clinic worker `src/server/sync/{client,worker}.ts` started by `src/instrumentation.ts`
  (15 s loop, resumable first copy, push then pull, offline recorded as `last_error = offline`). End-to-end test
  `tests/integration/sync-worker.test.ts` (third database `cabinet_test_node`, endpoints called in-process).
- ✅ Step 4 (committed): `/settings/clinic-computer` (cloud: create a 30-min pairing code, status, unpair; clinic
  computer: last sent/received, problem), `/sync-setup` on a fresh clinic computer (pair, live copy progress, sign in;
  linked from `/register`), top-of-page notice (cloud: "view only" + last sync; clinic computer: only when sync fails or
  internet is down). On the cloud copy of a clinic-homed clinic, `ClinicContext.permissions` keeps view keys only
  (`readOnlyCopyPermissions`), so edit buttons disappear; `canManageClinicComputer` keeps unpairing available.
  Migration 0044 adds `clinic_node_pairable()` (checked before the cloud code is used). Browser-checked with two
  servers (cloud dev + standalone clinic build on its own database): pair, first copy in < 5 s, sign in with the usual
  account, new patient at the clinic visible in the cloud, view-only cloud, internet cut (notice, work continues),
  catch-up when back, unpair.
- ✅ Step 5 (session 50): the clinic Compose stack now generates a separate sync secret, enables and verifies
  `cabinet_sync` after migrations, marks the local database as a `clinic` node, injects `SYNC_DATABASE_URL`, and starts
  the worker. The Neon setup creates two distinct pooled URLs, restricts/verifies both roles and keeps the owner URL
  migration-only; VPS and Vercel deployment examples include the cloud sync URL and disable the clinic polling loop.
  The French installation guide now documents the real fresh-computer pairing flow and offline catch-up. Both Compose
  files resolve, the clinic role script ran against the isolated node database, and all application checks are green
  through the supported webpack build. Before pairing a real clinic with the existing Frankfurt production deployment,
  rerun `db:setup:neon` with a new `DATABASE_SYNC_PASSWORD`, then add `SYNC_DATABASE_URL` and
  `CABINET_SYNC_WORKER=off` to Vercel.
- Hosting (user decision 2026-11-21, "Yes, Frankfurt"): Vercel project **cabinet-dentaire** runs in `fra1`
  (`vercel.json`); its Production/Preview `DATABASE_URL` points to the Neon project **Cabinet Frankfurt**
  (`frosty-poetry-90310081`, aws-eu-central-1, PG 18, set up with `npm run db:setup:neon`, migrations through 0044).
  The older Neon project "Cabinet" (us-east-2) still backs the Vercel Development variables and the local `.env`.
  Testing inside v0's preview pane signs you out on every click (embedded site: the browser refuses the session
  cookie, by design: `X-Frame-Options: DENY`, `SameSite=Lax`); open the deployment URL directly.
- Production settings on cabinet-dentaire (2026-11-22): `MFA_ENCRYPTION_KEY`, `AUTH_RATE_LIMIT_SECRET` (random, secret),
  `DATABASE_POOL_MAX=1`, `APP_URL`/`PUBLIC_APP_URL=https://cabinet-dentaire-seven-sand.vercel.app`,
  `CLINICAL_STORAGE_BACKEND=vercel-blob` + private Blob store `cabinet-dentaire-fichiers` in fra1 (production only),
  `REGISTRATION_MODE=first-only`. `TZ` is reserved by Vercel (servers run in UTC; the app always formats with the clinic
  time zone, so nothing depends on it). `/api/health` = 200 from fra1. Still to do: a custom domain (then update both
  URLs), separate Preview database/Blob before real patients. The Neon integration's Ohio owner variables (`PG*`,
  `POSTGRES_*`, `DATABASE_URL_UNPOOLED`) were removed from Production only (still in Preview/Development, which the v0
  workspace uses).

## How to verify the current state

```bash
npm run db:up          # docker compose: Postgres 18 on localhost:54329
npm run db:migrate     # main database
npm run db:seed        # fictitious demo clinic (credentials in .env.example)
npm test               # unit + integration (integration resets cabinet_test)
npx tsc --noEmit && npx eslint src tests scripts
npx next build
npx next dev --port 3010
```

Session 1 results: 34/34 tests passing, typecheck clean, lint clean, production build OK. Browser-checked:
login, dashboard counts, patient list/search (accent + phone formats), duplicate warning → confirmed create,
profile with header alert chips, catalog price edit with history, Arabic RTL on a 375 px phone viewport.

Session 2 results: 44/44 tests passing (25 unit, 19 PostgreSQL integration), typecheck clean, lint clean,
and production build green with Next's supported `--webpack` fallback. The sandbox blocks Turbopack's Tailwind
worker from binding its internal localhost port (`EPERM`); this is a runner restriction, not a compile failure.
Browser-checked the Turbopack dev build at 375 px: operational dashboard with real activity/recent-patient data,
patient → phone-first procedure entry, persistent clinical alert, category/search picker, anatomy-dependent fields,
clinical history empty state, and Arabic RTL. Integration
coverage verifies completed encounters, immutable catalog/price snapshots, FDI anatomy, override permission +
reason + approver, audited reversal, favorites/recents, and cross-tenant read/write denial.

Session 3 results (Claude): 54/54 tests (10 new billing integration tests), typecheck, lint, production build
green. Browser-checked on a 375 px phone: procedure → checkout → issue F-2026-00001 → partial cash payment
(state "partiellement payée", balance correct, receipt print link) → daily report (procedures grouped by
invoice, invoice total once, unbilled group, payments by method) → monthly report → A4 invoice print.
Bug found and fixed: Drizzle drops table qualifiers in single-table selects, so correlated subqueries must
use explicit raw identifiers (see ARCHITECTURE.md "Correlated subqueries").

Session 4 results (Codex): 65/65 tests, typecheck, lint and production build green. Agenda WIP completed with `/agenda`
provider day columns, patient search and booking dialog, conflict-aware errors, appointment details,
confirmation/cancellation/no-show actions, `/reception` forward-only arrival → waiting → treatment → completed
flow, navigation and patient next-appointment card. Browser-checked patient search/selection in English plus
Agenda and Reception in Arabic RTL without creating product data.

Session 5 results (Claude, committed Codex's session-4 work): 65/65 tests, typecheck, lint, build green. Added
"Déplacer" rescheduling (version-checked, availability re-checked, confirmation reset), after-visit shortcuts
(add procedure / bill) on in-treatment and completed appointments, appointment type → default duration auto-fill,
RTL time-range fix (`dir="ltr"`) and Arabic plural for the reception count. Browser-checked on 375 px: booked
via patient search, moved 10:00 → 11:00, agenda and reception in Arabic.

Session 5b (Claude): patient booking links with mandatory staff approval. 73/73 tests (5 new booking integration
tests + 3 slot unit tests), typecheck, lint, build green. Browser-checked on 375 px: staff creates link → public
page shows real free times (weekend and booked slots excluded, 12 h notice) → patient request → status page
"en attente de validation du cabinet" → staff "Créer la fiche et valider" → status "Rendez-vous confirmé".

Session 6 (Claude): agenda settings + week view. 78/78 tests (5 new), typecheck, lint, build green. Browser-checked
`/settings/agenda` (chairs, types, weekly hours editor, time off) and the Sunday-start week view.

Session 7 (Codex): modernized the shared app shell, page headers, cards and dialogs without changing workflow
behavior. Added an always-available FDI permanent-tooth numbering guide to desktop and mobile chrome with complete
FR/EN/AR copy. 78/78 tests, typecheck and lint green. The standard Turbopack build still fails on the known local
helper-port restriction; Next's supported `npx next build --webpack` fallback is green. Browser-checked the Arabic
desktop dashboard, mobile agenda, responsive navigation and tooth-guide dialog; RTL ordering and FDI quadrants are
correct.

Session 8 (Codex): treatment plans and estimates end to end. Added tenant-scoped plan workflow, immutable full
estimate versions and service/price/anatomy snapshots, exact-version patient acceptance/refusal, revisions that
preserve prior decisions, and one-time conversion of accepted items into completed procedures. Patient workspace,
estimate builder/detail/history, FR/EN/AR and RTL are complete. 81/81 tests (3 new integration tests), typecheck and
lint green; supported `npx next build --webpack` is green after the unchanged Turbopack helper-port restriction.
Browser-checked the Arabic patient treatment tab and responsive estimate builder without creating product data.

Session 9 (Codex): consent flows and patient portal accounts end to end. Staff can create a portal identity only
after documenting an assisted in-person identity check, issue a single-use seven-day activation link, and request
an exact category/date/future-update scope. Patients activate a separate locked-down account, sign in, approve or
decline requests, and revoke active grants. Grant creation remains patient-context-only in PostgreSQL; approved
grants are immutable except for revocation. The shared-read guard evaluates the grant and writes an allowed/denied
event atomically. 84/84 tests (3 new integration tests), typecheck and lint green; supported
`npx next build --webpack` is green after the unchanged Turbopack helper-port restriction. Browser-checked the
Arabic portal login at a 390 px mobile viewport; RTL layout and responsive form are correct.

Session 10 (Codex): staff access security end to end. Added single-use seven-day staff invitations for new or
existing global accounts, exact clinic role assignment, custom role creation/editing, owner/self lockout guards,
immediate session revocation on deactivation, encrypted TOTP enrollment, password-first MFA challenges, eight
single-use hashed recovery codes, and active-session review/revocation. All mutations are audited and invitation
data remains tenant-isolated. 88/88 tests (3 new integration tests + TOTP unit coverage), typecheck and lint green;
supported `npx next build --webpack` is green after the unchanged Turbopack helper-port restriction. Browser-checked
Arabic RTL team and account-security screens on desktop and mobile without changing demo data.

Session 11 (Claude): **clinic server — runs on the clinic network with no internet** (user decision 2026-11-18:
"Clinic server (no internet)"; per-device offline data was explicitly not chosen). Also committed Codex session 10
after verifying it (88/88). Results: 89/89 tests, typecheck, lint, `next build` green; Docker images built
(app 305 MB, migrate 1.55 GB); full stack verified on test ports: migrations, HTTPS via Caddy local CA
(`/ca.crt` download validates the certificate), HTTP→HTTPS redirect, `/api/health`, first-only registration,
`cabinet_app` role non-superuser/NOBYPASSRLS. **Backup/restore exercise (scenario 32), measured:** dev demo DB
(302 KB dump) restored into the stack in 18 s; then backup (296 KB, sha256 verified) → modification → restore in
19 s (includes safety backup + app restart); clinic name and 196 audit events identical after restore; health OK.
Connection banner verified (appears within ~30 s when the server stops answering, clears on recovery).
Browser pane cannot open the stack's HTTPS (local CA not trusted on this machine — expected; devices install `ca.crt`).

Session 12 (Claude): 96/96 tests (+4 export unit, +3 integration), typecheck, lint, build green. Excel (.xlsx,
dependency-light writer on fflate: inline strings never evaluated, numeric money, real dates, frozen header) and CSV
(French Excel: `;`, decimal comma, UTF-8 BOM, OWASP formula-injection guard) exports of daily/monthly reports
(`/api/exports/report`, sheets: summary with metric bases, procedures, invoices, payments, refunds, credit notes)
and aging (`/api/exports/aging`); `report.export` required, every export audited (filters/format only).
Receivables aging as of any date (`/reports/aging`, 0–30/31–60/61–90/90+ from due date). Printable patient account
statement (`/print/statements/[id]`, browser "Save as PDF") reconciled in tests with the account
(closing = amount due − unapplied credit). Migrate image slimmed 1.55 GB → 242 MB (esbuild bundle). Browser-checked
downloads (xlsx "PK", CSV French format), aging page, statement.

Session 13 (Codex): patient portal expansion end to end. Each patient account now resolves only its active,
verified clinic identity links, then reads appointments, accepted/completed estimates, issued invoices with derived
balances, and payment receipts under that clinic's tenant context and exact local patient ID. The portal never
offers a fake online payment flow; it directs the patient to the clinic. Staff can create a 24-hour, single-use
password-recovery link only after an assisted identity check; resetting clears lockout state, revokes every existing
patient session, and consumes the link. FR/EN/AR and RTL copy are complete. 98/98 tests (2 new integration tests),
typecheck and lint green. The standard Turbopack build still hits the known runner-only helper-port `EPERM`;
`npx next build --webpack` is green and includes `/portal/recover/[token]`.

Session 14 (Codex): odontogram foundation end to end. Added a responsive permanent-dentition FDI chart to the
patient clinical workspace with tooth/surface findings, ten finding types, observation date and clinician, plus
optional exact-tooth links to current treatment-plan items and completed procedures. Findings are append-only:
resolution or correction creates one serialized superseding event, and the database rejects mutation, duplicate
supersession, cross-patient/cross-tooth treatment links, and cross-tenant writes. Audits contain identifiers only,
not clinical notes. FR/EN/AR and RTL are complete. 102/102 tests (2 unit + 2 integration added), typecheck and lint
green; `npx next build --webpack` green after the unchanged Turbopack helper-port restriction. Browser-checked the
Arabic clinical workspace and odontogram layout without creating demo data.

Session 15 (Claude): clinical notes (§12). 106/106 tests (+4 integration), typecheck, lint, build green. Drafts with
1.2 s debounced autosave + optimistic locking (conflict → reload), structured sections (complaint, observations,
assessment, plan, work performed, FDI teeth), clinic templates (5 starters; template snapshot stored to separate copied
text), assistant "send for signature" → signer review, explicit attestation, signing writes immutable version 1
(append-only `clinical_note_versions`, DB trigger freezes the header), dated amendments with reason as new versions,
SHA-256 hash chain verified on every view ("Intégrité vérifiée"), discard instead of delete, audit of view/sign/amend.
Browser-checked: template draft → autosave → sign → amendment, integrity badge.

Session 16 (Claude): medical history (§8) + security fix. 111/111 tests (+4 health, +1 privilege guard), typecheck,
lint, build green; browser-checked fill → header "à revoir" badge → allergy promoted to a critical alert → review.
**Security fix:** migrations 0006–0022 used bare `REVOKE DELETE`, later undone by `apply_security()`; the app role
could DELETE payments, cash_sessions, expenses, appointments, booking_requests, treatment_plans, clinical_notes
(triggers still blocked edits; app code never deleted). Fixed by `app_private.no_delete_tables()` inside
`apply_security()` (0023) + catalog-level regression test. Observed one unreproduced failing run (4 tests incl.
procedures reversal) followed by 3 clean full runs — watch for flakiness.

Session 17 (Codex): inventory foundation (§22/§23). Added an inventory workspace with tenant-scoped item catalog,
branch-specific immutable lots, append-only receipt/usage ledger, derived balances, reorder thresholds, 60-day expiry
alerts and expired-lot quarantine visibility. Routine consumption is atomic FEFO across usable lots and never consumes
expired stock; database triggers reject mismatched lot references, wrong movement signs and negative balances under
concurrency. FR/EN/AR, RTL navigation and permission-gated UI are complete. Integration coverage verifies FEFO,
expiry exclusion, immutable movements, privilege grants and cross-tenant denial. 114/114 tests, typecheck and lint
green; `npx next build --webpack` is green and includes `/inventory` after the unchanged runner-only Turbopack
helper-port restriction. Browser-checked the responsive French inventory empty state without creating demo data.

Session 18 (Codex): inventory purchasing phase 2. Added multi-line supplier purchase orders with per-year `BC-…`
numbering, optional integer-minor-unit costs, delivery expectations, partial deliveries and automatic ordered → partially
received → received progression. Each delivery creates or reuses an immutable lot and links its append-only stock movement
to the exact order line. Database guards reject cross-tenant references, mutation, closed-order receipts and over-receipt;
audits stay in the same transaction. FR/EN/AR and responsive forms are complete. 115/115 tests, typecheck and lint green;
the standard Turbopack build still hits the known runner-only helper-port `EPERM`, while `npx next build --webpack` is
green and includes `/inventory`. Browser-checked the French mobile inventory and purchase-order form without creating data.

Session 19 (Codex): inventory barcode/QR workflow. Added tenant-unique multi-code identifiers per item (EAN-13, GTIN/GS1,
Code 128, QR/Data Matrix and internal), with immutable assignment and one-way audited deactivation instead of silent
reassignment. `/inventory` now accepts USB/Bluetooth scanner input or manual codes, and uses the local browser camera when
`BarcodeDetector` is available. GS1 `01`/`17`/`10` decoding resolves the product and prefills lot/expiry for immediate
receipt; recognized items also expose quick FEFO consumption. No scan image or payload leaves the clinic. Database guards
cover actor, same-tenant item links and mutation; tests cover compact/human GS1, month-end expiry, uniqueness, permissions,
immutability and cross-tenant denial. 119/119 tests, typecheck and lint green; `npx next build --webpack` is green after
the unchanged runner-only Turbopack helper-port restriction. Browser-checked the responsive French GS1 scan/assignment flow.

Session 20 (Claude): inventory phase 2. Consumable recipes per catalog service (`/inventory/consumables`); each completed
procedure creates usage lines, confirmed at chairside (default) or consumed automatically (org mode `auto`, shortage stays
pending, never blocks care); confirm/skip with reason, then frozen by trigger; reversed procedures cannot consume. Usage
movements link to the procedure, giving `/inventory/lots/[lotId]`: patients/procedures per lot, untraced manual usage, and
an audited Excel/CSV recall export (`/api/exports/lot`). Explainable reorder suggestions from 90-day usage, agenda load,
minimum stock and open orders. Migrations 0027–0028 (same-clinic link triggers, no-delete registration). 124/124 tests
(5 new consumables integration tests + grants list), typecheck, lint, `npx next build` green. Browser-checked on the dev
server: item + lot created, recipe REST-01 → 2 capsules, auto mode, composite recorded on tooth 36 → lot L2611A shows
the patient with 18 left, export headers translated, Arabic RTL page. Note: a long-running `next dev` served stale
message JSON to a route handler until restarted.

Session 21 (Claude + Codex): sterilization traceability (§23). Added clinic/branch-scoped sterilizers and instrument sets,
immutable cycle facts and indicators, an explicit authorized pending → released/failed decision, released → recalled flow,
and one-time biological results that automatically recall a released load when non-conforming. Every pouch receives a
tenant/year `ST-YYYY-NNNNNN` code and printable local Code 128 label; only released, unexpired, non-discarded pouches may
be scanned/entered and linked once to the exact patient and optional completed procedure. Wrong links are voided with a
reason, never deleted. Database guards enforce same-clinic references, actors, transitions, immutability and no-delete
privileges; service actions are permission-checked and audited in the same transaction. `/sterilization`, cycle detail,
label print and `/patients/[id]/sterilization` are complete in FR/EN/AR with RTL. 129/129 tests (2 encoder unit + 3
sterilization integration tests added), typecheck and lint green. The standard Turbopack build hit the documented
runner-only helper-port restriction; `npx next build --webpack` is green with all four new routes. Browser-checked the
responsive French empty/setup state without creating product data.

Session 22 (Codex): medical questionnaire completion end to end. Owners can build complete FR/EN/AR questionnaire
versions with stable question identifiers, reorder questions and configure sensitive/clinical-alert metadata; saving creates
an immutable draft and a practitioner with the separate approval permission atomically activates it without rewriting older
responses. Linked patients can complete or update the approved form in their portal for the exact clinic record. Staff can
also create a random, hashed, 30-minute, single-use tablet handoff from the patient workspace; replay and cross-clinic access
are rejected by database guards/RLS. Both patient sources create acknowledged append-only responses awaiting the existing
clinician review. Migration 0031 adds one-current-version enforcement and tablet sessions. FR/EN/AR and RTL copy are complete.
132/132 tests (3 new integration tests), typecheck and lint green. The standard Turbopack build hit the documented runner-only
helper-port restriction; `npx next build --webpack` is green and includes `/settings/questionnaire`,
`/portal/health/[organizationId]` and `/health/tablet/[token]`. Visual browser verification was unavailable because the Mac
was locked; route compilation and production rendering checks completed in the build.

Session 23 (Codex + Claude): clinical images & documents (§12A, §15). Codex built it and stopped before committing;
Claude finished, fixed and verified it. Private files on the clinic server (`CLINICAL_STORAGE_DIR`, Docker volume
`clinical-files`, default `.data/clinical-files` in dev), never under `/public`, never cached by the service worker.
Upload from the patient "Images et documents" tab (file or camera capture): JPEG/PNG/WebP/PDF/DICOM up to 20 MB, type
taken from magic bytes (browser type ignored), sha256 + size stored, FDI teeth, clinical date (no future), category,
optional title. Before/after pairs: the new image becomes "after" for one earlier unpaired image of the same patient.
Migration 0032: both tables append-only (no update/delete for the runtime role), DB guards for actor, same clinic/patient,
kind ↔ media type, FDI numbers, after ≥ before date. Every original view is audited (`clinical_file.viewed`). Daily
backups now write `cabinet-<ts>-files.tar.gz` next to the dump (same sha256 file); `restore.sh` restores both.
Claude's fixes: (1) a successful upload showed "Une erreur est survenue" (`event.currentTarget` read after `await`);
(2) uploads over 10 MB were silently truncated because `src/proxy.ts` makes Next buffer bodies (default 10 MB) →
`experimental.proxyClientMaxBodySize: "21mb"`; (3) PDFs were served with `CSP: sandbox`, which browsers refuse to show
in their PDF viewer → sandbox kept for images/DICOM only; (4) dynamic storage paths made Turbopack trace the whole project
(and potentially local patient files) into the standalone output → `turbopackIgnore` hints, `.data` in `.dockerignore`.
135/135 tests (2 integration + 1 unit added), typecheck, lint and `next build` (no warnings) green. Browser-checked on
localhost: upload → library, before/after pair, 12.9 MB image round-trips byte-identical, spoofed PNG rejected (400),
21 MB rejected (413), private/no-store headers, Arabic RTL at 375 px. Inline PDF display not checked (the in-app browser
downloads PDFs). Fictitious test files were left on P-000012 in the dev database.

Session 24 (Claude): patient follow-ups "Relances" (§20), first step of the new priority (see "Product direction").
`/follow-ups` (nav "Relances", permission `patient.followup`: owner, dentist, assistant, receptionist; backfilled in 0033)
lists real data only: tomorrow's (first upcoming day with appointments) reminders with confirmation status, check-up recalls
(last completed procedure/visit ≥ N months, default 6, no future appointment), accepted-but-unfinished plans and proposed
estimates older than 3 days without a next appointment, and no-shows of the last 30 days. Each card has the message ready in
the patient's language (FR/EN/AR, Arabic first name when known, weekday + date + time + practitioner + clinic phone, no
clinical detail) with one-tap WhatsApp (wa.me) / SMS / call / copy, "Marquer confirmé", and an outcome log (joint, pas de
réponse, RDV pris, refuse). Nothing is sent by the server: staff send from their own phone, so it works with the offline
clinic server. Every attempt goes to append-only `patient_contacts` (DB guard: staff actor, same clinic/patient, appointment
or plan of that patient; reference must match the reason). Contacted patients leave the list for 30 days (recall) / 14 days;
"refuse" hides them 6 months. `/settings/follow-ups`: recall delay, clinic phone per branch (branches.phone, E.164) and
per-language template overrides (empty = built-in default). Patient form: "Ne souhaite pas recevoir de rappels par message"
(communicationPrefs.transactionalAllowed, merged so marketing consent evidence is kept); opted-out patients are excluded.
144/144 tests (4 integration + 2 unit files added), typecheck, lint, `next build` green. Browser-checked on localhost with
fictitious rows added to the demo clinic (P-000002/05/06/09/10, appointments on 22/11/2026): reminders with Arabic message,
WhatsApp click logs "Message préparé", confirm, outcome "RDV pris" removes the recall, estimate card with amount, clinic phone
saved and inserted into messages, Arabic RTL at 375 px, opt-out checkbox saved both ways. Bug fixed during the check: the
contact action rejected the `null` reference sent by buttons (unit test added).

Session 25 (Claude): where new patients come from (§6, §19). Migration 0034 adds `acquisition_channel` (Facebook,
Instagram, TikTok, Google/Maps, bouche-à-oreille, recommandé par un patient, adressé par un médecin, passage, convention,
autre) on patients and booking requests, and `patients.referred_by_patient_id` (DB guard: same clinic, never self). Patient
form: "Comment nous a-t-il connu ?" + detail + referring-patient search (picking a referrer sets the channel; another channel
clears it; fields absent from an update keep stored values). Public booking form asks the optional question in the patient's
words; the answer shows in the request inbox and is copied to the patient created on approval. Patient details show source,
referrer link and "N patients recommandés". `/reports/acquisition` (report.operational; link on /reports): 3/6/12 months —
new patients, % with a source, % treated (≥1 completed procedure), online bookings accepted/received; by source (share,
treated, production only with report.financial), by month, booking funnel, top referring patients. 148/148 tests (3
integration + 1 unit added), typecheck, lint, `next build` green. Browser-checked: new patient referred by HAMDI Nour saved
and shown on details, report with real demo numbers (13 new, 12 without source → reminder shown), referrer list, public booking
question. Fixed during the check: report tables overflowed the page (grid items need `min-w-0`).

Session 26 (Claude): clinic public page + QR poster (§9A). Migration 0035: `clinic_public_profiles` (one per clinic;
globally unique lowercase slug; unpublished by default; about FR/EN/AR, WhatsApp, Google Maps/Facebook/Instagram https
links, booking link, up to 24 featured catalog services, opt-in "à partir de" prices). Guard: staff editor, same-clinic booking
link and services. Visitors resolve a published page of an active clinic through `app_private.resolve_public_clinic` (SECURITY
DEFINER, returns the organization only), then tenant-scoped reads of public fields: name, branches (address/phone), opening
hours = union of active clinicians' agenda hours per weekday, featured services, active booking link. `/settings/public-page`
(org.settings.manage): address with availability check (`public_slug_taken`), publish switch, local-network warning,
view/copy, A4 poster `/print/public-poster` (French + Arabic, vector QR via the `qrcode` package, falls back to the booking
link when unpublished), SVG QR download `/api/public-page/qr`. `/c/[slug]` is public in `src/proxy.ts`, has Open Graph
title/description for social previews, works FR/EN/AR. Optional `PUBLIC_APP_URL` (env, clinic compose) sets the internet
address used in shared links. 154/154 tests (2 integration + 1 helper unit file added), typecheck, lint, `next build` green.
Browser-checked: demo clinic page saved and published (4 services with prices), phone view, Arabic RTL, anonymous 200 / unknown
404, no staff or patient names in the HTML, poster with bilingual text + QR + phone, SVG download. Note: npm audit lists 8
moderate issues, all pre-existing dev tooling (drizzle-kit, shadcn), none from `qrcode`.

Session 27 (Claude): after-visit messages, reviews and referral thanks. Migration 0036 adds follow-up reasons
`after_visit` and `referral_thanks` and `patient_contacts.visit_date` (reference CHECK compares `reason::text`, since a
migration cannot use enum values added in the same transaction). Relances gets two tabs: "Après visite" (patients with
completed procedures on a day, default today, day navigation; message = thanks + the clinic's own care advice for the
catalog categories treated that day + clinic phone, plus the Google review sentence when a review link is set; logging checks
the patient really had a completed procedure that day) and "Remerciements" (patients who referred someone in the last 60 days;
hidden once thanked until their next referral; the message never names who was referred). `/settings/follow-ups` gains the
review link (https) and optional care advice per catalog category in FR/EN/AR — none shipped by default (clinical wording is
the clinic's). 155/155 tests (1 integration test added), typecheck, lint, `next build` green. Browser-checked on the demo
clinic: settings saved, after-visit card for BENSAID Karim with review link (no advice for his category, as configured), WhatsApp
click logged with the visit day, Arabic thank-you to HAMDI Nour without naming the referred patient.

Session 27b (Codex): validation follow-up. The Google review destination is now also editable from the public-page settings
and remains the same organization value used by after-visit messages; that save merges only the nested review key, preserving
templates and clinic-authored aftercare. Long messages have an explicit expand/collapse control so staff can review the full
text on mobile before sending. Fixed the public poster action showing a translation key. 155/155 tests, typecheck and lint
green; `npx next build --webpack` green after the unchanged runner-only Turbopack helper-port restriction. Browser-checked
the real French post-visit card, full-message disclosure and shared public-page review field without changing product data.

Session 27c (Claude): Claude and Codex ran on this folder at the same time; Claude's commit dc2fe38 picked up Codex's
unfinished public-page review-link edits (2 failing tests on main until Codex's 98daf02). Re-verified on 98daf02: 155/155
tests, typecheck, lint, `npx next build` (Turbopack) green; browser: public-page settings show the shared review link and the
"Imprimer l'affiche" label, after-visit message expands/collapses. Reminder: one agent at a time (AGENTS.md), and check the
test exit status before committing.

Session 28 (Codex started, Claude finished): estimates for patients and payment schedules (§13, §16). Codex built the
schema and most UI, stopped before running anything; Claude completed, tested and fixed it. Migration 0037: append-only
`payment_schedules` (one exact accepted estimate version; replacing creates a new schedule that supersedes the previous one,
refused once any receipt exists), `payment_schedule_installments` (deferred constraint trigger: sum = estimate total) and
`payment_installment_receipts` (links a real deposit payment to one installment; never above what is left). Receiving
"Encaisser" on an installment records a normal patient deposit (later used for invoices) classified to that installment.
Plan page: print estimate (A4 with lines, total, proposed schedule, signature line), WhatsApp link to the patient portal,
schedule dialog (default 3 monthly parts, editable), installment statuses and per-installment receipt. Patient finance tab
lists schedules with late count and "Encaisser l'échéance N". Portal shows proposed and accepted estimates with lines and
schedule. Migration 0038: follow-up reason `installment_due` + `patient_contacts.installment_id` (guarded); Relances tab
"Échéances" (unpaid, due within 7 days or late; only with payment.read) with a ready reminder in the patient's language.
Bugs fixed while finishing: PL/pgSQL variable `v` clashed with a table alias (every schedule insert failed); raw query used
an unaliased Drizzle column; `FOR SHARE` on an append-only table needs UPDATE privilege (replaced by a per-installment
advisory lock in service and DB guard); a Server Component passed a function child to a client dialog (500 after
acceptance); FR/EN/AR texts were missing. 158/158 tests (3 integration added), typecheck, lint, `next build` green.
Browser-checked on the demo clinic (P-000010, fictitious): acceptance, 2-part schedule, cash receipt on part 1 → "Payée" and
900 DA deposit credit, finance tab, Relances reminder in English, printed estimate with schedule.

Session 29 (Claude): launch essential 1 — clinic identity. `/settings/clinic` (org.settings.manage): clinic name, legal
name, address, phone, email, Algerian identifiers NIF/NIS/RC/AI (empty ones not printed) and a logo (PNG/JPEG/WebP checked
from magic bytes, ≤ 300 KB, SVG refused; stored in `clinic_logos`, so it is in every database backup). Migration 0039 adds
`issuer_snapshot` to invoices, receipts (payments) and credit notes: written at issue time by
`app_private.issuer_snapshot_for()` and then frozen by the existing ledger guards; a trigger refuses any issued document
without it; documents issued before were backfilled with the details they already printed. Prints (invoice, receipt,
statement, estimate) use the frozen copy (live details for drafts/estimates/statements) plus the current logo; the public
page shows the logo too (`/c/<slug>/logo`, published pages only). Dashboard "Mise en route" checklist from real data
(identity + NIF, phone, logo, team, booking link, public page), hidden once complete. Bug caught by tests: the shared
trigger compared `status` across tables with different enums. 160/160 tests (2 integration added), typecheck, lint,
`next build` green. Browser-checked: checklist 4/6 → identity + logo saved → hidden; F-2026-00001 (issued 17/11) still prints
its original header; estimate prints new legal details with logo; public logo 200, unknown 404, staff route requires login.
Legal content (which mentions are mandatory) still needs validation by an Algerian accountant.

Session 30 (Claude): launch essential 2 — import existing patients (§26). `/patients/import` (patient.create; button on
the patients list): CSV or XLSX up to 5 MB / 3,000 rows, read without a spreadsheet library (fflate unzip + XML for XLSX;
CSV with ; , tab detection, quotes, BOM, UTF-8 or Windows-1256/1252 for Excel exports). Columns guessed from FR/EN/AR
headers and editable; preview re-checks every row: names required (or a "full name" column split as NOM Prénom), phones
normalized, dates DD/MM/YY(YY), ISO, year-only or Excel serials (never future/pre-1900), sex M/F/H/Homme/Femme/ذكر/أنثى; bad
optional values are dropped with a warning. Possible duplicates (same phone, or same names + birth date; names alone only
when a row has neither) against the clinic and within the file are skipped unless the user ticks "importer aussi".
Import = one transaction: patient numbers reserved as a block (`reserveCounterBlock`), batch inserts, one audit event per
patient + one per import, append-only `patient_imports` history (migration 0040; file itself never stored). New
`patients.legacy_number` (old file number) is found by the patient search. Downloadable CSV template (UTF-8 BOM, ;).
168/168 tests (8 new: 6 unit, 2 integration), typecheck, lint, `next build` green. Browser-checked: template download,
fictitious 4-row CSV → mapping guessed, 2 ready / 1 already at clinic (HAMDI Nour) / 1 without name → 2 imported,
"2001" search finds MEZIANE Sofia (P-000015) with Arabic name. Test found and fixed: rows without phone or birth date
were re-imported as new patients (name-only fallback added).

Session 31 (Codex): modernized the patient workspace without changing its clinical or financial workflows. The persistent
identity header now has a compact patient monogram, subtle depth and clearer separation between identity, contact details
and actions. The workspace navigation is a full-width, sticky icon tab bar so all modules remain legible beside the clinical
sidebar; overview metrics use responsive elevated cards and the alerts/consent rail stays visible on wide screens. The
clinical file uploader is now a clear private-file drop surface with a stronger visual hierarchy while retaining the camera,
metadata and immutable upload flow. 168/168 tests, typecheck and full lint green. The standard Turbopack build still hits
the known local helper-port restriction; `npx next build --webpack` is green. Browser-checked the documents workspace on desktop.

Session 32 (Codex): applied the user-selected “Human Practice” direction across the shared product UI. Semantic tokens now
use a warm ivory canvas, forest teal, quiet sage, charcoal and clay warning tones; shared buttons, inputs, badges, cards,
page headers, desktop/mobile chrome and responsive navigation use softer natural elevation and less decorative gradient.
Latin page/section headings use a web-safe editorial serif while bundled Inter remains the dense UI face and IBM Plex Arabic
remains unchanged for Arabic/offline reliability. The patient command header, active module ribbon and clinical upload surface
were aligned to the same system; the active module now scrolls into view on narrow screens. Product Design QA compared the
selected concept with browser evidence and passed after that responsive fix (`design-qa.md`). Browser-checked dashboard,
agenda, inventory and patient documents in the in-app browser. 168/168 tests, typecheck and full lint green. Standard
Turbopack still hits the documented helper-port `EPERM`; `npx next build --webpack` is green.

Session 33 (Codex): invoices, receipts, estimates and patient statements can now be printed in French, Arabic RTL or a
stacked French/Arabic bilingual format. Each print has a language selector and stable URL choice; without an explicit
choice it follows an Arabic patient's preferred language and otherwise defaults to French. Labels, payment methods,
statement events and snapshotted service names are translated explicitly, while dates and money remain isolated and
legible LTR. Issued invoice/receipt snapshots remain immutable; this is a render-time choice, so no schema migration or
financial-record mutation was needed. 172/172 tests, typecheck and full lint green. The standard Turbopack build still
hits the documented runner-only helper-port `EPERM`; `npx next build --webpack` is green. Browser-checked Arabic and
bilingual invoices, a bilingual receipt and an Arabic statement; no fictitious estimate was created merely for QA.

Session 34 (Claude): launch essential — staff password reset. Verified and pushed Codex's unpushed session 33 commit
(08d1cf4) with this one. Owner/admin creates a single-use 24 h link per colleague from Settings → Team ("Mot de passe
oublié ? Créer un lien", optional "téléphone perdu" also turns two-step verification off); the person opens
`/reset-password/[token]`, chooses the password; lockout cleared, every session signed out, link consumed and other
open links revoked. Refused for self, the owner role, deactivated members, other clinics' members and accounts that are
also active in another clinic (`app_private.staff_reset_scope`, re-checked at use). Owner who forgot: server command
`npm run staff:reset-link -- email [--reset-mfa]` / `deploy/clinic/reset-password.sh` (2 h link, bundled into the
migrate image). Optional email path when `SMTP_*` is configured (nodemailer 10.3.1 pinned; 1 h link, 3/hour/account,
same answer for unknown addresses, links only from configured URLs). `/forgot-password` explains the right path
when email is off; login page links to it and shows "password changed" / "invitation accepted" notices. Settings →
Security gained "Changer mon mot de passe" (current password required; other devices signed out). 181/181 tests
(+6 integration, +3 unit), typecheck, lint, `next build` green; the bundled command was run (usage + unknown email).
Browser-checked: link creation on the demo receptionist (owner row has no button), reset page, mismatch error,
successful reset (password set back to the demo value), used link shows "invalide, expiré ou déjà utilisé",
forgot-password page in FR and Arabic RTL, wrong current password error. Email sending was verified with a stub
sender in tests, not against a real SMTP server.

Session 35 (Codex): launch essential — shared per-IP authentication throttles. Staff login and patient-portal login
each allow 30 attempts per 15 minutes before a 15-minute block; forgot-password allows 10 requests per hour before a
one-hour block, in addition to its existing 3/hour/account email limit. PostgreSQL owns the atomic bucket/row lock, so
limits survive restarts and hold across app processes; the runtime role can only call the narrow SECURITY DEFINER
function and cannot read or mutate the table. Stored keys are HMAC fingerprints using a generated
`AUTH_RATE_LIMIT_SECRET`, never raw addresses. Clinic Caddy now overwrites `X-CDP-Client-IP` from the socket address;
upgrades generate the new key without changing existing secrets. Invalid/missing addresses share a conservative bucket.
FR/EN/AR network-limit messages are complete; forgot-password deliberately keeps the same generic response. 187/187
tests (+3 integration, +3 unit), typecheck and full lint green. Standard Turbopack still hits the documented runner-only
helper-port `EPERM`; `npx next build --webpack` is green. Migration 0042 applied locally, Docker Compose and Caddy configs
validated, and the protected portal login was browser-checked without changing product data.

Session 36 (Codex): added `docs/GUIDE-UTILISATEUR-FR.md`, a complete French user guide covering every currently
available staff module, public booking, the patient portal, permissions, security, mobile/offline behavior and the
recommended daily workflows. The guide distinguishes implemented functions from planned integrations and links to the
server installation/restore guide for administrator-only operations. `README.md` now links to the guide. Documentation
format and links were checked; no application behavior changed.

Session 37 (Claude): whole-app check, then fixes. All 70 pages/downloads opened as the demo owner with no server error,
no missing translation and no fresh console error; phone + Arabic walk of the public page, online booking, portal
login, dashboard, patient file and follow-ups. `npm audit --omit=dev`: 4 moderate advisories, all inside the `shadcn`
CLI (minimatch via ts-morph), not in the running app. Fixed: (1) patient overview said "Disponible avec le module
Agenda" when no appointment was booked — now "Aucun rendez-vous prévu" + "Prendre rendez-vous", which opens the agenda
booking form with the patient preselected (`/agenda?patient=`, `getBookingPatient`, archived excluded,
`appointment.manage`); cards are shown only with their read permission; (2) Arabic follow-up messages: inserted values
(names, clinic, date, time, phone, amount) are wrapped in Unicode direction isolates so Latin text and phone numbers
keep their order in WhatsApp/SMS (links and care text left bare; French/English untouched so SMS stay GSM-encoded);
(3) phone dashboard: counters compact on one row; removed the stale "modules en cours de construction" card (consents
and portal are built); (4) phone pages get enough bottom space to clear the floating "+" button; dashboard and agenda
cards show formatted phone numbers instead of raw E.164. 188/188 tests (+1 unit), typecheck, lint, `next build` green;
browser-checked each fix (booking form opens with the patient, closes back to `/agenda?date=`; Arabic message order).

Session 38 (Codex): production deployment with Neon PostgreSQL is complete. `npm run db:setup:neon` creates the
restricted `cabinet_app` role through SQL, removes inherited Neon roles, verifies that it has no superuser/BYPASSRLS/
database-creation privileges, applies migrations through the direct owner endpoint, and reconnects through the pooled
endpoint to verify a context-free RLS read. Postgres.js strips Neon's unsupported libpq `channel_binding` URL hint while
preserving `sslmode=require`; runtime pool size is configurable. `deploy/neon` supplies a production Compose stack with
separate migration/web secrets, non-root standalone app, persistent clinical-file volume and public Caddy HTTPS proxy that
overwrites the trusted client-IP header. `docs/DEPLOYMENT-NEON.md` covers setup, secrets, deploy, updates, backups and the
important limitation that Neon does not store clinical files. 193/193 tests (+5 unit), typecheck, full lint, Compose
resolution and both migration/runtime Docker image builds green; the runtime image's exact Turbopack `npx next build` is
green. Local webpack build is also green; the host sandbox's direct Turbopack build retains the known helper-port `EPERM`.

Session 39 (Codex): native Vercel deployment is complete. `next.config.ts` lets Vercel's Next.js adapter own function
bundling while Docker keeps standalone output. Clinical files can now use `CLINICAL_STORAGE_BACKEND=vercel-blob`: an
authorized, patient-scoped, short-lived token sends up to 20 MB directly from the browser to a private Blob store; the
server rereads the bytes, validates their magic signature and clinical rules, computes sha256, moves the object to its
immutable organization/patient key, then records metadata and audit in the tenant transaction. Reads remain permissioned,
RLS-isolated, audited and streamed through a private no-store route; abandoned pending uploads expire after one day and
the health endpoint checks Blob configuration. `docs/DEPLOYMENT-VERCEL.md` covers the Vercel/Neon/Blob setup, production
secrets, preview isolation, migrations, verification and coordinated backups. 195/195 tests (+2 unit), typecheck and full
lint green; the Vercel-mode Webpack production build is green. The host's standard Turbopack build reaches the unchanged
CSS helper-port `EPERM` sandbox restriction, not an application compile error.

Session 38 (Claude): launch polish before the first client. Preview deployments now use their own Neon project
("Cabinet Preview (test data only)", Frankfurt) so test code can never touch the clinic's data. Walked a brand-new clinic
through the production build on an empty database (register, setup list, patient, booking from the patient file,
reception arrival → waiting → treatment → done, procedure, invoice, cash payment, receipt, print, settings). Fixed:
branded and translated pages for unknown addresses (`src/app/not-found.tsx`), crashes (`error.tsx` in `(app)` and root,
with retry and a support reference) and a last-resort `global-error.tsx`; a loading state for every app page
(`(app)/loading.tsx`); removed the internal "legal mentions must be validated" note from printed invoices/receipts (the
reminder stays in Settings → Identité); one-tap next step on reception cards; "Confirmer" hidden once the patient has
arrived; tax-ID fields in a readable 2×2 grid; translated file pickers instead of the browser's English "Choose File"
(logo, patient import; `src/components/file-picker.tsx`). 202/202 tests, typecheck, lint, build green.

Session 40 (Codex): notifications are now visible from every authenticated staff screen through a persistent bell in
the desktop clinic card and mobile top bar. The center shows only real, actionable counts for pending online booking
requests, low/expiring/expired inventory and sterilization cycles awaiting release; each item links to its working
screen. Counts are tenant-scoped, filtered by the viewer's exact permission keys, contain no patient/clinical content,
refresh every minute and on window focus, and retain their last known value while offline (the existing connection
banner remains the source of offline feedback). Public/auth/patient-portal pages deliberately do not receive staff
notifications. FR/EN/AR and RTL copy are complete. 203/203 tests (+1 integration covering counts, permissions and
cross-tenant isolation), typecheck and full lint green; `npx next build --webpack` is green. The standard Turbopack
build still reaches the known runner-only CSS helper-port `EPERM`, including when retried outside the normal sandbox.

Session 41 (Codex): pending online appointment requests can now be edited before approval (type, clinician, clinic-local
date/time and duration). Edits are permission-checked, tenant-scoped, audited without patient content, optimistic-locked,
validated against clinician hours/time off/current bookings, and immediately reflected on the patient's secret status
link; approval still performs the final transactional conflict check. Added `/platform`, restricted to the global
`operator` role and deliberately limited to clinic/owner metadata: it provisions a clinic with a seven-day one-time owner
password-activation link, lists clinics, and assigns commercial modules. Module entitlements filter permission keys at
`ClinicContext`, so disabled billing/reports/inventory/sterilization/engagement/advanced-clinical/lab functions disappear
and their server services deny access; online booking is additionally enforced on public links. Existing clinics were
migrated to all modules, new platform-provisioned clinics get the selected set, and the demo owner is an operator. Grant
production access explicitly with `npm run platform:operator -- owner@example.com`; no platform operator receives a
tenant membership or patient-data bypass. 206/206 tests (+1 booking integration, +2 platform integration, +2 module unit),
typecheck and full lint green; `npx next build --webpack` is green and includes `/platform`. The standard Turbopack build
still reaches the known runner-only CSS helper-port `EPERM`.

Session 39 (Claude): hardening after Codex sessions 40–41 (notification center; editable booking requests, product
modules and platform console). Codex's 0045 had been pushed (so deployed) without being applied to production: the
booking-request pages failed live until it was applied (user-approved). Deploy guard against this: migration 0046
`app_private.schema_migrations_applied()` and `scripts/check-schema.ts`, run by Vercel through the `vercel-build`
script; it waits up to 5 min for migrations, then refuses the build (the previous version stays live) if the database
is still behind its code. Rule for every agent: **apply new migrations to Preview and Production before or right after
pushing**; Vercel will not put the code live until they are applied. The notification bell can no longer break pages
(errors give an empty bell); operator module changes use the `system` actor so they also apply to a clinic run from its
clinic computer (test added). 206/206 tests, typecheck, lint, build green.

Session 43 (Claude): practitioner fees ("honoraires"), finishing Codex's uncommitted draft (it had no tests, three
unapplied migrations and several money bugs). Kept Codex's data model and merged it into one migration, 0047. Fixed:
the collected share ignored credit notes (a half-refunded invoice paid the dentist in full); closing a month did not
stop later invoices, assignments or payouts from changing it; nothing reached the cash day when a dentist was paid in
cash (every close would have shown a gap); checkout broke when the fee fields were absent; another clinic's practitioner
or service ids were accepted; no way to cancel a payout; dentists could read colleagues' rates; existing clinics' roles
never got the new permission keys; percentages typed with a comma were rejected; the lab-deduction flag could not be
set anywhere. Added: payout reversal, all-time "still to pay" per practitioner, cash-day line, catalog option "take the
lab fee off first", XLSX/CSV export (details + per practitioner), folded per-line fee details at checkout with a live
preview (hidden until a clinic sets a rate), corrections, readable screens. Design: docs/ARCHITECTURE.md "Practitioner
fees". 219/219 tests (+7 integration in `tests/integration/honoraria.test.ts`, +6 unit), typecheck, lint, build green.
Browser-checked on the local database: set 32,5 %, assigned an older invoice line (1 300 DA of 4 000), checkout with a
one-off 40 % rule and reason, issued, entry listed; catalog option; Arabic RTL at 375 px without horizontal scroll.
The GitHub "Database migrations" run skipped both databases because the repository secrets were not set yet; the deploy
guard correctly refused the build, 0047 was applied to production and Preview by hand (user-approved) and the build
redeployed. The user then added `PRODUCTION_DATABASE_URL_ADMIN`, `PREVIEW_DATABASE_URL_ADMIN` and `BACKUP_PASSPHRASE`
(2026-11-22): the first "Database backup" run succeeded (encrypted dump artifact ≈ 0.66 MB, kept 30 days), so nightly
backups and automatic migrations on push are on.

Session 44 (Claude): user request "each modification should be logged under the person who did it". The audit trail
already recorded almost every action with the user, but nothing showed it and a few writes skipped it (note
autosaves). Added: (1) migration 0048, a database change log `record_changes` filled by the `record_change` trigger on
every clinic table (person, table, row, changed column names, never values; autosaves merged per person/record/10 min;
new tables covered automatically by `apply_security()`); (2) `/settings/activity` (audit.read): readable actions with
the person, patient and invoice, filters by dates/person/area/patient, record views on request, plus an "All changes"
view of the change log; a "History" button on the patient header; (3) readable FR/EN/AR labels for all 158 action codes,
with a test that fails when a new action has no label; (4) a patient edit now lists only the fields that actually
changed. Design: docs/ARCHITECTURE.md "Activity log". 224/224 tests (+4 integration in `tests/integration/activity.test.ts`,
+1 unit), typecheck, lint, build green. Browser-checked on the local database: log with names and links, patient
history, edit → "Changed · Patients · Fields: city", Arabic RTL at 375 px without horizontal scroll.

Session 45 (Claude): user decision "honoraires per prestation, price updated by the owner, each doc has his tarif,
only the owner and the doctor see how much he earned". Migration 0049: a practitioner/service price or fee may be left
empty (= catalog price / default %); fee keys `honorarium.read.all/manage/pay/close` are owner-only (removed from the
accountant and any custom role, cannot be given again); dentists lose `price.override`. New `/honoraires/tarifs`: each
doctor's price list (all services by category: catalog price, his price, fee in % or fixed, what he earns per act;
owner edits row by row, the doctor reads his own). Checkout no longer shows rates or shares to anyone but the owner
(reception only types a lab fee); the activity log hides fee entries from non-owners. 226/226 tests (+2 integration),
typecheck, lint, build green. Browser-checked: price list grid, row save (2 000 DA, 40 % → 800 DA per act) persisted.

Session 46 (Claude): next step 2, visual treatment journey. Migration 0050 (`patient_journey_items`, no-delete, guarded:
same patient, never edited, withdrawn once; `patient_journey_access`, append-only; key `patient.journey.manage` for
owner/dentist/hygienist). Patient file tab "Parcours patient": share a step, a photo or a before/after pair with a
plain-language explanation, withdraw with a reason, see whether the patient switched it on and the automatic plan
progress. Portal: dashboard card, `/portal/journey/[org]` (switch on/off, timeline, plan progress bar, photos and pairs
through a session-checked route). French user guide: new sections for practitioner fees, activity log and journey.
229/229 tests (+3 integration in `tests/integration/journey.test.ts`), typecheck, lint, build green. Browser-checked on the
local database: clinician shares a step → patient activates the portal → dashboard card "1 item shared" → journey hidden
until "Show my journey" → step visible; Arabic RTL at 375 px without horizontal scroll.

Session 47 (Codex): completed procedures no longer require opening patient files one by one to discover what must be
invoiced. `/invoices` now starts with a tenant-scoped "Actes prêts à facturer" queue, grouped by patient, showing the
number of acts, oldest/newest service dates and real unbilled amount, with a one-click link to that patient's existing
checkout. The queue is permission-gated by `invoice.create`, uses the same once-only invoice-line rule as checkout, and
disappears for a patient as soon as those acts are billed. FR/EN/AR copy and integration coverage were added. 229/229
tests, typecheck and full lint are green; `npx next build --webpack` is green. The standard Turbopack build still reaches
the documented runner-only CSS helper-port `EPERM`, including when retried outside the normal sandbox.

Session 48 (Codex): the persistent navigation now shows live, permission-filtered counters beside the exact modules
that need action, using the same source as the global notification bell. Counts cover online booking requests, patients
arrived/in the waiting room today, appointments still to confirm in the next seven days, completed acts ready to invoice,
overdue invoice balances, practitioners with collected fees ready to pay, inventory alerts and sterilization releases.
Desktop sidebar, mobile primary navigation and the mobile "More" menu all update from the shared 60-second/focus refresh;
urgent items use the destructive badge treatment. Counts contain no patient or financial detail, remain tenant-scoped,
and disappear for users without the exact source permission. FR/EN/AR copy, pure navigation mapping tests and two
PostgreSQL end-to-end notification scenarios were added (including unbilled act → overdue invoice → receipt → payable
honorarium). 232/232 tests, typecheck and full lint are green; `npx next build --webpack` is green. The standard Turbopack
build still reaches the documented runner-only CSS helper-port `EPERM`, including when retried outside the sandbox.

Session 49 (Codex): the patient workspace now opens a guided `/patients/[id]/visit` chairside cockpit. One responsive
screen keeps active safety alerts visible, surfaces accepted treatment-plan items that have not yet become completed
procedures, summarizes the current odontogram and today's procedures, embeds the real draft/review/sign clinical-note
workflow, confirms pending procedure consumables, links sterilization and clinical files, and previews the clinic's own
aftercare wording in the patient's language before staff choose to prepare a message. A fixed visit checklist shows what
still needs attention but never infers a diagnosis, records an act or sends a message automatically. Every source read is
permission-checked and tenant-scoped; integration coverage verifies the assembled clinical day, denied non-clinical access
and cross-clinic invisibility. 234/234 tests, typecheck and full lint are green; `npx next build --webpack` is green and
includes `/patients/[id]/visit`. The standard Turbopack build still reaches the documented runner-only CSS helper-port
`EPERM`. Browser-checked the French desktop cockpit, including the real note action and all destination links.

Session 50 (Codex): completed the interrupted deployment phase of clinic-computer/cloud synchronization. The local
Compose stack now upgrades old installations safely with a distinct `DB_SYNC_PASSWORD`, configures the migration-created
`cabinet_sync` login, verifies its restricted attributes and sole `cabinet_app` membership, sets the database node role
to `clinic`, and starts the worker only after that configuration succeeds. Neon setup now provisions and verifies both
restricted pooled connections (`DATABASE_URL` and `SYNC_DATABASE_URL`), while direct owner access remains setup/migration
only; the Neon VPS and Vercel guides and examples carry the sync connection and explicitly disable the clinic polling
loop on cloud nodes. The clinic guide replaces the obsolete "sync planned" text with the actual fresh-node pairing and
offline recovery workflow. Verification: both Compose files resolve; all three deployment shell scripts pass `sh -n`;
the role configurator executed successfully against `cabinet_test_node`; 236/236 tests pass; typecheck and full lint are
green; `npx next build --webpack` is green and includes every sync route plus `/sync-setup`. The required standard
Turbopack build was retried both normally and with elevated sandbox access, but this runner still denies Tailwind's
internal helper port (`EPERM`), the unchanged environment limitation documented in prior sessions.

Session 51 (Codex): produced a client-ready offline installer instead of requiring the whole source repository.
`deploy/clinic/export-images.sh` now cross-builds a single-platform bundle (AMD64 by default, ARM64 optional), pins the
exact PostgreSQL/Caddy child manifests so Docker can save them without missing multi-architecture layers, verifies every
image architecture, packages all runtime/initdb/backup/restore files and both French guides, and writes SHA-256 checksums.
The package includes the existing Linux/macOS installer plus a new Windows PowerShell installer that generates distinct
database/MFA/rate-limit secrets, loads the images and starts the full Compose stack. A clean-room test from the generated
206 MB `cabinet-offline-amd64.tar.gz` caught and fixed a missing `initdb` directory, then passed from an empty volume:
migrations and sync-role configuration completed, all services became healthy, HTTPS `/api/health` returned 200, the
database reported `clinic:unpaired`, `cabinet_app`/`cabinet_sync` had neither superuser nor BYPASSRLS, the dedicated sync
login connected successfully, and an immediate database + clinical-files backup with checksum succeeded. The bundled
`install.sh` itself was rerun successfully. Outer and inner archive checksums pass; 236/236 application tests, typecheck,
full lint and the AMD64 Docker/Turbopack production build are green.

Session 52 (Codex): added a native Windows delivery around the same verified AMD64 offline stack. The exporter now
writes `cabinet-offline-windows-amd64.zip` beside the Linux/macOS tarball, with a separate SHA-256 checksum, while
keeping the image archive uncompressed inside the ZIP to avoid wasting time recompressing Docker layers. Windows staff
can use Explorer's built-in “Extract all” and run `install.ps1`; no 7-Zip or source checkout is needed. The 206 MB ZIP
passed its SHA-256 check and `unzip -t`; its contents include the PowerShell installer, Compose stack, restricted-role
initializer, backup/restore/update tools, both client guides, and the checked Docker image archive. 236/236 tests,
typecheck, full lint, shell syntax and the Webpack production build are green. The standard Turbopack command was also
retried and reached the unchanged runner-only CSS helper-port `EPERM`; the packaged AMD64 Turbopack image build was
already verified in session 51 and application source did not change in this session.

Session 53 (Codex): fixed clinic-LAN HTTPS for browsers that omit SNI when opening a raw IP address. Caddy now uses
`CLINIC_HOST` as its documented `default_sni`; before the fix OpenSSL worked only when explicitly given the IP as SNI,
while macOS curl and a clean headless Chrome profile both reproduced `ERR_SSL_PROTOCOL_ERROR`. After the live proxy was
recreated, the same curl and Chrome checks returned `/api/health` with HTTP 200. The installed local CA was unchanged.
Regenerated and checksum-verified the AMD64 packages, then built a native ARM64/Turbopack image set and 202 MB
`cabinet-offline-arm64.tar.gz` for Apple Silicon Macs. Docker build context now excludes generated ZIP packages, and
the client/full guides identify `amd64` versus `arm64` explicitly. Both ARM64 and AMD64 Docker/Turbopack production
builds are green; 236/236 tests, typecheck, full lint, package checksums and archive-content verification pass.

Session 54 (Claude): two new sellable modules requested by the user. (1) **WhatsApp reminders** (`whatsapp_reminders`,
WhatsApp only by user decision): migration 0051 (`outbound_messages`, guarded and no-delete; scheduler and webhook
SECURITY DEFINER functions), Meta WhatsApp Cloud API client with retry classification and webhook signature check, daily
Vercel Cron `/api/cron/reminders` (16 h Algiers), delivery receipts `/api/whatsapp/webhook`, Settings → Rappels WhatsApp
(switch, test message, 30-day counts, history), status on follow-up reminder cards. Self-registered clinics do not get
the module. **Not live until the platform's Meta keys are added** (docs/DEPLOYMENT-VERCEL.md §9: business verification,
approved template `rappel_rendez_vous` in FR/AR/EN, Vercel variables, webhook). (2) **Multi-site** (`multi_site`):
migration 0052 (site on cash days, payments, refunds, expenses and practitioner payouts; old rows assigned to the first
site; one cash day per site), Settings → Sites (add, edit, close/reopen with checks), site switcher under the clinic
name, agenda/reception/agenda settings/procedure entry per current site, per-site cash drawer, report table by site.
Also fixed in passing: reversing a cash receipt on a closed cash day was not refused. 246/246 tests (+3 reminders,
+3 sites integration, +4 WhatsApp unit), typecheck, lint, build green. Browser-checked on the local database: add a
site, switch to it, its own empty cash drawer, reminders screen "not configured", close the site.

Session 55 (Claude): **free trials** so the user can offer clinics a test period. Migration 0053: `organizations.trial_ends_at`
(null = paid) and platform table `trial_requests` (no `organization_id`: not tenant data; RLS on, no direct access for
`cabinet_app`), SECURITY DEFINER `submit_trial_request` (public form), `platform_list_trial_requests`,
`platform_update_trial_request`, `platform_set_trial`; `platform_list_organizations` now also returns the trial end and
usage counts (patients, appointments/invoices of the last 30 days, last staff audit event — counts only);
`consume_auth_rate_limit` gains scope `trial_request` (5/hour). **Fixed:** 0045's `platform_set_modules` allowed list
lacked `whatsapp_reminders` and `multi_site`, so the console could not sell them (test now enables every
`BILLABLE_MODULES`). App: `src/lib/trial.ts` (`trialState`, `extendedTrialEnd`, `signupTrialDays`); `sessionPermissions()`
in `src/server/authz/modules.ts` builds `ClinicContext.permissions` — an expired trial keeps view, report and export keys
plus `patient.export` (`trialExpiredPermissions`), so the clinic can read and take its data out but change nothing; data is
never deleted. Public booking and automatic WhatsApp reminders stop while a trial is over. Console `/platform`: summary
counts, "Demandes d'essai" inbox (call/WhatsApp/email, mark contacted/declined, "create the trial clinic" prefilled and
marked converted, activation link sendable by WhatsApp), per clinic plan badge, usage, extend/start trial, switch to paid.
Public page `/essai` (FR/EN/AR, honeypot, rate limit, optional email to `PLATFORM_CONTACT_EMAIL`), linked from login and
from the closed-registration card. Clinic banner with days left (warning colours the last 7 days) and the platform
contact (`PLATFORM_CONTACT_PHONE`/`PLATFORM_CONTACT_EMAIL`). Self sign-ups get `SIGNUP_TRIAL_DAYS` (default 30 on Vercel,
none self-hosted; production has `REGISTRATION_MODE=first-only`, so new clinics come through `/essai` + the console).
253/253 tests (+3 trials integration, +3 trial unit, +1 expired-trial permissions), typecheck, lint, build green.
**Not browser-checked yet** (another agent was editing the folder; committed only these files). Next session: open
`/essai`, submit, create the clinic from the console, check the banner and the read-only mode after setting a past end.

Session 56 (Codex): reconciled the user's ten commercial priorities with the implemented product and replaced the
obsolete short list with an ordered, honest completion backlog. Each item now separates existing behavior from its
remaining sellable scope, so future `continue` turns do not rebuild finished modules or mark partial suites complete.
The French user guide was expanded and reorganized for daily use (quick navigation, notification counters, direct
invoicing, editable booking requests, visit cockpit, platform module/trial administration, and detailed Windows/macOS
offline installation and data-storage guidance), then regenerated as a polished 37-page A4 PDF with a clickable table
of contents. PDF validation: all 37 pages rendered and visually reviewed, 73 link annotations, no blank pages, and the
new trial text is extractable. Verification: 253/253 tests, typecheck, full lint and the Webpack production build are
green. The required standard Turbopack build was retried normally and outside the sandbox; both reached the unchanged
runner-only CSS helper-port `EPERM` already documented in prior sessions.

Session 57 (Codex): completed the waiting-room queue vertical slice. Arrival now allocates an immutable daily ticket and
starts a live elapsed-wait clock; reception sorts urgent patients first and supports a mandatory staff-only priority
reason, operational chair assignment, call/recall and guarded transfer to an accessible provider/site/chair. Every queue
operation is permission-checked, tenant-scoped, audited without copying reasons, and also stored in an append-only event
history. A separate authenticated `/waiting-room` display exposes only ticket numbers and frozen destinations—never a
patient name, phone, appointment type, priority or reason. Migration 0054 adds the guarded queue fields/events, RLS and
immutable-ticket checks. Integration coverage proves the full workflow, event immutability, privacy-safe response,
permission enforcement, cross-tenant denial and accessible/inaccessible site transfers. Verification: 256/256 tests,
typecheck and full lint green; the Webpack production build is green and includes `/waiting-room`. The required standard
Turbopack build again reached the known runner-only CSS helper-port `EPERM`; the outside-sandbox retry could not start
because the Codex host's elevated-execution allowance was exhausted, not because of an application error.

Session 58 (Codex): completed the trial getting-started checklist. Trial-clinic administrators now see a separate
five-step activation card on the dashboard: all demonstration prices reviewed, a teammate invited, first appointment,
first issued invoice and a successful patient import. Every step is derived live from tenant data; completion is never a
manually editable flag. Migration 0055 adds a rolling-deploy-safe `platform_list_organizations_v2()` function while
retaining v1; the platform console receives only the five booleans and shows a 0–5 progress bar plus the exact missing
steps, without patient, appointment, invoice or import content. Focused integration coverage proves the empty and fully
completed states through real clinic workflows and the existing non-operator database denial. Verification: 257/257
tests, typecheck, full lint and the Webpack production build are green. The standard Turbopack build was retried both
normally and outside the sandbox; both reached the unchanged runner-only CSS helper-port `EPERM`.

Session 61 (Claude): completed next step 4, **"Request more time" from the trial banner**. Codex had written most of it
(migration 0058, services, console section, banner control, strings, integration tests) when it hit its usage limit
before running any check; Claude finished it. Migration 0058: platform table `trial_extension_requests` (no
`organization_id`: never synced; RLS on, no app grants; one pending request per clinic; a trigger allows only the first
decision and forbids deletion) and four SECURITY DEFINER functions: `clinic_request_trial_extension` /
`clinic_latest_trial_extension_request` (active owner of the current clinic only) and the operator's
`platform_list_trial_extension_requests` / `platform_decide_trial_extension_request` (approval and the trial extension
in one locked transaction; a finished trial restarts from today). New permission `trial.extension.request`: owner-only,
kept after the trial ends, removed on the view-only cloud copy. Claude's part: the control is hidden for non-owners on an
expired banner and on a clinic computer (requests live on the hosted service; contacts stay); the dialog closes from the
action instead of an effect (lint); the operator gets an email (`PLATFORM_CONTACT_EMAIL`, best effort after commit); a
decision stays on the banner for 14 days, then "Request more time" comes back. Audit codes `trial.extension.requested`,
`platform.trial.extension.approved/declined` are labelled. 266/266 tests (+3), typecheck, lint, build green.
Browser-checked on the local database (demo clinic put on a 3-day trial, then back to paying): request with a note,
banner "Request sent · awaiting review", console card with the note, "Grant 14 days", banner "17 days left · Extension
approved: +14 days", no console errors. French guide: new "Demander plus de temps" section (PDF not regenerated).

Session 62 (Claude): completed next step 5, **conversion funnel in the console**. Migration 0059 adds one
operator-only SECURITY DEFINER function, `platform_conversion_funnel(months, active_days)`, returning counts per
(month, source) and nothing else. Cohort = month a trial request arrived (Africa/Algiers), with its source ("unknown"
for requests sent before 0056); clinics created without a request are a "direct" cohort by creation month, excluding
clinics where a platform operator is a member. Active = staff audit events (not `auth.*`) on at least 3 different
Algiers days; paying = no longer on trial. `src/features/platform/funnel.ts` (pure: month list, totals, source order,
rates) + `getConversionFunnel`; `/platform` shows a "Conversion funnel" section (four totals with step rates, table by
month of request from the first month with a request, table by source with "direct" last). 271/271 tests (+3 unit,
+2 integration: request → clinic → 3-day activity vs 2 days + sign-ins → paid-from-start and converted-to-paid,
direct vs operator clinic, operator-only, window check), typecheck, lint, build green. Browser-checked on the local
database in English and Arabic (RTL tile spacing fixed during the check).

Session 63 (Codex): completed the inbound safe slice of next step 6, **two-way WhatsApp confirmations**. Migration 0060
adds tenant-RLS/no-delete `whatsapp_replies`, a handled-once guard and a system-only SECURITY DEFINER resolver that
matches the immutable reminder id or Meta context id plus the original recipient phone. With
`WHATSAPP_REMINDER_BUTTONS=on`, reminder templates carry Confirm/Cancel/Change quick replies. The signed webhook parses
buttons, free text and STOP/ARRET/ARRÊT/توقف, deduplicates Meta retries, applies only future booked/not-arrived
appointments, records an audited patient action, and honours opt-out. Change/free-text and every reply for a
clinic-computer-authoritative cabinet land in `/follow-ups/replies`; the global notification/menu counter remains until
reception marks it handled once. The cloud never mutates a clinic-homed cabinet. The architecture, Vercel Meta setup,
French guide and its visually verified 39-page PDF are updated. Verification: 276/276 tests (103 unit, 173 integration),
typecheck and full lint green; supported Webpack production build green and includes `/follow-ups/replies`. The standard
Turbopack build was retried in and outside the sandbox and hit the unchanged CSS helper-port `EPERM`. The staff-reply and
report-rate remainder was completed in session 64; live Meta activation remains an external prerequisite.

Session 64 (Codex): completed the software scope of next step 6, **two-way WhatsApp staff replies and response rates**.
Migration 0061 adds the tenant-RLS/no-delete `whatsapp_staff_messages` attempt ledger: destination and inbound context are
server-derived, content and identity are immutable, and only delivery status/provider metadata can advance. Cloud-hosted
clinics can send audited free-form text only inside the inbound message's exact 24-hour Meta window; a failed provider
call remains in the reception inbox for retry, while success closes it atomically. Clinic-computer-authoritative clinics
keep their offline safety boundary and get a manual `wa.me` handoff plus the existing handled action. Reports and XLSX
exports now use the latest sent reminder per appointment and latest actionable reply to show sent reminders, response,
confirmation, cancellation and change-request rates with an explicit basis. FR/EN/AR, architecture, the French guide and
its visually verified 39-page PDF are updated. Verification: 280/280 tests (104 unit, 176 integration), typecheck and full
lint green; supported Webpack production build green and includes `/follow-ups/replies`. Browser-checked `/reports` and
the WhatsApp reception inbox against the migrated local database. The standard Turbopack build was retried in and outside
the sandbox and hit the unchanged CSS helper-port `EPERM`. Live Meta activation remains external: approve the three-button
template, enable `WHATSAPP_REMINDER_BUTTONS=on`, set the provider credentials, then validate one real-number round trip.

Session 59 (Claude): completed next step 3, **acquisition source and referral codes**. Migration 0056: `trial_requests`
gains `source` (fixed list in `src/lib/clinic-acquisition.ts`: colleague, facebook, instagram, supplier, event, search,
visit, other), `source_detail` (kept for "other" only) and `referred_by_organization_id`; platform-only tables
`referral_codes` (one 8-character code per clinic, created on first visit of the referral page) and append-only
`referral_rewards` (at most one per referred clinic). Neither has an `organization_id` column (not synced, not in the
clinic's records) and `cabinet_app` has no direct access. Functions (v1 kept for rolling deploys):
`submit_trial_request_v2` (unknown codes are ignored, never an error), `clinic_referral_summary()` (current clinic only:
code plus counts, never which clinics), `platform_list_trial_requests_v2`, `platform_list_referrals`,
`platform_record_referral_reward` (trial clinic: days added to its trial, an expired trial reopens from today; paying
clinic: recorded as a renewal credit until the subscription item adds "paid until"). `/essai` asks "How did you hear about us?"
(required; "A colleague" preselected on a referral link) and carries `?ref=`. Settings → "Recommander le logiciel"
(owner, cloud only): link, copy, WhatsApp share, counts and days received. Console: source and "referred by" on requests;
on clinics "referred by" with a one-click reward ("Offrir 30 jours"), requests/clinics brought and credit owed; audited
`platform.referral.rewarded` in the referring clinic. Also fixed: the "Super administration" sidebar link was a Base UI
`Button` rendering a link (console error on every page); now `ButtonLink`. 260/260 tests (+3 referral integration),
typecheck, lint, build green. Browser-checked on the local database: referral page, `/essai?ref=` as a visitor (note +
preselected source), request in the console with source and referrer, trial clinic created from it, reward recorded as
a credit for the paying demo clinic, referrer card updated. The French user guide has a new "Source des demandes et
recommandations" section; its PDF copy (`docs/pdf/…`) was not regenerated.

Session 60 (Codex): added the user-requested **budget and partner-finance module** without misrepresenting a management
estimate as legal profit. `/finance` compares immutable monthly budget revisions with real net billed revenue,
collections, non-void expenses and practitioner shares, with the exact basis shown for every metric. Owners can version
a 100%-balanced partner structure, record an externally approved distributable amount with its decision reference, and
pay each frozen allocation in traceable partial payments; overpayment is blocked and a mistake creates one exact
negative reversal. Migration 0057 adds seven append-only tenant tables, deferred total constraints, cross-tenant/currency
guards, owner-only distribution permissions, accountant budget access, audit/change-log coverage and automatic offline
sync. The French guide and architecture now distinguish budget, management balance and legally distributable profit.
Integration coverage proves revisions, real-ledger comparison, 100% shares, rounding, partial payment/reversal,
permissions, immutability and cross-tenant denial. Verification: 263/263 tests, typecheck and full lint green; the Webpack
production build is green and includes `/finance`. The required standard Turbopack build was retried normally and outside
the sandbox; both reached the unchanged runner-only CSS helper-port `EPERM`.

## Requirement coverage map

Legend: ✅ implemented and verified · 🟡 implemented, awaiting validation · 🔌 integration-dependent · ⏳ planned · ⛔ out of scope (reason)

| Area (brief §) | Status | Notes |
| --- | --- | --- |
| Multi-tenant orgs, legal entity, branch (§2, §25) | ✅ | Multi-site module ✅: sites screen, current-site switcher, per-site agenda/chairs/hours/cash, report by site. Created at registration; clinic identity screen (legal name, NIF/NIS/RC/AI, address, contact, logo) ✅, issuer details frozen on issued documents. Multi-branch/multi-entity management UI ⏳ |
| Postgres RLS tenant isolation (§4A, §27) | ✅ | Integration tests: cross-tenant read/write denied, no-context = 0 rows |
| Roles & permission templates (§4) | ✅ | Permission-key templates, tenant custom role editor, owner-role protection and exact membership assignment |
| Staff auth: login, sessions, lockout, logout (§4, §27) | ✅ | Invite activation, account lockout, PostgreSQL per-IP throttles for staff/portal login and forgot-password, encrypted TOTP + recovery codes, MFA challenge, active session list/revocation. Password reset ✅ (admin link, optional email, server command for the owner) and change-own-password ✅. |
| Clinic onboarding (§25) | 🟡 | Self-service register creates clinic + catalog; dashboard setup checklist from real data ✅. Verification workflow ⏳ |
| Active clinic switching for multi-org staff (§4A) | ✅ | `/select-clinic`, membership re-checked per request |
| Audit trail (§4, §27) | ✅ | Append-only audit events per action + database change log on every clinic table (person, changed fields); `/settings/activity` viewer with filters and per-patient history ✅ |
| Network identity + consent schema (§4A) | ✅ | Assisted in-person verified linking, exact-scope requests, patient-only approval/revocation, immutable grants, guarded + logged shared reads and cross-tenant tests |
| Patient registration & directory (§6) | ✅ | Structured acquisition source + referring patient, numbering, Arabic names, approximate age, E.164 phones, emergency contact, duplicates (clinic-local), archive/restore, optimistic locking |
| Patient profile workspace (§7) | 🟡 | Header (identity, age, contacts, alert chips, Bill button), overview (real balance), details, alerts, clinical history, odontogram, treatment plans, finance tab (account, invoices, payments, deposit). |
| Clinical alerts separate from marketing (§7, §8) | ✅ | `patient_alerts`; versioned structured medical questionnaires, separate editor/approval permissions, clinician review and explicit alert promotion ✅ |
| Guardians / relationships (§6) | 🟡 | Table only; UI ⏳ |
| Service catalog with default prices & history (§11) | ✅ | 41 editable demo services (flagged, FR/EN/AR), append-only price history, reusable category/search picker with per-user favorites and recents |
| i18n FR/EN/AR + RTL (§2, §5) | ✅ | Key parity test; invoices, receipts, estimates and statements print in Arabic RTL or bilingual FR/AR ✅ |
| Responsive/mobile shell, PWA manifest (§5, §27) | 🟡 | Modern desktop sidebar, floating mobile bottom nav, FAB, sticky form actions, always-available FR/EN/AR FDI tooth-number guide, a permission-filtered global operational notification center, and live per-module task counters on desktop/mobile navigation. Service worker/offline policy ⏳ (no patient data offline by design) |
| Scheduler & booking (§9, §9A) | ✅ | Clinic public page `/c/[slug]` + QR poster ✅. Agenda: clinician day view (phone list), patient search, book/move (version-checked)/cancel/no-show/confirm, working hours + time off with explicit override, PostgreSQL EXCLUDE constraints prevent overlaps per clinician/chair/patient (concurrency-tested). Online booking: `/book/[token]` public page with real free slots (hours − booked − time off, min notice, horizon), pending requests only, secret status page; staff `/agenda/requests` edit a pending type/clinician/date/time/duration (version + availability checked), approve (duplicate-checked patient creation or existing pick, locked single approval, taken slot stays pending) / decline with patient-safe reason; link create/copy/deactivate; limits 3/phone/day, 10/IP/hour, honeypot; public org resolution only via SECURITY DEFINER functions. Settings at `/settings/agenda`: chairs (add/deactivate), appointment types (FR/EN/AR names, default duration, online-bookable, active), weekly working hours per clinician (two ranges/day, overlap-validated), time off (clinician or whole clinic; leave/holiday/blocked) that blocks staff + online booking and reports overlapping appointments. Week view (Sun–Sat). Drag-and-drop, recurring, curated offers, propose-alternative acceptance, SMS/WhatsApp notifications ⏳ 🔌 |
| Reception/queue (§10) | ✅ | Forward-only arrival → waiting → in treatment → completed workflow; name-based waiting room without issued tickets, live wait, reasoned priority, operational chair, call/recall, safe provider/site transfer and authenticated display without contact or clinical data |
| Visits & fast procedure entry "Ajouter un acte" (§14) | ✅ | Guided chairside cockpit (alerts, accepted work, odontogram, procedures, notes, consumables, files, sterilization and aftercare) plus completed encounter/procedure snapshots, FDI anatomy, controlled overrides and correction history |
| Treatment plans/estimates/consents (§12A, §13) | 🟡 | Treatment plans ✅: immutable versioned estimates with catalog/anatomy/price snapshots, exact-version proposal + acceptance/refusal, full revision history, and one-time accepted-item conversion to completed procedures. Printable estimate, portal view, payment schedules with per-installment receipts and reminders ✅. Consent capture/signatures ⏳. |
| Odontogram, perio chart, notes, signing (§12) | 🟡 | Permanent FDI chart ✅: append-only findings/surfaces, resolution/correction history and treatment links. Structured draft notes, review, signing, amendments and hash-chain integrity ✅. Primary visual chart and periodontal chart ⏳. |
| Images/documents, object storage (§12A, §15) | ✅ | Private filesystem or Vercel Blob storage, direct browser upload on Vercel, magic-byte type check, sha256, append-only metadata, before/after pairs and audited private views. DICOM viewer and annotations/measurements ⏳ |
| Invoices, payments, deposits, refunds, ledger (§16) | ✅ | Invoices from completed procedures (snapshots, billed once, draft/issue/void), per-entity yearly numbering (F-/AV-/R-), payments with idempotency key, partial/auto/over-payment, deposits + later application (no new receipt), credit notes (release excess allocations), refunds ≤ unapplied, payment reversal reopening balances. DB triggers enforce immutability and all allocation/refund/credit limits. Split billing of one procedure, line discounts UI, installments, third-party/family allocation ⏳ |
| Practitioner fees / honoraires | ✅ | Owner-only setup and visibility (doctor sees his own); per-doctor price list per service (own price, % or fixed; default % fallback), one-off line rule with reason, lab fee deducted when the service says so; append-only ledger frozen at invoice issue; share net of credit notes and collected share derived from payments; payouts with reversal and cash-day integration; closed months; older-line assignment; corrections; own-only view for dentists; XLSX/CSV. Statement per practitioner (PDF), payroll export ⏳ |
| Budget and partner finance | ✅ | `/finance`: immutable monthly budget revisions compared with real billed/collected/expense/honorarium ledgers; versioned 100% partner shares; externally approved distributable amount; frozen allocations; partial traceable payments and exact reversals. Explicitly a management tool, not a tax/legal profit calculation. |
| Cash close, expenses (§17) | ✅ | `/cash`: one session per day, opening float, expected cash derived from ledger (cash receipts − cash refunds − cash expenses − cash practitioner payouts ± transfers; card/transfer excluded), count + mandatory discrepancy reason, approval (`cash.close.approve`), print. Cash entries dated on a closed day are blocked (payments, refunds, expenses, movements). `/expenses`: categories, suppliers (auto-created), unpaid/paid/void with DB guards. Per-site drawers ✅ (multi-site). supplier balances, recurring expenses, attachments ⏳ |
| Dashboards & reports, daily/monthly grouped by invoice, print (§18, §19) | 🟡 | Acquisition report ✅ (sources, treated share, production, booking funnel, referrers). `/reports`: daily + monthly with §18 metric bases (production, invoiced sales, gross/net collections, unbilled), procedures grouped by invoice, invoice list, credit notes, payments by method, by service/provider, per-day breakdown; A4 print. CSV/Excel export, receivables aging, saved views, branch/provider filters ⏳ |
| Messaging/reminders (§20) | 🟡 | Automatic WhatsApp appointment reminders ✅ (module, Meta Cloud API, daily cron, delivery receipts). Two-way WhatsApp ✅: quick replies, confirm/cancel/change, STOP, immutable reception inbox and notifications, audited staff free-text replies inside Meta's 24-hour window, clinic-computer manual handoff, and response/confirmation/cancellation/change rates. Real Meta activation awaits the approved three-button template and operator credentials 🔌. Relances ✅: reminders, after-visit care + review requests, referral thanks, recalls, unfinished treatments, pending estimates and no-shows with ready FR/EN/AR messages, contact log, opt-out and editable templates. Automatic SMS sending ⏳ 🔌 |
| Patient portal (§21) | 🟡 | Visual treatment journey ✅ (clinician-chosen steps/photos/before-after, patient switch on/off, plan progress). Invite-only activation, separate patient accounts/sessions with lockout, consent inbox/history/revocation, linked-clinic appointments, accepted estimates, invoice/payment history, assisted single-use account recovery, and exact-clinic medical questionnaire completion ✅. Wider health-record views and online payment provider integration ⏳ |
| Lab, inventory, sterilization (§22, §23) | 🟡 | Inventory ✅: items, per-branch lots, immutable movement ledger, low/expiry alerts, FEFO usage, supplier purchase orders/receiving, barcode/QR camera and GS1 scan actions. Consumable recipes per procedure (confirm or auto), patient-to-lot recall with export, and explainable reorder suggestions ✅. Sterilization ✅: equipment/sets, immutable cycles and indicators, authorized release/fail/recall, Code 128 pouch labels, patient/procedure linkage and full trace. Lab ⏳ |
| Imports/FHIR/integrations (§26) | 🟡 | Patient list import (CSV/XLSX, mapping, preview, duplicates, history) ✅. Clinical/financial history import, FHIR and other integrations ⏳ 🔌 |
| Backups/restore exercise (§27, scenario 32) | 🟡 | Daily dump + clinical-files archive with sha256, `restore.sh` restores both. Timed restore exercise on a real clinic server ⏳ |
| Professional directory (user request, 2026-12-03) | ✅ | `/directory`: verified nurses, pharmacies, suppliers… of the clinic's wilaya (69, by code), widen to another wilaya or all Algeria, call/WhatsApp/email; staff proposals with status; operator verification, monthly fee, immutable payments and dated visibility, suspend/withdraw, history. Self-service sign-up/payment for professionals ⏳ |
| Shared clinical core (Specialty step 4) | ✅ | One encounter per visit appointment, opened by the first record taken in the visit cockpit; typed vitals with units, ranges, author, BMI and trends; problem list/diagnoses (primary/secondary/longitudinal, resolve/reopen); chronic follow-up programmes for medical clinics; all append-only events. ICD-10 catalogue ⏳ (source), encounter-level signature and specialty sections ⏳ |
| Platform operations console (§25) | ✅ | Metadata-only `/platform`: operator-gated clinic list, owner activation provisioning, automatic-trial control, immutable versioned plan/pricing catalogue, exact per-clinic assignment, enforced modules and patient/staff/site/booking-link limits, live usage counts and aggregate 0–5 trial activation progress. Platform role grants no tenant membership or patient/clinical access; SECURITY DEFINER functions expose only exact commercial metadata. Provider checkout, billing webhooks and subscription invoices ⏳ 🔌 |

## Product direction (user, 2026-11-19)

Priority: features that bring patients in and make the clinic easy to deal with. Inventory/purchasing is good enough for now
(no warehouse); do not extend it unless asked.

Distinctive product pillars to preserve in future work:

- **For practitioners — one visit cockpit:** alerts, odontogram, planned work, note, traceable consumables, images and the
  aftercare draft in one guided workflow, with clinician confirmation instead of opaque automation.
- **For patients — a visual treatment journey:** clinician-selected before/after images, treatment milestones, estimates,
  consent and aftercare in plain FR/EN/AR, shared only through explicit patient-controlled access.
- **For both — explainable prevention:** recalls and safety prompts show the exact rule/date/source that triggered them;
  the app never invents a diagnosis or hides a recommendation behind an unexplained score.
- **For families — delegated care:** guardian/family access with exact per-patient permissions, consolidated appointments
  and balances, while preserving each patient's confidentiality.

## Next steps (in order)

**Current focus (user, 2026-12-01): the Specialty platform track below comes before item 10.**

### Specialty platform track (design: docs/SPECIALTIES.md §I; full feature list: docs/MEDICAL-CATALOG.md)

1. [x] **Clinic specialties** (session 88, migration 0071): one or more per clinic, roles/price list/defaults per
   specialty, chosen at sign-up, trial form and console, operator change, dental tools hidden without dentistry.
2. [x] **Module system** (sessions 89–92, migrations 0072–0073): registry/manifest and independence tests; module
   permissions with service and database refusal; translations; core-rendered shell, patient and visit contributions;
   shared safety-alert declarations (no reader yet); resource vocabulary per specialty; dentistry moved under
   `src/specialties/dental/`.
3. [x] **Staff specialties** and navigation by specialty (session 93, migration 0074): invitation/member assignment,
   database subset enforcement, owner full scope, member-scoped module permissions and active-specialty switcher.
4. [x] **Encounter engine + vitals + problem list/diagnoses** (session 98, migrations 0077–0078): visit encounter per
   appointment, vitals, problem list/diagnoses, chronic follow-up. Still open and tracked here: ICD-10 codes once the user
   provides the source; encounter-level signature/co-signer and specialty-declared sections with step 8; attach
   procedures recorded from the visit to the visit encounter.
Order confirmed by the user on 2026-12-04 (docs/MEDICAL-CATALOG.md §6): nothing waits for an official source; each
source plugs in when the user provides it.

5. [x] **Certificates, letters and the printing engine** with verification QR code (session 100, migration 0079):
   clinic templates with placeholders, numbered register, immutable once issued, FR/AR/EN print, public verification
   page. Still open: official models (CNAS sick leave, prenuptial, driving licence, death, maternity, MDO) when provided;
   doctor registration number on the printout once its format is known; "duplicata" mark on reprints; templates per
   specialty.
6. [x] **Prescriptions** (session 101, migration 0080): free-text lines with structured dosage, 11 kinds, favourites
   per practitioner, renewals, cancellation, notices from recorded allergies/pregnancy/age, A5/A4 FR/AR/EN print with
   verification QR. Still open: the official medicine list (DCI, brand, reimbursable flag) when provided; interactions
   and eGFR notices (licensed database, lab values); registration number and signature image; portal/WhatsApp copy;
   weight-based dosing helper for children. Browser pass done (session 103). Use the `web-localdb` preview for local
   checks (the `web` one points at a database that is behind, see session 102).
6b. [x] **Services by specialty** (sessions 102/104, migration 0081): starter list per specialty, strictly scoped
   pickers and server mutations, compatible general-medicine inheritance for physician specialties, tooth/surface
   pricing only for dental services, categories with a specialty, "add starter lists". Still open: NGAP act codes and
   CNAS tariffs when the user provides the source.
7. [x] **Structured history, allergies, current medications, insurance/Chifa fields** (session 105, migration 0082):
   append-only allergies, history (medical, surgical, family, implants), profile (blood group, lifestyle, occupation,
   social, obstetric), current treatments from prescriptions and other doctors, insurance cover; allergies feed the
   header, visit and prescription notices. Still open from §1.1: patient photo, printable one-page summary, timeline;
   official insured/Chifa number formats when provided.
8. [x] **Orders/results, referrals and the correspondent directory** (session 106, migrations 0083–0084): private
   correspondent directory, outgoing/incoming/internal referrals with steps and letters, order details on biology and
   imaging prescriptions, structured results with versions, reading and patient informed, curves, `/results` worklist.
   Still open: panels defined by the clinic, partner laboratory import (HL7/PDF) when a partner exists, results inside
   the visit cockpit, CNAS forms when the official models are provided.
9. [x] **Vaccination** (session 107, migration 0085: dose record, next doses, card, reminders) and **visit closing
   with co-signature** (session 107, migration 0086; catalogue §1.3, §1.8). Still open for vaccination: the national
   calendar (due doses computed from it), the adverse-event report form and the cold-chain log when their models are
   provided. Still open for closing: an encounter summary printed or sent to the patient, billing the visit in one step.
**Order changed by the user on 2026-12-27: "i need all specialities done for each and finish dentistry first".**
**Then on 2026-12-28: "continue other specialities"** — work moved to the specialty items from 10 on; D4–D7 stay open
and are taken up again when the user asks.
Finish every dentistry module (catalogue §3.1) first, then build every specialty module completely, one per item, each
end to end (data, services, UI, strings, tests, browser pass). Items waiting for an official source build everything
else and mark the source 📄.

D1. [x] **Primary and mixed dentition chart** (session 108, migration 0087) (§3.1): FDI 51–85 on the odontogram, permanent / mixed / primary view
   per patient (default from age, the clinician switches), findings and treatment plans on primary teeth, exfoliation
   and eruption recorded as findings.
D2. [x] **Periodontal chart** (session 108, migration 0088) (§3.1): six sites per tooth, probing depth, recession (clinical attachment computed),
   bleeding, plaque, suppuration, mobility, furcation; immutable signed charts; comparison between two charts;
   print and patient copy.
D3. [x] **Endodontic chart** (session 108, migration 0089) (§3.1): per tooth canals, working lengths with reference point, master apical file,
   irrigation and obturation materials, sessions; linked to procedures.
D4. [ ] **Implant registry and prosthetic components** (§3.1): brand, reference, lot, diameter, length, insertion
   torque, date, bone graft, healing; abutment and crown components; implant card for the patient; follow-up recall.
D5. [ ] **Prosthesis laboratory cases** (§3.1): lab directory, case order (teeth, work type, shade, material), due
   date, try-in steps, status, cost against the patient's invoice; overdue list.
D6. [ ] **Orthodontics** (§3.1): records (photos, cephalometric uploads), diagnosis summary, appliance, monthly
   adjustments, aligner series, retention phase and recall; treatment-length estimate and staged payment plan.
D7. [ ] **Dental documents through the core** (§3.1): dental prescription favourites and certificate templates
   (post-extraction, dental aptitude), dental note templates per procedure. CBCT viewer waits for the storage decision.

10. [ ] **General medicine module** (catalogue §2, first medical specialty), in slices:
   - 10A. [x] **Module, scheduled checks on chronic plans, medical starter questionnaire** (session 109, migration 0090).
   - 10B. [x] **Home and treatment logs**: home blood-pressure log, INR log with target range and next INR date,
     clinician targets per plan with last values against them (session 110, migration 0091). eGFR trend and CKD stage
     still wait for a formula source 📄.
   - 10C. [x] **GP dashboard** (§2): today's patients, results to review, unsigned notes and consultations (closing a
     past one from the dashboard), checks and INR due, vaccine reminders, documents issued this month, frequent
     diagnoses (session 111, no migration). A "whole clinic" switch for practitioners is not built (the worklists have it).
   - 10D1. [x] **Visit and clinical templates** (§2): note templates by specialty edited in Settings, general medicine
     visit types and common complaints as headings (session 112, migration 0092).
   - 10D2. [x] **Scores and logs**: McIsaac score (formula and source shown, kept with the visit), asthma/COPD
     exacerbation log, teeth field only in dentistry (session 113, migration 0093). The asthma control questionnaire
     waits for a licence that allows it 📄.
   - 10D3. [x] **Diabetes education and Ramadan fasting plan**: education sessions (topics, date) and a fasting plan per
     Ramadan (risk category chosen by the practitioner with the reference they used, advice, treatment changes,
     monitoring, when to break the fast) (session 114, migration 0094). An official risk score waits for a source 📄;
     a printed plan for the patient is not built.
   - 10E1. [x] **Screening history and medication review** (§2): last date and result of each screening as reported,
     current-treatment count with a review log and next date, polypharmacy note with its source (session 115,
     migration 0095).
   - 10E2. [ ] **Elderly falls and autonomy** (§2): falls log (date, place, injury, circumstances) and a licence-free
     autonomy scale (Katz ADL is a candidate: check its licence before building; the Barthel index needs permission for
     commercial use).
   - 10E3. 📄 Waiting for the user's sources: attending-doctor status, adult vaccination schedule, screening reminders,
     cardiovascular risk score.
11. [ ] **Paediatrics** (§3.2).
12. [ ] **Gynaecology and obstetrics** (§3.3).
13. [ ] **Cardiology** (§3.4).
14. [ ] **Dermatology, medical and aesthetic** (§3.5).
15. [ ] **Ophthalmology** (§3.6).
16. [ ] **ENT** (§3.7).
17. [ ] **Endocrinology and diabetology** (§3.8).
18. [ ] **Physiotherapy and rehabilitation** (§3.9).
19. [ ] **Psychiatry and psychology** (§3.10).
20. [ ] **Medical laboratory** (§3.12).
21. [ ] **Radiology and medical imaging** (§3.11), after the imaging storage decision.
22. [ ] **Second-wave specialties** (§3.13), one item each when started: rheumatology, pneumology, gastroenterology,
   urology, nephrology and dialysis, neurology, orthopaedics, general and day surgery, anaesthesia, internal medicine,
   oncology and haematology, infectious diseases, allergology, geriatrics, vascular medicine, aesthetic and plastic
   surgery, occupational medicine, sports medicine, nutrition, speech therapy, psychomotricity, midwifery, home
   nursing, urgent care.
23. [ ] **Polyclinic** (§4): several specialties in one clinic, shared file, internal referrals between departments.

Open questions for the user (do not guess): medical brand/domain, price per specialty module, official sources (medicine
nomenclature, ICD-10 FR/AR labels, national vaccination calendar, NGAP), imaging storage, doctor registration number format.

### Commercial track

Commercial completion order confirmed by the user on 2026-11-28 (items 6–7, two-way WhatsApp and the cancellation
waitlist, added by the user the same day after step 5). Each `continue` takes the first unchecked item and
finishes one safe, testable vertical slice end to end; an item stays unchecked until every remaining deliverable listed
for it is complete.

1. [x] **Waiting-room queue enhancement.** Forward-only visit states, live elapsed wait, mandatory-reason priority,
   operational chair assignment, call/recall by patient name, safe provider/site transfer and an authenticated name-based
   waiting-room display are implemented and integration-tested. The clinic does not issue tickets.
2. [x] **Trial getting-started checklist.** Each trial clinic now has a real-data checklist for prices reviewed, staff
   invited, first appointment, first issued invoice and patients imported. `/platform` shows the 0–5 activation score and
   missing steps through aggregate booleans only, without patient content.
3. [x] **Acquisition source and referral codes.** "How did you hear about us?" on `/essai`, one referral link per clinic
   (Settings → Recommander le logiciel), who-brought-whom in the console and a one-click audited reward (30 days on a
   trial, or a renewal credit for a paying clinic) are implemented and integration-tested (session 59).
4. [x] **"Request more time" from the trial banner.** The owner asks from the banner (also once the trial is over) with an
   optional note; the request lands in the console inbox next to trial requests and emails the operator; one click grants
   14 days or declines, atomically and audited (sessions 60–61).
5. [x] **Conversion funnel in the console.** Per month of request and per source: trial requests → clinics created →
   active (staff work on 3 different days, sign-ins excluded) → paying; clinics created without a request shown as
   "direct"; counts only (session 62).
6. [x] **Two-way WhatsApp confirmations.** Automatic reminders and delivery statuses; optional approved template buttons
   (Confirm / Cancel / Change); signed webhook matching by immutable reminder/context id plus phone; idempotent,
   forward-only audited confirm/cancel/change; STOP opt-out; immutable change/free-text reception inbox and notification
   count; audited staff answers inside Meta's 24-hour window; clinic-computer-safe manual handoff; and report/export rates
   for responses, confirmations, cancellations and change requests are implemented and tested (sessions 63–64).
   **External activation prerequisite:** the user must get the three-button template approved by Meta; the operator then
   enables `WHATSAPP_REMINDER_BUTTONS=on`, sets the provider credentials and validates one real-number round trip.
7. [x] **Cancellation waitlist.** Patients waiting for an earlier slot, with preferred provider, site, days, time
   windows, duration and priority. When a slot frees up (cancellation, no-show, move, WhatsApp "Cancel"), reception sees
   the matching patients; an offer goes by WhatsApp or SMS link with a single-use, expiring booking link, first to accept
   gets the slot (existing overlap constraints decide races), others are told it is taken. Audited; waitlist size, offers
   and slots refilled in reports.
8. [x] **Public home page.** Features that exist today (no invented claims), a translated privacy-safe product preview
   of the demo agenda and patient record, FAQ, FR/AR/EN and link to `/essai`; replaces landing directly on the login form.
9. [x] **Patient forms and digital consent.** Versioned medical questionnaires and explicit inter-clinic sharing remain;
   reusable multilingual admission/clinical/consent templates now add assignment and completion tracking, immutable
   patient/staff/witness signatures, linked correction and withdrawal events, signed print/PDF output and structured
   evidence/audit export.
10. [ ] **Treatment financing.** Existing: accepted estimates, internal installment schedules, deposits and installment
    receipts/reminders, financing options compared side by side within clinic rules (minimum deposit, longest duration;
    enforced server-side; session 81), plus an immutable FR/AR/bilingual financing agreement with signer, representative,
    optional witness, frozen schedule, evidence hash and printable patient copy (session 82), plus plan status, days late,
    overdue notification and append-only payment promises in Relances (session 83), plus the exact patient-portal financing
    register, patient-authenticated agreement copy and explicit no-checkout/provider safety boundary (session 84).
    Remaining: financing fees only once local rules are validated, and an adapter for external lenders without inventing
    an approval or exposing clinical data.
11. [ ] **Profitability analytics.** Existing: monthly budget versus real net invoices, collections, expenses and
    honoraria, plus an explicitly non-accounting management balance; approved partner distributions are a separate
    immutable workflow. Remaining: contribution-margin reporting from invoice, collection, honorarium, laboratory and
    consumed-stock costs; show the exact basis and period for each metric; compare service, practitioner, chair and site
    without mixing currencies or presenting estimates as accounting profit.
12. [ ] **Clinical Pro completion.** Existing: permanent-FDI findings/history, signed clinical notes, private images/files,
    before/after pairs and DICOM upload. Remaining: primary visual odontogram, periodontal chart, prescriptions with
    immutable issuance/corrections, image annotations and measurements, and a secure DICOM viewer.
13. [ ] **Operations completion.** Existing: inventory, FEFO lots, purchase orders/receiving, suppliers, reorder suggestions,
    sterilization cycles and traceability. Remaining: reorder suggestion → order workflow, returns and supplier balances,
    laboratory cases with due dates/status/cost/attachments, and equipment maintenance schedules, incidents and service log.
14. [ ] **Patient Experience completion.** Existing: portal, medical questionnaire, automatic WhatsApp reminders, manual
    follow-ups and visual treatment journey. Remaining: guardian/family access with exact per-patient scopes, consolidated
    family appointments/balances without record leakage, aftercare journey items and journey links in follow-ups, and
    patient notification preferences/history plus evidence-backed marketing consent and opted-in campaign lists.
15. [ ] **Enterprise completion.** Existing: multiple operational sites, custom permissions, immutable activity/change logs
    and clinic switching. Remaining: multiple legal entities/branches, scoped enterprise roles, audit export, documented
    versioned API with service credentials/webhooks, and consolidated analytics that preserve tenant, site, entity and
    currency boundaries.
16. [ ] **SaaS subscription control.** Existing: operator-only clinic provisioning, enforced module entitlements, trial
    requests, operator-controlled automatic 30-day acceptance with immediate owner activation, trial periods/extension/
    paid conversion, expiry read-only mode and metadata-only usage counts. First slice done (session 80, migration
    0067): dated paid periods, 15/3-day renewal banner, manually recorded payments (CCP, BaridiMob, transfer, cash),
    read-only when not renewed, suspend/revoke/reactivate with a reason, append-only payment and decision history.
    Second slice done (session 85, migration 0070): immutable versioned plan/pricing catalogue, exact plan assignment,
    and database-enforced per-clinic limits for patients, active staff, active sites and active booking links with live
    aggregate usage in the console. Remaining: provider checkout/customer portal, idempotent signed
    billing webhooks, subscription invoices/receipts for the clinic, dunning and commercial reporting.
17. [ ] **Core commercial hardening.** Patients, agenda, reception, invoices, payments and reports are implemented.
    Complete production onboarding, empty/demo-state separation, accessibility and cross-device E2E coverage, performance
    budgets, observability/alerts, backup/restore drills, migration/rollback rehearsal, data export/retention controls and
    locally reviewed invoice/legal configuration before general sale.
    Includes a demo clinic for in-person visits: fictitious patients from `scripts/seed.ts` only, with an operator
    "reset" so every demo starts clean.
18. [x] **Professional directory** (user request to Codex, finished by Claude in session 95, migration 0076): see the
    session 95 note. Possible follow-ups, only if the user asks: a public sign-up page for professionals, online payment,
    and a reminder to the operator before a member's period ends.

Not doable in code (user/accountant): validate the mandatory invoice mentions and retention rules with an Algerian
accountant; run a timed restore exercise on the real clinic server.

Later / on hold: inventory follow-ups (pending consumptions on the patient screen; reorder suggestion → pre-filled order
form), treatment consent capture (§12A), lab cases (§22).

## Known gaps / decisions to revisit

- `organizations.enabled_modules` and `trial_ends_at` are changed only by the operator functions, but the protection is in
  the application (staff code never writes them); a database trigger refusing other writers would add defence in depth.

- Clinical notes: links to specific performed procedures/odontogram findings are by tooth number and date only; a note-template editor UI and per-encounter auto-note are not built yet.

- Role names for custom roles are stored as entered; system roles are translated via `messages.*.roles`.
- `next dev` must be started with an explicit `--port` if 3000 is busy (see `.claude/launch.json`).
- Legal/regulatory items (invoice mentions, tax, retention, data hosting) are configurable placeholders pending local professional validation (§2, §25).
