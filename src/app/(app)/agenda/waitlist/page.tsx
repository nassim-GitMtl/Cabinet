import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeftIcon } from "lucide-react";
import { ForbiddenState, PageHeader } from "@/components/app/page-header";
import { ButtonLink } from "@/components/button-link";
import { WaitlistBoard } from "@/features/waitlist/components/waitlist-board";
import { getWaitlistBoard, getWaitlistSetup } from "@/features/waitlist/server";
import { publicOrigin } from "@/features/public-page/origin";
import { formatDateTime } from "@/lib/dates";
import { can, requireClinicContext } from "@/server/auth/context";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("waitlist"))("title") };
}

export default async function WaitlistPage() {
  const ctx = await requireClinicContext();
  const t = await getTranslations("waitlist");
  if (!can(ctx, "appointment.manage")) return <ForbiddenState message={(await getTranslations("errors"))("forbiddenPage")} />;
  const locale = await getLocale();
  const language = locale === "ar" || locale === "en" ? locale : "fr";
  const intl = language === "ar" ? "ar-DZ" : language === "en" ? "en-GB" : "fr-DZ";
  const [board, setup, publicAddress] = await Promise.all([getWaitlistBoard(ctx), getWaitlistSetup(ctx), publicOrigin()]);
  const label = (value: { fr: string; en?: string; ar?: string } | null) => value ? (value[language] || value.fr) : null;
  const patientLabel = (patient: { number: string; firstName: string; lastName: string }) => `${patient.lastName} ${patient.firstName} · ${patient.number}`;
  const setupView = {
    patients: setup.patients.map((patient) => ({ value: patient.id, label: patientLabel(patient) })),
    providers: setup.providers.map((provider) => ({ value: provider.id, label: [provider.title, provider.name].filter(Boolean).join(" ") })),
    branches: setup.branches.map((branch) => ({ value: branch.id, label: branch.name })),
    types: setup.types.map((type) => ({ value: type.id, label: label(type.name)! })),
  };
  const entries = board.entries.map((row) => ({
    id: row.entry.id,
    patientId: row.entry.patientId,
    patientName: `${row.lastName} ${row.firstName}`,
    patientNumber: row.patientNumber,
    phone: row.phone,
    providerName: row.providerName ? [row.providerTitle, row.providerName].filter(Boolean).join(" ") : null,
    branchName: row.branchName,
    typeName: label(row.typeName),
    weekdays: row.entry.preferredWeekdays,
    windowStart: row.entry.windowStart,
    windowEnd: row.entry.windowEnd,
    durationMin: row.entry.durationMin,
    priority: row.entry.priority,
    expiresOn: row.entry.expiresOn,
    note: row.entry.note,
  }));
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const slots = board.slots.map((row) => ({
    id: row.slot.id,
    when: formatDateTime(row.slot.startsAt, ctx.organization.timezone, intl),
    durationMin: Math.round((row.slot.endsAt.getTime() - row.slot.startsAt.getTime()) / 60_000),
    providerName: [row.providerTitle, row.providerName].filter(Boolean).join(" "),
    branchName: row.branchName,
    typeName: label(row.typeName),
    reason: row.slot.reason,
    matches: row.matches.map((match) => ({
      ...entryById.get(match.entry.id)!,
      offer: match.offer ? { status: match.offer.status, expiresAt: match.offer.expiresAt.toISOString() } : null,
    })),
  }));
  return <>
    <PageHeader
      title={t("title")}
      description={t("subtitle")}
      actions={<ButtonLink href="/agenda" variant="outline"><ArrowLeftIcon className="rtl:rotate-180" aria-hidden />{t("back")}</ButtonLink>}
    />
    <WaitlistBoard setup={setupView} entries={entries} slots={slots} origin={publicAddress.origin} clinicName={ctx.organization.name} />
  </>;
}
