import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, DownloadIcon, FileTextIcon, PrinterIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { ButtonLink } from "@/components/button-link";
import { AssignForm, CancelAssignment, ResponseWorkflow, StaffSignature, TabletHandoff } from "@/features/forms/components/patient-form-actions";
import { listAssignableFormTemplates, listPatientForms } from "@/features/forms/server";
import { patientDisplayName } from "@/features/patients/display";
import { getPatient } from "@/features/patients/server";
import { formatDateOnly, formatDateTime } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";
import type { LocalizedText } from "@/server/db/schema/_shared";

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("forms"))("patient.title") }; }
const local = (value: LocalizedText, locale: string) => value[locale as keyof LocalizedText] || value.fr || value.en || value.ar || "";

export default async function PatientFormsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireClinicContext();
  const [t, locale] = await Promise.all([getTranslations("forms"), getLocale()]);
  if (!can(ctx, "clinical.read")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const [patientData, data, templates] = await Promise.all([
    getPatient(ctx, id),
    listPatientForms(ctx, id),
    can(ctx, "clinical.write") ? listAssignableFormTemplates(ctx) : Promise.resolve([]),
  ]);
  if (!patientData) notFound();
  const name = patientDisplayName(patientData.patient);
  const pending = data.assignments.filter((row) => row.assignment.status === "assigned");
  const closed = data.assignments.filter((row) => row.assignment.status !== "assigned");
  return <>
    <PageHeader title={t("patient.title")} description={t("patient.subtitle", { name })} back={<Link href={`/patients/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("patient.back")}</Link>} />
    {can(ctx, "clinical.write") ? <section className="mb-8"><h2 className="text-lg font-medium">{t("assignment.heading")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("assignment.headingHint")}</p>{templates.length ? <AssignForm patientId={id} templates={templates} locale={locale} /> : <p className="mt-4 border-y py-5 text-sm text-muted-foreground">{t("assignment.noTemplates")}</p>}</section> : null}
    <section className="mb-10"><div className="flex items-end justify-between gap-4"><div><h2 className="text-lg font-medium">{t("patient.pending")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("patient.pendingHint")}</p></div><span className="font-mono text-sm tabular-nums text-muted-foreground">{pending.length}</span></div>
      {pending.length ? <ol className="mt-4 divide-y border-y">{pending.map(({ assignment, version, assignedBy }) => <li key={assignment.id} className="grid gap-4 py-5 lg:grid-cols-[1fr_auto] lg:items-start"><div><div className="flex items-center gap-2"><span className="size-2 rounded-full bg-warning" aria-hidden /><h3 className="font-medium" dir="auto">{local(version.title, locale)}</h3><span className="font-mono text-xs text-muted-foreground">v{version.versionNo}</span></div><p className="mt-2 text-sm text-muted-foreground">{t(`category.${version.category}`)} · {t("patient.assignedBy", { name: assignedBy, date: formatDateTime(assignment.createdAt, ctx.organization.timezone) })}{assignment.dueDate ? ` · ${t("patient.due", { date: formatDateOnly(assignment.dueDate) })}` : ""}</p>{assignment.note ? <p className="mt-2 text-sm" dir="auto">{assignment.note}</p> : null}{assignment.correctsResponseId ? <p className="mt-2 text-sm text-warning-foreground">{t("workflow.correctionPending")}</p> : null}</div><div className="flex flex-wrap items-start gap-2">{can(ctx, "clinical.write") ? <><ButtonLink href={`/patients/${id}/forms/${assignment.id}`} size="sm"><FileTextIcon aria-hidden />{t("assignment.fillHere")}</ButtonLink><TabletHandoff assignmentId={assignment.id} /><CancelAssignment patientId={id} assignmentId={assignment.id} /></> : null}</div></li>)}</ol> : <p className="mt-4 border-y py-8 text-sm text-muted-foreground">{t("patient.noPending")}</p>}
    </section>
    <section><div className="flex items-end justify-between gap-4"><div><h2 className="text-lg font-medium">{t("patient.documents")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("patient.documentsHint")}</p></div><span className="font-mono text-sm tabular-nums text-muted-foreground">{data.responses.length}</span></div>
      {data.responses.length ? <ol className="mt-4 divide-y border-y">{data.responses.map(({ response, version, signatures, events }) => {
        const withdrawn = events.some((event) => event.kind === "withdrawn");
        const corrected = events.some((event) => event.kind === "corrected");
        const staffSigned = signatures.some((signature) => signature.role === "staff");
        return <li key={response.id} className="py-5"><div className="grid gap-4 lg:grid-cols-[1fr_auto]"><div><div className="flex flex-wrap items-center gap-2"><span className={`size-2 rounded-full ${withdrawn ? "bg-destructive" : corrected ? "bg-muted-foreground" : "bg-success"}`} aria-hidden /><h3 className="font-medium" dir="auto">{local(version.title, locale)}</h3><span className="font-mono text-xs text-muted-foreground">v{version.versionNo}</span></div><p className="mt-2 text-sm text-muted-foreground">{formatDateTime(response.recordedAt, ctx.organization.timezone)} · {t(`source.${response.source}`)} · {t("patient.signatures", { count: signatures.length })}</p><p className="mt-1 text-xs font-mono text-muted-foreground"><bdi dir="ltr">{response.contentHash?.slice(0, 16) ?? "—"}</bdi></p>{withdrawn ? <p className="mt-2 text-sm text-destructive">{t("workflow.withdrawn")}</p> : corrected ? <p className="mt-2 text-sm text-muted-foreground">{t("workflow.corrected")}</p> : null}</div><div className="flex flex-wrap items-start gap-2"><ButtonLink href={`/print/forms/${response.id}`} target="_blank" variant="outline" size="sm"><PrinterIcon aria-hidden />{t("evidence.printPdf")}</ButtonLink><ButtonLink href={`/api/forms/${response.id}/evidence`} target="_blank" variant="outline" size="sm"><DownloadIcon aria-hidden />{t("evidence.export")}</ButtonLink>{can(ctx, "clinical.sign") && !staffSigned && !withdrawn ? <StaffSignature patientId={id} responseId={response.id} signerName={ctx.user.fullName} language={(response.language === "en" || response.language === "ar" ? response.language : "fr")} /> : null}</div></div>{can(ctx, "clinical.sign") ? <div className="mt-4 border-t pt-4"><ResponseWorkflow patientId={id} responseId={response.id} withdrawn={withdrawn} corrected={corrected} /></div> : null}</li>;
      })}</ol> : <p className="mt-4 border-y py-8 text-sm text-muted-foreground">{t("patient.noDocuments")}</p>}
      {closed.some((row) => row.assignment.status === "cancelled") ? <p className="mt-4 text-xs text-muted-foreground">{t("patient.cancelledCount", { count: closed.filter((row) => row.assignment.status === "cancelled").length })}</p> : null}
    </section>
  </>;
}
