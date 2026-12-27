import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeftIcon } from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { patientDisplayName } from "@/features/patients/display";
import { formatDateOnly, todayInZone } from "@/lib/dates";
import { withTitle } from "@/lib/person-name";
import type { LocalizedText } from "@/server/db/schema/_shared";
import { can, requireClinicContext } from "@/server/auth/context";
import { hasSpecialty } from "@/specialties/access";
import {
  AbandonForm, AddCanal, CanalCard, CompletePanel, EndoDetailsForm, EndoErrorForm, SessionErrorForm, SessionForm,
} from "@/specialties/dental/components/endo-controls";
import { endoStatusVariant } from "@/specialties/dental/components/endo-panel";
import { masterFile } from "@/specialties/dental/endo";
import { getEndoTreatment } from "@/specialties/dental/server/endo";
import { perioProviders } from "@/specialties/dental/server/perio";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("specialtyModules.dentistry.endo"))("title") };
}

const localName = (name: LocalizedText, locale: string) => name[locale as "fr"] || name.fr;

/** One root canal treatment: canals and sessions while open, a frozen record once completed. */
export default async function EndoTreatmentPage({ params }: { params: Promise<{ id: string; treatmentId: string }> }) {
  const { id, treatmentId } = await params;
  const ctx = await requireClinicContext();
  const t = await getTranslations("specialtyModules.dentistry.endo");
  if (!hasSpecialty(ctx, "dentistry") || !can(ctx, "dentistry.read") || !can(ctx, "clinical.read") || !can(ctx, "patient.read")) {
    return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  }
  const data = await getEndoTreatment(ctx, treatmentId);
  if (!data || data.treatment.patientId !== id) notFound();
  const locale = await getLocale();
  const { treatment } = data;
  const open = treatment.status === "open";
  const patientOpen = data.patientStatus !== "archived" && data.patientStatus !== "deceased";
  const canRecord = open && patientOpen && can(ctx, "dentistry.record") && can(ctx, "clinical.write");
  const canSign = can(ctx, "dentistry.sign") && can(ctx, "clinical.sign");
  const providers = canRecord ? await perioProviders(ctx) : [];
  const defaultProviderId = providers.some((p) => p.id === ctx.membershipId) ? ctx.membershipId : undefined;
  const today = todayInZone(ctx.organization.timezone);
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, numberingSystem: "latn" });
  const patientName = patientDisplayName({ firstName: data.patientFirstName, lastName: data.patientLastName });
  const activeCanals = data.canals.filter((canal) => !canal.removed);
  // The start cannot move past the first recorded session.
  const firstSession = data.sessions.filter((s) => !s.enteredInError).map((s) => s.performedOn).sort()[0];
  const procedureOptions = data.procedures.map((p) => ({
    value: p.id, label: `${formatDateOnly(p.serviceDate)} · ${localName(p.snapshot.name, locale) || p.snapshot.code}`,
  }));

  return (
    <>
      <PageHeader
        title={t("treatmentTitle", { tooth: treatment.toothNumber })}
        description={<><bdi>{patientName}</bdi> · {t(`kinds.${treatment.kind}`)} · {t("since", { date: formatDateOnly(treatment.startedOn) })} · <bdi>{withTitle(data.providerTitle, data.providerName)}</bdi></>}
        back={
          <Link href={`/patients/${id}?tab=clinical`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden />{t("back")}
          </Link>
        }
        actions={<Badge variant={endoStatusVariant(treatment.status)}>{t(`status.${treatment.status}`)}</Badge>}
      />

      <div className="space-y-6">
        {treatment.completedOn ? (
          <p className="text-sm text-muted-foreground">
            {t.rich("completedBy", { date: formatDateOnly(treatment.completedOn), name: data.completerName ?? "", n: (c) => <bdi>{c}</bdi>, d: (c) => <bdi>{c}</bdi> })}
          </p>
        ) : null}
        {treatment.status === "abandoned" || treatment.status === "entered_in_error" ? (
          <div role="status" className={treatment.status === "entered_in_error" ? "rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm" : "rounded-xl border bg-muted/40 p-3 text-sm"}>
            <p className={treatment.status === "entered_in_error" ? "font-medium text-destructive" : "font-medium"}>{t(treatment.status === "abandoned" ? "abandonedTitle" : "inErrorTitle")}</p>
            <p className="mt-1" dir="auto">{treatment.closingReason}</p>
            {treatment.status === "entered_in_error" ? <p className="mt-1 text-muted-foreground">{t("inErrorHint")}</p> : null}
          </div>
        ) : null}
        <dl className="grid gap-x-6 gap-y-2 rounded-xl border bg-card p-4 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">{t("pulpDiagnosis")}</dt><dd>{treatment.pulpDiagnosis ? t(`pulp.${treatment.pulpDiagnosis}`) : t("notSpecified")}</dd></div>
          <div><dt className="text-muted-foreground">{t("apicalDiagnosis")}</dt><dd>{treatment.apicalDiagnosis ? t(`apical.${treatment.apicalDiagnosis}`) : t("notSpecified")}</dd></div>
          {treatment.note ? <div className="sm:col-span-2"><dt className="text-muted-foreground">{t("note")}</dt><dd className="whitespace-pre-line" dir="auto">{treatment.note}</dd></div> : null}
        </dl>
        {canRecord ? (
          <EndoDetailsForm treatmentId={treatment.id} providers={providers} today={firstSession && firstSession < today ? firstSession : today}
            values={{ kind: treatment.kind, pulpDiagnosis: treatment.pulpDiagnosis ?? "", apicalDiagnosis: treatment.apicalDiagnosis ?? "",
              startedOn: treatment.startedOn, providerId: treatment.providerId, note: treatment.note ?? "" }} />
        ) : null}

        <section aria-labelledby="endo-canals" className="space-y-3">
          <div>
            <h2 id="endo-canals" className="text-lg font-semibold">{t("canalsTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t("canalsHint")}</p>
          </div>
          {canRecord ? (
            <>
              {activeCanals.map((canal) => <CanalCard key={`${canal.name}-${canal.workingLengthTenths}-${canal.masterFileSize}-${canal.masterTaper}`} treatmentId={treatment.id} canal={canal} />)}
              <AddCanal treatmentId={treatment.id} usual={data.usualCanals} present={activeCanals.map((canal) => canal.name)} />
            </>
          ) : activeCanals.length ? (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="text-start text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th scope="col" className="px-4 py-2 text-start font-medium">{t("canalsTitle")}</th>
                    <th scope="col" className="px-4 py-2 text-start font-medium">{t("canal.referencePoint")}</th>
                    <th scope="col" className="px-4 py-2 text-end font-medium">{t("canal.workingLength")}</th>
                    <th scope="col" className="px-4 py-2 text-start font-medium">{t("canal.lengthMethod")}</th>
                    <th scope="col" className="px-4 py-2 text-start font-medium">{t("canal.masterFile")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {activeCanals.map((canal) => (
                    <tr key={canal.id}>
                      <th scope="row" className="px-4 py-2 text-start font-medium" title={t(`canalNames.${canal.name}`)}>{t(`canals.${canal.name}`)}</th>
                      <td className="px-4 py-2" dir="auto">{canal.referencePoint ?? "—"}</td>
                      <td className="px-4 py-2 text-end tabular-nums" dir="ltr">{canal.workingLengthTenths === null ? "—" : n.format(canal.workingLengthTenths / 10)}</td>
                      <td className="px-4 py-2">{canal.lengthMethod ? t(`methods.${canal.lengthMethod}`) : "—"}</td>
                      <td className="px-4 py-2 tabular-nums" dir="ltr">{masterFile(canal.masterFileSize, canal.masterTaper) ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-muted-foreground">{t("noCanals")}</p>}
        </section>

        <section aria-labelledby="endo-sessions" className="space-y-3">
          <h2 id="endo-sessions" className="text-lg font-semibold">{t("sessionsTitle")}</h2>
          {data.sessions.length ? (
            <ol className="space-y-2">
              {data.sessions.map((session) => (
                <li key={session.id} className={session.enteredInError ? "rounded-xl border border-dashed bg-muted/30 p-4 text-sm" : "rounded-xl border bg-card p-4 text-sm"}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium">
                      <span className={session.enteredInError ? "line-through" : undefined}>{formatDateOnly(session.performedOn)}</span>
                      <span className="ms-2 font-normal text-muted-foreground"><bdi>{withTitle(session.providerTitle, session.providerName)}</bdi></span>
                    </p>
                    {session.enteredInError ? <Badge variant="destructive">{t("sessionInError")}</Badge> : null}
                  </div>
                  <p className="mt-1">{session.steps.map((step) => t(`stepLabels.${step}`)).join(" · ")}</p>
                  <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
                    {session.irrigants.length ? <div className="flex gap-1.5"><dt>{t("irrigants")}</dt><dd className="text-foreground">{session.irrigants.map((item) => t(`irrigantLabels.${item}` as never)).join(", ")}</dd></div> : null}
                    {session.medication ? <div className="flex gap-1.5"><dt>{t("medication")}</dt><dd className="text-foreground">{t(`medications.${session.medication}` as never)}</dd></div> : null}
                    {session.obturationTechnique ? <div className="flex gap-1.5"><dt>{t("technique")}</dt><dd className="text-foreground">{t(`techniques.${session.obturationTechnique}` as never)}</dd></div> : null}
                    {session.sealer ? <div className="flex gap-1.5"><dt>{t("sealer")}</dt><dd className="text-foreground">{t(`sealers.${session.sealer}` as never)}</dd></div> : null}
                    {session.procedure ? <div className="flex gap-1.5"><dt>{t("procedure")}</dt><dd className="text-foreground"><bdi>{localName(session.procedure.snapshot.name, locale) || session.procedure.snapshot.code}</bdi></dd></div> : null}
                  </dl>
                  {session.note ? <p className="mt-1 whitespace-pre-line" dir="auto">{session.note}</p> : null}
                  {session.enteredInError ? <p className="mt-1 flex gap-1.5 text-muted-foreground"><span>{t("errorReason")}</span><span className="text-foreground" dir="auto">{session.errorReason}</span></p> : null}
                  {canRecord && !session.enteredInError ? <div className="mt-2"><SessionErrorForm sessionId={session.id} /></div> : null}
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-muted-foreground">{t("noSessions")}</p>}
          {canRecord ? (
            <SessionForm treatmentId={treatment.id} providers={providers} defaultProviderId={defaultProviderId}
              procedures={procedureOptions} today={today} minDate={treatment.startedOn} />
          ) : null}
        </section>

        {open && patientOpen && (canRecord || canSign) ? (
          <>
            <CompletePanel treatmentId={treatment.id} canSign={canSign} gaps={data.gaps} />
            {canRecord ? <AbandonForm treatmentId={treatment.id} /> : null}
          </>
        ) : null}
        {treatment.status === "completed" && canSign ? <EndoErrorForm treatmentId={treatment.id} /> : null}
      </div>
    </>
  );
}
