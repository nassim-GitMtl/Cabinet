import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { HeartPulseIcon, HistoryIcon, StethoscopeIcon } from "lucide-react";
import { ArrowLeftIcon, CalendarIcon, ClipboardSignatureIcon, FileTextIcon, InfoIcon, MailIcon, PencilIcon, PhoneIcon, PlusIcon, ShieldAlertIcon, ShieldCheckIcon, TriangleAlertIcon } from "lucide-react";
import { ForbiddenState } from "@/components/app/page-header";
import { ButtonLink } from "@/components/button-link";
import { Badge } from "@/components/ui/badge";
import { AlertsPanel } from "@/features/patients/components/alerts-panel";
import { ArchiveButton } from "@/features/patients/components/archive-button";
import { PatientTabs, type PatientTab } from "@/features/patients/components/patient-tabs";
import { patientAge, patientArabicName, patientDisplayName } from "@/features/patients/display";
import { getPatient } from "@/features/patients/server";
import { PatientFinance } from "@/features/billing/components/patient-finance";
import { pageFormat } from "@/features/billing/page-format";
import { getPatientAccount } from "@/features/billing/server";
import { ClinicalProcedures } from "@/features/procedures/components/clinical-procedures";
import { listPerformedProcedures } from "@/features/procedures/server";
import { listPatientAppointments } from "@/features/agenda/server";
import { TreatmentPlansPanel } from "@/features/treatment-plans/components/treatment-plans-panel";
import { listTreatmentPlans } from "@/features/treatment-plans/server";
import { ConsentPanel } from "@/features/consent/components/consent-panel";
import { getConsentOverview } from "@/features/consent/server";
import { NotesSection } from "@/features/notes/components/notes-section";
import { listNotes, listNoteTemplates } from "@/features/notes/server";
import { getAgendaSetup } from "@/features/agenda/server";
import { HealthPanel } from "@/features/health/components/health-panel";
import { healthStatus } from "@/features/health/server";
import { JourneyPanel } from "@/features/journey/components/journey-panel";
import { getPatientJourney } from "@/features/journey/server";
import { ClinicalFilesPanel } from "@/features/clinical-files/components/clinical-files-panel";
import { clinicalFilesUseDirectUpload, listClinicalFiles } from "@/features/clinical-files/server";
import { ClinicalCorePanel } from "@/features/clinical-core/components/clinical-core-panel";
import { practisesMedicine } from "@/features/clinical-core/model";
import { getClinicalCore } from "@/features/clinical-core/server";
import { CoverageView } from "@/features/medical-record/components/coverage-view";
import { MedicalRecordPanel } from "@/features/medical-record/components/medical-record-panel";
import { VaccinationPanel } from "@/features/vaccination/components/vaccination-panel";
import { allergyAlertLevel } from "@/features/medical-record/model";
import { listCoverages } from "@/features/medical-record/server";
import { MedicalDocumentsPanel } from "@/features/medical-documents/components/medical-documents-panel";
import { PrescriptionsPanel } from "@/features/prescriptions/components/prescriptions-panel";
import { ReferralsPanel } from "@/features/correspondence/components/referrals-panel";
import { DiagnosticsPanel } from "@/features/diagnostics/components/diagnostics-panel";
import { formatDateOnly, formatDateTime, todayInZone } from "@/lib/dates";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { can, requireClinicContext } from "@/server/auth/context";
import { patientSpecialtyExtensions } from "@/specialties/server-registry";
import { withTitle } from "@/lib/person-name";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("patients"))("title") };
}

const TABS = ["overview", "details", "health", "clinical", "results", "documents", "treatments", "journey", "finance"] as const;

function Info({ label, value, dir }: { label: string; value: React.ReactNode; dir?: "ltr" | "rtl" }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm" dir={dir}>
        {value || <span className="text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}

export default async function PatientPage({ params, searchParams }: PageProps<"/patients/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireClinicContext();
  const t = await getTranslations();
  if (!can(ctx, "patient.read")) return <ForbiddenState message={t("errors.forbiddenPage")} />;
  const data = await getPatient(ctx, id);
  if (!data) notFound();
  const { patient: p, alerts, allergies, provider, referrer, referredCount } = data;
  const tabAllowed = (x: (typeof TABS)[number]) =>
    x === "clinical" || x === "health" || x === "results" ? can(ctx, "clinical.read") : x === "documents" ? can(ctx, "clinical.images.read") : x === "treatments" ? can(ctx, "treatment_plan.read") : x === "journey" ? can(ctx, "patient.journey.manage") : x === "finance" ? can(ctx, "invoice.read") : true;
  const tab = TABS.find((x) => x === sp.tab && tabAllowed(x)) ?? "overview";
  const health = await healthStatus(ctx, id);
  const age = patientAge(p, ctx.organization.timezone);
  const arabic = patientArabicName(p);
  const country = ctx.organization.countryCode;
  const criticalCount = alerts.filter((a) => a.severity === "critical").length + allergies.filter((a) => allergyAlertLevel(a.severity) === "critical").length;
  const procedures = tab === "clinical" ? await listPerformedProcedures(ctx, p.id) : [];
  const notes = tab === "clinical" ? await listNotes(ctx, p.id) : [];
  const noteTemplates = tab === "clinical" && can(ctx, "clinical.write") ? await listNoteTemplates(ctx) : [];
  const noteProviders = tab === "clinical" && can(ctx, "clinical.write") ? (await getAgendaSetup(ctx)).providers : [];
  const clinicalCore = tab === "clinical" ? await getClinicalCore(ctx, p.id) : null;
  const clinicalFiles = tab === "documents" ? await listClinicalFiles(ctx, p.id) : null;
  const coverages = tab === "details" ? await listCoverages(ctx, p.id) : null;
  const journey = tab === "journey" ? await getPatientJourney(ctx, p.id) : null;
  const account = tab === "overview" && can(ctx, "invoice.read") ? await getPatientAccount(ctx, p.id) : null;
  const patientAppointments = tab === "overview" && can(ctx, "appointment.read") ? await listPatientAppointments(ctx, p.id) : null;
  const treatmentPlans = (tab === "overview" || tab === "treatments") && can(ctx, "treatment_plan.read") ? await listTreatmentPlans(ctx, p.id) : [];
  const consentOverview = can(ctx, "shared_profile.request") ? await getConsentOverview(ctx, p.id) : null;
  const nextAppointment = patientAppointments?.upcoming[0] ?? null;
  const fmt = account || treatmentPlans.length ? await pageFormat(ctx) : null;
  const today = todayInZone(ctx.organization.timezone);
  const specialtyExtensions = tab === "clinical" ? await patientSpecialtyExtensions(ctx, p.id, {
    canWrite: can(ctx, "clinical.write") && p.status !== "archived" && p.status !== "deceased",
    today,
  }) : [];
  const coverageRow = (c: NonNullable<typeof coverages>["active"][number]) => ({
    coverageId: c.coverageId, payer: c.payer, payerName: c.payerName, insuredNumber: c.insuredNumber, chifaCardNumber: c.chifaCardNumber,
    holder: c.holder, insuredName: c.insuredName, beneficiaryRelation: c.beneficiaryRelation, fullCoverage: c.fullCoverage,
    fullCoverageUntil: c.fullCoverageUntil, validUntil: c.validUntil, note: c.note, statusReason: c.statusReason,
    recordedLabel: formatDateTime(c.recordedAt, ctx.organization.timezone), author: c.authorName,
  });
  const overviewCards = (
    [
      { label: "patients.overview.nextAppointment", module: "agenda", show: patientAppointments !== null },
      { label: "patients.overview.outstanding", module: "treatments", show: can(ctx, "treatment_plan.read") },
      { label: "patients.overview.balance", module: "billing", show: account !== null },
    ] as const
  ).filter((card) => card.show);

  return (
    <>
      <Link href="/patients" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />
        {t("patients.title")}
      </Link>

      {/* Persistent identity header */}
      <header className={cn("mb-6 border-b pb-6", criticalCount > 0 && "border-destructive/40")}>
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border bg-muted text-base font-medium sm:size-14">
            <span aria-hidden dir="ltr">{p.firstName.slice(0, 1).toUpperCase()}{p.lastName.slice(0, 1).toUpperCase()}</span>
            <span className="sr-only">{patientDisplayName(p)}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-medium sm:text-3xl"><bdi>{patientDisplayName(p)}</bdi></h1>
              {p.status !== "active" ? <Badge variant="secondary">{t(`patients.status.${p.status}`)}</Badge> : null}
            </div>
            {arabic ? <p className="text-base"><bdi lang="ar">{arabic}</bdi></p> : null}
            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground tabular-nums">
              <bdi dir="ltr">{p.patientNumber}</bdi>
              {age ? <><span aria-hidden>·</span><span>{t(age.approximate ? "patients.ageApprox" : "patients.age", { age: age.age })}</span></> : null}
              {p.birthDate ? <><span aria-hidden>·</span><bdi dir="ltr">{formatDateOnly(p.birthDate)}</bdi></> : null}
              {provider ? <><span aria-hidden>·</span><bdi>{withTitle(provider.title, provider.displayName)}</bdi></> : null}
            </p>
            {p.phone || p.email ? <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {p.phone ? (
                <a href={`tel:${p.phone}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground" dir="ltr">
                  <PhoneIcon className="size-4" aria-hidden />
                  {formatPhone(p.phone, country)}
                </a>
              ) : null}
              {p.email ? (
                <a href={`mailto:${p.email}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
                  <MailIcon className="size-4" aria-hidden />
                  <bdi dir="ltr">{p.email}</bdi>
                </a>
              ) : null}
            </div> : null}
          </div>
        </div>

        <div className="mt-5 flex gap-2 overflow-x-auto border-t pt-4 [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden">
          {can(ctx, "clinical.read") ? (
            <ButtonLink href={`/patients/${p.id}/visit`} size="sm">
              <StethoscopeIcon aria-hidden />
              {t("visitCockpit.open")}
            </ButtonLink>
          ) : null}
          {can(ctx, "clinical.write") && can(ctx, "catalog.read") && p.status !== "archived" && p.status !== "deceased" ? (
            <ButtonLink href={`/patients/${p.id}/procedures/new`} variant="outline" size="sm">
              <PlusIcon aria-hidden />
              {t("procedures.add")}
            </ButtonLink>
          ) : null}
          {can(ctx, "clinical.read") ? (
            <ButtonLink href={`/patients/${p.id}/forms`} variant="outline" size="sm">
              <ClipboardSignatureIcon aria-hidden />
              {t("forms.patient.shortTitle")}
            </ButtonLink>
          ) : null}
          {can(ctx, "invoice.create") ? (
            <ButtonLink href={`/patients/${p.id}/billing/new`} variant="outline" size="sm">
              <FileTextIcon aria-hidden />
              {t("billing.bill")}
            </ButtonLink>
          ) : null}
          {can(ctx, "patient.update") ? (
            <ButtonLink href={`/patients/${p.id}/edit`} variant="ghost" size="sm">
              <PencilIcon aria-hidden />
              {t("common.edit")}
            </ButtonLink>
          ) : null}
          {can(ctx, "sterilization.manage") ? (
            <ButtonLink href={`/patients/${p.id}/sterilization`} variant="ghost" size="sm">
              <ShieldCheckIcon aria-hidden />
              {t("sterilization.patient.shortTitle")}
            </ButtonLink>
          ) : null}
          {can(ctx, "audit.read") ? (
            <ButtonLink href={`/settings/activity?patient=${p.id}&from=${p.createdAt.toISOString().slice(0, 10)}`} variant="ghost" size="sm">
              <HistoryIcon aria-hidden />
              {t("activity.patientHistory")}
            </ButtonLink>
          ) : null}
          {can(ctx, "patient.archive") ? <ArchiveButton patientId={p.id} archived={p.status === "archived"} compact /> : null}
        </div>

        {health === "none" || health === "pending_review" || alerts.length > 0 || allergies.length > 0 ? <div className="mt-4 space-y-2 border-t pt-4">
          {health === "none" || health === "pending_review" ? (
            <Link href={`/patients/${p.id}?tab=health`} className="flex items-center gap-2 text-sm font-medium text-warning-foreground hover:underline">
              <HeartPulseIcon className="size-4" aria-hidden />
              {t(health === "none" ? "health.headerNone" : "health.headerPending")}
            </Link>
          ) : null}
          {alerts.length > 0 || allergies.length > 0 ? (
            <ul aria-label={t("patients.alerts")} className="flex flex-wrap gap-x-5 gap-y-2">
              {[...allergies].sort((a, b) => Number(allergyAlertLevel(b.severity) === "critical") - Number(allergyAlertLevel(a.severity) === "critical")).map((a) => {
                const level = allergyAlertLevel(a.severity);
                const Icon = level === "critical" ? ShieldAlertIcon : TriangleAlertIcon;
                return (
                  <li key={`allergy-${a.id}`} className={cn("inline-flex items-center gap-1.5 text-sm font-medium", level === "critical" ? "text-destructive" : "text-warning-foreground")}>
                    <Icon className="size-4" aria-hidden />
                    <span className="sr-only">{t(`patients.severity.${level}`)}: </span>
                    <span>{t(a.allergyType === "intolerance" ? "medicalRecord.allergies.headerIntolerance" : "medicalRecord.allergies.headerAllergy", { substance: a.substance })}</span>
                  </li>
                );
              })}
              {alerts.map((a) => {
                const Icon = a.severity === "critical" ? ShieldAlertIcon : a.severity === "warning" ? TriangleAlertIcon : InfoIcon;
                return (
                  <li
                    key={a.id}
                    className={cn(
                      "inline-flex items-center gap-1.5 text-sm font-medium",
                      a.severity === "critical" && "text-destructive",
                      a.severity === "warning" && "text-warning-foreground",
                      a.severity === "info" && "text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                    <span className="sr-only">{t(`patients.severity.${a.severity}`)}: </span>
                    <bdi>{a.label}</bdi>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div> : null}
      </header>

      <PatientTabs patientId={p.id} active={tab} allowed={TABS.filter(tabAllowed) as PatientTab[]} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          {tab === "overview" ? (
            <section aria-label={t("patients.tabs.overview")} className="overflow-hidden rounded-xl border bg-card">
              <div className={cn("grid", overviewCards.length === 1 ? "sm:grid-cols-1" : overviewCards.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
                {overviewCards.map((card, index) => (
                <div key={card.label} className={cn("min-w-0 p-4 sm:p-5", index > 0 && "border-t sm:border-t-0 sm:border-s")}>
                  <p className="text-xs text-muted-foreground sm:text-sm">{t(card.label)}</p>
                  {card.module === "agenda" ? (nextAppointment ? (
                    <Link
                      href={`/agenda?date=${todayInZone(ctx.organization.timezone, nextAppointment.startsAt)}`}
                      className="mt-2 block hover:underline"
                    >
                      <span className="block text-lg font-medium tabular-nums">
                        {formatDateTime(nextAppointment.startsAt, ctx.organization.timezone)}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        <bdi>{withTitle(nextAppointment.providerTitle, nextAppointment.providerName)}</bdi>
                      </span>
                    </Link>
                  ) : (
                    <>
                      <p className="mt-2 text-sm">{t("patients.overview.noAppointment")}</p>
                      {can(ctx, "appointment.manage") && p.status !== "archived" ? (
                        <ButtonLink href={`/agenda?patient=${p.id}`} variant="outline" size="sm" className="mt-2">
                          <CalendarIcon aria-hidden />{t("patients.overview.book")}
                        </ButtonLink>
                      ) : null}
                    </>
                  )) : card.module === "billing" && account && fmt ? (
                    <Link href={`/patients/${p.id}?tab=finance`} className="mt-2 block hover:underline">
                      <span className="block text-2xl font-medium tabular-nums">
                        {fmt.money(account.outstandingMinor, ctx.organization.defaultCurrency)}
                      </span>
                      {account.unappliedMinor > 0 ? (
                        <span className="block text-xs text-success tabular-nums">
                          {t("billing.unappliedShort")} {fmt.money(account.unappliedMinor, ctx.organization.defaultCurrency)}
                        </span>
                      ) : null}
                    </Link>
                  ) : (
                    <Link href={`/patients/${p.id}?tab=treatments`} className="mt-2 block hover:underline">
                      <span className="block text-lg font-medium tabular-nums">
                        {t("treatmentPlans.activeCount", { count: treatmentPlans.filter((plan) => !["completed", "cancelled"].includes(plan.status)).length })}
                      </span>
                    </Link>
                  )}
                </div>
                ))}
              </div>
            </section>
          ) : tab === "details" ? (
            <div className="space-y-4">
              <section className="rounded-xl border bg-card p-4 sm:p-5">
                <h2 className="mb-3 text-sm font-semibold">{t("patients.sections.contact")}</h2>
                <dl className="grid gap-4 sm:grid-cols-2">
                  <Info label={t("patients.fields.phone")} value={formatPhone(p.phone, country)} dir="ltr" />
                  <Info label={t("patients.fields.phoneAlt")} value={formatPhone(p.phoneAlt, country)} dir="ltr" />
                  <Info label={t("patients.fields.email")} value={p.email} />
                  <Info label={t("patients.fields.address")} value={[p.addressLine, p.city, p.region].filter(Boolean).join(", ")} />
                  <Info label={t("patients.fields.preferredLocale")} value={t(`patients.locales.${p.preferredLocale as "fr"}`)} />
                  <Info label={t("patients.fields.sex")} value={p.sex ? t(`patients.sex.${p.sex}`) : null} />
                </dl>
              </section>
              {coverages ? (
                <CoverageView
                  patientId={p.id}
                  canWrite={can(ctx, "patient.update") && p.status !== "archived" && p.status !== "deceased"}
                  today={today}
                  active={coverages.active.map(coverageRow)}
                  ended={coverages.ended.map(coverageRow)}
                />
              ) : null}
              <section className="rounded-xl border bg-card p-4 sm:p-5">
                <h2 className="mb-3 text-sm font-semibold">{t("patients.sections.emergency")}</h2>
                <dl className="grid gap-4 sm:grid-cols-3">
                  <Info label={t("patients.fields.emergencyName")} value={p.emergencyContact?.name} />
                  <Info label={t("patients.fields.emergencyRelationship")} value={p.emergencyContact?.relationship} />
                  <Info label={t("patients.fields.emergencyPhone")} value={formatPhone(p.emergencyContact?.phone, country)} dir="ltr" />
                </dl>
              </section>
              <section className="rounded-xl border bg-card p-4 sm:p-5">
                <h2 className="mb-3 text-sm font-semibold">{t("patients.sections.administrative")}</h2>
                <dl className="grid gap-4 sm:grid-cols-2">
                  <Info label={t("acquisition.question")} value={p.acquisitionChannel ? t(`acquisition.channels.${p.acquisitionChannel}`) : null} />
                  <Info label={t("patients.fields.referralSource")} value={p.referralSource ? <bdi>{p.referralSource}</bdi> : null} />
                  {referrer ? (
                    <Info label={t("acquisition.referrer")} value={
                      <Link href={`/patients/${referrer.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                        <bdi>{patientDisplayName(referrer)}</bdi> <span className="text-xs text-muted-foreground">({referrer.patientNumber})</span>
                      </Link>
                    } />
                  ) : null}
                  <Info label={t("patients.fields.referredBy")} value={p.referredBy ? <bdi>{p.referredBy}</bdi> : null} />
                  {p.legacyNumber ? <Info label={t("patientImport.legacyNumber")} value={<bdi>{p.legacyNumber}</bdi>} /> : null}
                  {referredCount ? <Info label={t("acquisition.referredOthers")} value={t("acquisition.report.referred", { count: referredCount })} /> : null}
                  <div className="sm:col-span-2">
                    <Info label={t("patients.fields.administrativeNotes")} value={p.administrativeNotes ? <span className="whitespace-pre-line">{p.administrativeNotes}</span> : null} />
                  </div>
                  <Info label={t("patients.registeredLabel")} value={formatDateTime(p.createdAt, ctx.organization.timezone)} />
                </dl>
              </section>
            </div>
          ) : tab === "health" ? (
            <div className="space-y-8">
              <MedicalRecordPanel ctx={ctx} patientId={p.id} editable={can(ctx, "clinical.write") && p.status !== "archived" && p.status !== "deceased"} />
              <VaccinationPanel ctx={ctx} patientId={p.id} editable={can(ctx, "clinical.write") && p.status !== "archived" && p.status !== "deceased"} />
              <HealthPanel ctx={ctx} patientId={p.id} editable={can(ctx, "clinical.write") && p.status !== "archived" && p.status !== "deceased"} />
            </div>
          ) : tab === "results" ? (
            <DiagnosticsPanel ctx={ctx} patient={p} />
          ) : tab === "journey" && journey ? (
            <JourneyPanel
              patientId={p.id}
              today={todayInZone(ctx.organization.timezone)}
              canShareImages={can(ctx, "clinical.images.read")}
              data={{
                access: journey.access ? { decision: journey.access.decision, decidedAt: journey.access.decidedAt.toISOString() } : null,
                items: journey.items.map((i) => ({ id: i.id, kind: i.kind, title: i.title, body: i.body, eventDate: i.eventDate, sharedBy: i.sharedBy, withdrawnAt: i.withdrawnAt?.toISOString() ?? null, withdrawReason: i.withdrawReason, clinicalFileId: i.clinicalFileId, comparisonId: i.comparisonId })),
                progress: journey.progress.map((plan) => ({ id: plan.id, title: plan.title, steps: plan.steps.map((s) => ({ ...s, doneAt: s.doneAt?.toISOString() ?? null })) })),
                images: journey.images.map((i) => ({ id: i.id, clinicalDate: i.clinicalDate, label: i.title || t(`clinicalFiles.categories.${i.category}`) })),
                comparisons: journey.comparisons.map((c) => {
                  const before = journey.images.find((i) => i.id === c.beforeFileId);
                  const after = journey.images.find((i) => i.id === c.afterFileId);
                  return { id: c.id, beforeFileId: c.beforeFileId, afterFileId: c.afterFileId, label: `${before ? formatDateOnly(before.clinicalDate) : "?"} → ${after ? formatDateOnly(after.clinicalDate) : "?"}${after?.title ? ` · ${after.title}` : ""}` };
                }),
                plans: journey.plans.map((pl) => ({ id: pl.id, title: pl.title })),
              }}
            />
          ) : tab === "documents" && clinicalFiles ? (
            <ClinicalFilesPanel patientId={p.id} rows={clinicalFiles.files} comparisons={clinicalFiles.comparisons}
              canWrite={can(ctx, "clinical.images.write") && p.status !== "archived" && p.status !== "deceased"}
              today={todayInZone(ctx.organization.timezone)} directBlobUpload={clinicalFilesUseDirectUpload()} />
          ) : tab === "finance" ? (
            <PatientFinance ctx={ctx} patientId={p.id} canBill={can(ctx, "invoice.create")} />
          ) : tab === "treatments" ? (
            <TreatmentPlansPanel patientId={p.id} plans={treatmentPlans} canManage={can(ctx, "treatment_plan.manage") && can(ctx, "catalog.read") && p.status !== "archived" && p.status !== "deceased"}
              currencySymbol={ctx.organization.settings.currencyDisplay ?? ctx.organization.defaultCurrency} />
          ) : (
            <div className="space-y-8">
              {clinicalCore ? (
                <ClinicalCorePanel
                  patientId={p.id}
                  canWrite={can(ctx, "clinical.write") && noteProviders.length > 0 && p.status !== "archived" && p.status !== "deceased"}
                  providers={noteProviders.map((x) => ({ value: x.id, label: withTitle(x.title, x.displayName) }))}
                  currentProviderId={ctx.membershipId}
                  showChronicCare={practisesMedicine(ctx.organization.practiceSpecialties)}
                  today={today}
                  currentTime={new Intl.DateTimeFormat("en-GB", { timeZone: ctx.organization.timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date())}
                  bmi={clinicalCore.bmi}
                  vitals={clinicalCore.vitals.map((row) => ({
                    id: row.id,
                    kind: row.kind,
                    value: Number(row.value),
                    secondaryValue: row.secondaryValue === null ? null : Number(row.secondaryValue),
                    unit: row.unit,
                    method: row.method,
                    observedAt: row.observedAt.toISOString(),
                    observedLabel: formatDateTime(row.observedAt, ctx.organization.timezone),
                    provider: withTitle(row.providerTitle, row.providerName),
                    enteredBy: row.enteredBy,
                  }))}
                  problems={clinicalCore.currentProblems.map(({ event, providerName, providerTitle, authorName }) => ({
                    id: event.id,
                    problemId: event.problemId,
                    status: event.clinicalStatus,
                    role: event.diagnosisRole,
                    label: event.label,
                    codeSystem: event.codeSystem,
                    code: event.code,
                    onsetDate: event.onsetDate,
                    resolvedDate: event.resolvedDate,
                    recordedLabel: formatDateTime(event.recordedAt, ctx.organization.timezone),
                    provider: withTitle(providerTitle, providerName),
                    author: authorName,
                  }))}
                  carePlans={clinicalCore.currentCarePlans.map(({ event, providerName, providerTitle, authorName }) => ({
                    id: event.id,
                    carePlanId: event.carePlanId,
                    program: event.program,
                    customLabel: event.customLabel,
                    status: event.status,
                    nextReviewDate: event.nextReviewDate,
                    goals: event.goals,
                    plan: event.plan,
                    recordedLabel: formatDateTime(event.recordedAt, ctx.organization.timezone),
                    provider: withTitle(providerTitle, providerName),
                    author: authorName,
                  }))}
                />
              ) : null}
              <NotesSection
                patientId={p.id}
                notes={notes}
                canWrite={can(ctx, "clinical.write") && p.status !== "archived" && p.status !== "deceased"}
                templates={noteTemplates.map((x) => ({ value: x.id, label: x.name, kind: x.kind }))}
                providers={noteProviders.map((x) => ({ value: x.id, label: withTitle(x.title, x.displayName) }))}
                today={todayInZone(ctx.organization.timezone)}
              />
              <PrescriptionsPanel ctx={ctx} patient={p} />
              <MedicalDocumentsPanel ctx={ctx} patient={p} />
              <ReferralsPanel ctx={ctx} patient={p} />
              {specialtyExtensions.filter((extension) => extension.tab === "clinical").map((extension) => (
                <div key={extension.key}>{extension.node}</div>
              ))}
              <ClinicalProcedures
                patientId={p.id}
                procedures={procedures}
                canWrite={can(ctx, "clinical.write") && can(ctx, "catalog.read") && p.status !== "archived" && p.status !== "deceased"}
                currencySymbol={ctx.organization.settings.currencyDisplay ?? ctx.organization.defaultCurrency}
                created={sp.created === "1"}
              />
            </div>
          )}
        </div>

        <aside className="space-y-4 xl:sticky xl:top-2 xl:self-start">
          {can(ctx, "patient.alerts.read") ? (
            <AlertsPanel
              patientId={p.id}
              alerts={alerts.map((a) => ({ id: a.id, kind: a.kind, severity: a.severity, label: a.label, details: a.details }))}
              canManage={can(ctx, "patient.alerts.manage")}
            />
          ) : null}
          {consentOverview ? <ConsentPanel patientId={p.id} overview={consentOverview} timezone={ctx.organization.timezone} defaultEmail={p.email} /> : null}
        </aside>
      </div>
    </>
  );
}
