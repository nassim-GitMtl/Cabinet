"use client";

import { useActionState, useState, useTransition, type ReactNode } from "react";
import { BadgeCheckIcon, BanknoteIcon, BotIcon, CalendarClockIcon, CalendarPlus2Icon, CheckCircle2Icon, GiftIcon, CheckIcon, CircleIcon, CopyIcon, HistoryIcon, HourglassIcon, InboxIcon, KeyRoundIcon, Layers3Icon, MailIcon, MessageCircleIcon, PauseCircleIcon, PhoneIcon, PlayCircleIcon, PlusIcon, Settings2Icon, ShieldXIcon, StethoscopeIcon, XCircleIcon } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { SpecialtyList, SpecialtyPicker } from "@/components/app/specialty-picker";
import { FormError, SelectField, SubmitButton, TextField } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { REFERRAL_REWARD_DAYS } from "@/lib/clinic-acquisition";
import { addDays, todayInZone } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { renewalNoticeLevel, subscriptionState } from "@/lib/subscription";
import { DEFAULT_TRIAL_DAYS, trialState, trialUrgent } from "@/lib/trial";
import { BILLABLE_MODULES } from "@/server/authz/modules";
import { SUBSCRIPTION_LIMIT_KEYS } from "@/lib/subscription-limits";
import { adjustSubscriptionPeriodAction, assignSubscriptionPlanAction, createOwnerPasswordResetAction, decideTrialExtensionAction, extendTrialAction, provisionClinicAction, recordSubscriptionPaymentAction, rewardReferrerAction, setAutoAcceptTrialsAction, setSubscriptionAccessAction, setTrialRequestStatusAction, updateClinicModulesAction, updateClinicSpecialtiesAction } from "../actions";
import type { PlatformClinic, PlatformReferral, PlatformTrialExtensionRequest, SubscriptionHistoryItem, SubscriptionPlan, TrialAutomationSettings, TrialRequest, TrialRequestStatus } from "../server";
import { PlanLimitFields, SubscriptionPlanCatalog } from "./subscription-plan-catalog";

const EXTEND_CHOICES = [7, 14, 30, 60] as const;
/** A trial shows the whole product, except per-message WhatsApp (a cost to the platform) and the unbuilt laboratory. */
const TRIAL_DEFAULT_MODULES = BILLABLE_MODULES.filter((m) => m !== "whatsapp_reminders" && m !== "laboratory");
const waLink = (phone: string, text?: string) => `https://wa.me/${phone.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
const ACTIVATION_KEYS = ["pricesReviewed", "staffInvited", "firstAppointment", "firstInvoice", "patientsImported"] as const;

/** Prefill of the "create a clinic" form (from a trial request). */
type Draft = { requestId?: string; clinicName?: string; ownerFullName?: string; email?: string; locale?: string; phone?: string; practiceSpecialties?: string[] };

function ModuleChoices({ selected = [] }: { selected?: readonly string[] }) {
  const t = useTranslations("platform.modules");
  return <fieldset className="grid gap-2 sm:grid-cols-2">
    <legend className="mb-2 text-sm font-medium">{t("title")}</legend>
    {BILLABLE_MODULES.map((module) => <label key={module} className="flex items-start gap-2 rounded-lg border p-3 text-sm">
      <input type="checkbox" name="modules" value={module} defaultChecked={selected.includes(module)} className="mt-0.5 size-4 accent-primary" />
      <span><span className="block font-medium">{t(`${module}.name`)}</span><span className="text-xs text-muted-foreground">{t(`${module}.hint`)}</span></span>
    </label>)}
  </fieldset>;
}

/** Referral facts about one clinic: who brought it (and the reward given), and what it brought. */
type ClinicReferral = { referredBy: PlatformReferral | null; requests: number; joined: number; creditDays: number };

function referralIndex(referrals: PlatformReferral[]) {
  const index = new Map<string, ClinicReferral>();
  const entry = (id: string) => index.get(id) ?? index.set(id, { referredBy: null, requests: 0, joined: 0, creditDays: 0 }).get(id)!;
  for (const r of referrals) {
    const referrer = entry(r.referrerOrganizationId);
    referrer.requests += 1;
    if (r.referredOrganizationId) {
      referrer.joined += 1;
      entry(r.referredOrganizationId).referredBy = r;
    }
    if (r.reward?.appliedAs === "credit") referrer.creditDays += r.reward.days;
  }
  return index;
}

export function PlatformConsole({ clinics, plans, requests, extensionRequests, referrals, subscriptionHistory, automation, now, funnel }: { clinics: PlatformClinic[]; plans: SubscriptionPlan[]; requests: TrialRequest[]; extensionRequests: PlatformTrialExtensionRequest[]; referrals: PlatformReferral[]; subscriptionHistory: SubscriptionHistoryItem[]; automation: TrialAutomationSettings; now: string; funnel?: ReactNode }) {
  const t = useTranslations("platform");
  const at = new Date(now);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formKey, setFormKey] = useState(0);
  const openCreate = (value: Draft) => { setFormKey((k) => k + 1); setDraft(value); };
  const states = clinics.map((c) => trialState(c.trialEndsAt, at));
  const subscriptions = clinics.map((c) => subscriptionState({
    access: c.subscription.access, startsOn: c.subscription.startsOn, paidUntil: c.subscription.paidUntil,
    trialEndsAt: c.trialEndsAt, timeZone: c.timezone, now: at,
  }));
  const byClinic = referralIndex(referrals);
  const summary = {
    onTrial: states.filter((s) => s.onTrial && !s.expired).length,
    endingSoon: states.filter((s) => s.onTrial && !s.expired && trialUrgent(s)).length,
    expired: subscriptions.filter((s) => s.expired || s.trial.expired).length,
    paid: subscriptions.filter((s) => s.paid && !s.expired).length,
    renewingSoon: subscriptions.filter((s) => ["upcoming", "urgent"].includes(renewalNoticeLevel(s))).length,
    suspended: subscriptions.filter((s) => s.access === "suspended" || s.access === "revoked").length,
    newRequests: requests.filter((r) => r.status === "new").length,
    extensionRequests: extensionRequests.filter((r) => r.status === "pending").length,
  };
  return <>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-3xl font-medium">{t("title")}</h1><p className="mt-1 text-muted-foreground">{t("subtitle")}</p></div>
      <Button onClick={() => openCreate({})}><PlusIcon aria-hidden />{t("createClinic")}</Button>
    </div>
    <dl className="mb-8 grid grid-cols-2 overflow-hidden rounded-xl border bg-card sm:grid-cols-4 xl:grid-cols-8">
      {(["newRequests", "extensionRequests", "onTrial", "endingSoon", "renewingSoon", "expired", "paid", "suspended"] as const).map((key) => <div key={key} className="border-b border-e p-3 even:border-e-0 [&:nth-last-child(-n+2)]:border-b-0 sm:even:border-e sm:[&:nth-child(4n)]:border-e-0 sm:[&:nth-last-child(-n+4)]:border-b-0 xl:border-b-0 xl:border-e xl:last:border-e-0">
        <dt className="text-xs text-muted-foreground">{t(`summary.${key}`)}</dt><dd className="mt-1 text-2xl font-medium tabular-nums">{summary[key]}</dd>
      </div>)}
    </dl>

    <TrialAutomationCard automation={automation} />

    <SubscriptionPlanCatalog plans={plans} />

    <section aria-labelledby="trial-requests" className="mb-10">
      <h2 id="trial-requests" className="mb-3 flex items-center gap-2 text-lg font-semibold"><InboxIcon className="size-5" aria-hidden />{t("requests.title")}</h2>
      {requests.length ? <div className="grid gap-3 xl:grid-cols-2">
        {requests.map((request) => <RequestCard key={request.id} request={request} now={at} onCreate={() => openCreate({
          requestId: request.id, clinicName: request.clinicName, ownerFullName: request.contactName, email: request.email, locale: request.locale, phone: request.phone,
          practiceSpecialties: request.practiceSpecialties,
        })} />)}
      </div> : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("requests.empty")}</p>}
    </section>

    <section aria-labelledby="trial-extension-requests" className="mb-10">
      <h2 id="trial-extension-requests" className="mb-3 flex items-center gap-2 text-lg font-semibold"><CalendarPlus2Icon className="size-5" aria-hidden />{t("extensionRequests.title")}</h2>
      {extensionRequests.length ? <div className="grid gap-3 xl:grid-cols-2">
        {extensionRequests.map((request) => <ExtensionRequestCard key={request.id} request={request} now={at} />)}
      </div> : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("extensionRequests.empty")}</p>}
    </section>

    {funnel}

    <section aria-labelledby="clinics">
      <h2 id="clinics" className="mb-3 text-lg font-semibold">{t("clinicsTitle")}</h2>
      <div className="grid gap-4 xl:grid-cols-2">
        {clinics.map((clinic, i) => <ClinicCard key={clinic.id} clinic={clinic} plans={plans} state={states[i]!} subscription={subscriptions[i]!} history={subscriptionHistory.filter((event) => event.clinicId === clinic.id)} now={at} referral={byClinic.get(clinic.id) ?? null} />)}
        {!clinics.length ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("empty")}</p> : null}
      </div>
    </section>

    <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{t("createClinic")}</DialogTitle><DialogDescription>{t("createHint")}</DialogDescription></DialogHeader>
        {draft ? <CreateClinicForm key={formKey} draft={draft} /> : null}
      </DialogContent>
    </Dialog>
  </>;
}

function TrialAutomationCard({ automation }: { automation: TrialAutomationSettings }) {
  const t = useTranslations("platform.automation");
  const [pending, start] = useTransition();
  const toggle = () => start(async () => {
    const result = await setAutoAcceptTrialsAction(!automation.enabled);
    if (result.ok) toast.success(t(automation.enabled ? "disabledToast" : "enabledToast"));
    else toast.error(t("failed"));
  });
  return <section className="mb-8 rounded-xl border bg-card p-4" aria-labelledby="trial-automation-title">
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="rounded-lg bg-primary/10 p-2 text-primary"><BotIcon className="size-5" aria-hidden /></span>
        <div>
          <h2 id="trial-automation-title" className="font-semibold">{t("title")}</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t(automation.enabled ? "enabledHint" : "disabledHint")}</p>
          <p className="mt-2 text-xs text-muted-foreground">{t("safety")}</p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={automation.enabled}
        aria-label={t("title")}
        disabled={pending}
        onClick={toggle}
        className={`relative mt-1 h-7 w-12 shrink-0 rounded-full border transition-colors disabled:opacity-50 ${automation.enabled ? "border-primary bg-primary" : "border-input bg-muted"}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full bg-background shadow-sm transition-[inset-inline-start] ${automation.enabled ? "start-6" : "start-1"}`} />
      </button>
    </div>
  </section>;
}

function ExtensionRequestCard({ request, now }: { request: PlatformTrialExtensionRequest; now: Date }) {
  const t = useTranslations("platform.extensionRequests");
  const format = useFormatter();
  const [pending, start] = useTransition();
  const decide = (decision: "approved" | "declined") => start(async () => {
    const result = await decideTrialExtensionAction(request.id, decision);
    if (result.ok) toast.success(t(decision === "approved" ? "approvedToast" : "declinedToast"));
    else toast.error(t("failed"));
  });
  return <article className={`rounded-xl border bg-card p-4 ${request.status === "pending" ? "border-primary/40" : ""}`}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><h3 className="font-semibold" dir="auto">{request.clinicName}</h3><p className="text-sm text-muted-foreground"><bdi>{request.ownerName}</bdi> · <bdi>{request.ownerEmail}</bdi></p></div>
      <div className="text-end"><Badge variant={request.status === "pending" ? "default" : request.status === "approved" ? "secondary" : "outline"}>{t(`statuses.${request.status}`)}</Badge><p className="mt-1 text-xs text-muted-foreground">{format.relativeTime(request.requestedAt, now)}</p></div>
    </div>
    <p className="mt-2 text-xs text-muted-foreground">{request.trialEndsAt ? t("currentEnd", { date: format.dateTime(request.trialEndsAt, { dateStyle: "medium" }) }) : t("nowPaid")}</p>
    {request.note ? <p className="mt-3 whitespace-pre-line rounded-lg bg-muted/50 p-2 text-sm" dir="auto">{request.note}</p> : <p className="mt-3 text-sm text-muted-foreground">{t("noNote")}</p>}
    {request.status === "pending" ? <div className="mt-3 flex flex-wrap gap-2">
      <Button size="sm" disabled={pending} onClick={() => decide("approved")}><CheckCircle2Icon aria-hidden />{t("approve", { days: 14 })}</Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => decide("declined")}><XCircleIcon aria-hidden />{t("decline")}</Button>
    </div> : request.status === "approved" ? <p className="mt-3 flex items-center gap-1 text-sm text-success"><CheckCircle2Icon className="size-4" aria-hidden />{t("approvedDays", { days: request.extensionDays ?? 0 })}</p> : null}
  </article>;
}

function CreateClinicForm({ draft }: { draft: Draft }) {
  const t = useTranslations("platform");
  const [state, action] = useActionState(provisionClinicAction, initialActionState);
  const [plan, setPlan] = useState(state.values?.plan ?? "trial");
  const activationPath = (state.data as { activationPath?: string } | undefined)?.activationPath;
  if (activationPath) return <ActivationLink path={activationPath} draft={draft} />;
  const v = { ...draft, ...state.values };
  const paidStartsOn = todayInZone("Africa/Algiers");
  return <form action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
    <div className="sm:col-span-2"><FormError error={state.error} /></div>
    {draft.requestId ? <input type="hidden" name="requestId" value={draft.requestId} /> : null}
    <TextField label={t("clinicName")} name="clinicName" required defaultValue={v.clinicName} error={state.fieldErrors?.clinicName} />
    <TextField label={t("ownerName")} name="ownerFullName" required defaultValue={v.ownerFullName} error={state.fieldErrors?.ownerFullName} />
    <TextField label={t("ownerEmail")} name="email" type="email" dir="ltr" required defaultValue={v.email} error={state.fieldErrors?.email} />
    <SelectField label={t("kind")} name="kind" required defaultValue={state.values?.kind ?? "solo"} options={["solo","group","specialist","pediatric","multi_branch"].map((value) => ({ value, label: t(`kinds.${value}`) }))} />
    <SelectField label={t("locale")} name="locale" required defaultValue={v.locale ?? "fr"} options={["fr","en","ar"].map((value) => ({ value, label: t(`locales.${value}`) }))} />
    <label className="flex items-center gap-2 self-end rounded-lg border p-3 text-sm"><input type="checkbox" name="ownerIsDentist" defaultChecked={state.values?.ownerIsDentist !== "off"} className="size-4 accent-primary" />{t("ownerDentist")}</label>
    <SpecialtyPicker className="sm:col-span-2" defaultValue={state.values?.practiceSpecialties ?? draft.practiceSpecialties ?? ["dentistry"]} error={state.fieldErrors?.practiceSpecialties} />
    <SelectField label={t("trial.plan")} name="plan" value={plan} onChange={(e) => setPlan(e.target.value)} options={[{ value: "trial", label: t("trial.planTrial") }, { value: "paid", label: t("trial.planPaid") }]} />
    {plan === "trial"
      ? <TextField label={t("trial.days")} name="trialDays" type="number" min={1} max={120} required defaultValue={state.values?.trialDays ?? String(DEFAULT_TRIAL_DAYS)} hint={t("trial.daysHint")} />
      : <>
        <TextField label={t("subscription.startsOn")} name="paidStartsOn" type="date" required defaultValue={state.values?.paidStartsOn ?? paidStartsOn} error={state.fieldErrors?.paidStartsOn} />
        <TextField label={t("subscription.paidUntil")} name="paidUntil" type="date" required defaultValue={state.values?.paidUntil ?? addDays(paidStartsOn, 29)} error={state.fieldErrors?.paidUntil} />
      </>}
    <div className="sm:col-span-2"><ModuleChoices selected={TRIAL_DEFAULT_MODULES} /></div>
    <SubmitButton className="sm:col-span-2">{t("provision")}</SubmitButton>
  </form>;
}

function ActivationLink({ path, draft }: { path: string; draft: Draft }) {
  const t = useTranslations("platform");
  const [copied, setCopied] = useState(false);
  const url = typeof location === "undefined" ? path : `${location.origin}${path}`;
  return <div className="rounded-xl border border-success/40 bg-success/10 p-4">
    <p className="flex items-center gap-2 font-medium"><CheckIcon className="size-4" />{t("created")}</p>
    <p className="mt-1 text-sm text-muted-foreground">{t("activationHint")}</p>
    <code className="mt-3 block break-all rounded bg-background p-3 text-xs" dir="ltr">{url}</code>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}><CopyIcon />{copied ? t("copied") : t("copy")}</Button>
      {draft.phone ? <a href={waLink(draft.phone, t("requests.activationMessage", { name: draft.ownerFullName ?? "", link: url }))} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted"><MessageCircleIcon className="size-4" aria-hidden />{t("requests.sendWhatsApp")}</a> : null}
    </div>
  </div>;
}

function RequestCard({ request, now, onCreate }: { request: TrialRequest; now: Date; onCreate: () => void }) {
  const t = useTranslations("platform.requests");
  const tSource = useTranslations("trial");
  const format = useFormatter();
  const [pending, start] = useTransition();
  const setStatus = (status: TrialRequestStatus) => start(async () => {
    const result = await setTrialRequestStatusAction(request.id, status);
    if (result.ok) toast.success(t("statusSaved")); else toast.error(t("statusFailed"));
  });
  const open = request.status === "new" || request.status === "contacted";
  return <article className={`rounded-xl border bg-card p-4 ${request.status === "new" ? "border-primary/40" : ""}`}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="font-semibold" dir="auto">{request.clinicName}</h3>
        <p className="text-sm text-muted-foreground"><bdi>{request.contactName}</bdi>{request.city ? <> · <bdi>{request.city}</bdi></> : null}{request.practitioners ? <> · {t("practitioners", { count: request.practitioners })}</> : null}</p>
        <SpecialtyList specialties={request.practiceSpecialties} className="mt-0.5 block text-sm" />
      </div>
      <div className="text-end"><Badge variant={request.status === "new" ? "default" : "outline"}>{t(`statuses.${request.status}`)}</Badge><p className="mt-1 text-xs text-muted-foreground">{format.relativeTime(request.createdAt, now)}</p></div>
    </div>
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
      <a href={`tel:${request.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline" dir="ltr"><PhoneIcon className="size-3.5" aria-hidden />{request.phone}</a>
      <a href={waLink(request.phone)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline"><MessageCircleIcon className="size-3.5" aria-hidden />WhatsApp</a>
      <a href={`mailto:${request.email}`} className="inline-flex items-center gap-1 text-primary hover:underline" dir="ltr"><MailIcon className="size-3.5" aria-hidden />{request.email}</a>
    </p>
    {request.source || request.referredBy ? <p className="mt-2 flex flex-wrap gap-1.5 text-xs">
      {request.source ? <Badge variant="outline">{t("source", { source: tSource(`sources.${request.source}`) })}{request.sourceDetail ? <> · <bdi>{request.sourceDetail}</bdi></> : null}</Badge> : null}
      {request.referredBy ? <Badge variant="secondary"><GiftIcon aria-hidden />{t("referredBy", { clinic: request.referredBy.name })}</Badge> : null}
    </p> : null}
    {request.message ? <p className="mt-2 whitespace-pre-line rounded-lg bg-muted/50 p-2 text-sm" dir="auto">{request.message}</p> : null}
    <div className="mt-3 flex flex-wrap gap-2">
      {open ? <Button size="sm" onClick={onCreate}><PlusIcon aria-hidden />{t("createTrial")}</Button> : null}
      {request.status === "new" ? <Button size="sm" variant="outline" disabled={pending} onClick={() => setStatus("contacted")}>{t("markContacted")}</Button> : null}
      {open ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => setStatus("declined")}>{t("decline")}</Button> : null}
      {request.status === "declined" ? <Button size="sm" variant="outline" disabled={pending} onClick={() => setStatus("contacted")}>{t("reopen")}</Button> : null}
      {request.status === "converted" ? <p className="flex items-center gap-1 text-sm text-success"><BadgeCheckIcon className="size-4" aria-hidden />{t("converted")}</p> : null}
    </div>
  </article>;
}

function PlanBadge({ state }: { state: ReturnType<typeof trialState> }) {
  const t = useTranslations("platform.trial");
  if (!state.onTrial) return <Badge variant="secondary">{t("paid")}</Badge>;
  if (state.expired) return <Badge variant="destructive">{t("expired")}</Badge>;
  return <Badge variant={trialUrgent(state) ? "destructive" : "outline"}><HourglassIcon aria-hidden />{t("daysLeft", { days: state.daysLeft ?? 0 })}</Badge>;
}

function ActivationProgress({ clinic }: { clinic: PlatformClinic }) {
  const t = useTranslations("platform.activation");
  const done = ACTIVATION_KEYS.filter((key) => clinic.activation[key]).length;
  const total = ACTIVATION_KEYS.length;
  return <section className="mt-4 rounded-xl border bg-muted/25 p-3" aria-label={t("title")}>
    <div className="flex items-center justify-between gap-3 text-sm">
      <p className="font-medium">{done === total ? t("complete") : t("title")}</p>
      <p className="shrink-0 tabular-nums text-muted-foreground">{t("progress", { done, total })}</p>
    </div>
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
      <div className="h-full rounded-full bg-primary" style={{ width: `${done / total * 100}%` }} />
    </div>
    <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
      {ACTIVATION_KEYS.map((key) => <li key={key} className={`flex items-center gap-2 text-xs ${clinic.activation[key] ? "text-muted-foreground" : ""}`}>
        {clinic.activation[key]
          ? <CheckCircle2Icon className="size-3.5 shrink-0 text-success" aria-hidden />
          : <CircleIcon className="size-3.5 shrink-0" aria-hidden />}
        <span className={clinic.activation[key] ? "line-through" : ""}>{t(`items.${key}`)}</span>
      </li>)}
    </ul>
  </section>;
}

function ReferralFacts({ clinicId, referral }: { clinicId: string; referral: ClinicReferral }) {
  const t = useTranslations("platform.referral");
  const [pending, start] = useTransition();
  const by = referral.referredBy;
  const reward = () => start(async () => {
    const result = await rewardReferrerAction(clinicId);
    if (result.ok) toast.success(t("rewardDone")); else toast.error(t("rewardFailed"));
  });
  return <div className="mt-3 space-y-1.5 text-sm">
    {by ? <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1"><GiftIcon className="size-3.5" aria-hidden />{t("referredBy", { clinic: by.referrerName })}</span>
      {by.reward
        ? <Badge variant="secondary">{t(by.reward.appliedAs === "credit" ? "rewardedCredit" : "rewardedTrial", { days: by.reward.days })}</Badge>
        : <Button size="sm" variant="outline" disabled={pending} onClick={reward}>{t("reward", { days: REFERRAL_REWARD_DAYS, clinic: by.referrerName })}</Button>}
    </div> : null}
    {referral.requests ? <p className="text-muted-foreground">{t("brought", { requests: referral.requests, joined: referral.joined })}</p> : null}
    {referral.creditDays ? <p className="text-muted-foreground">{t("creditOwed", { days: referral.creditDays })}</p> : null}
  </div>;
}

function ClinicCard({ clinic, plans, state, subscription, history, now, referral }: {
  clinic: PlatformClinic;
  plans: SubscriptionPlan[];
  state: ReturnType<typeof trialState>;
  subscription: ReturnType<typeof subscriptionState>;
  history: SubscriptionHistoryItem[];
  now: Date;
  referral: ClinicReferral | null;
}) {
  const t = useTranslations("platform");
  const format = useFormatter();
  const locale = useLocale();
  const activePlans = plans.filter((plan) => plan.active);
  const [dialog, setDialog] = useState<null | "plan" | "modules" | "specialties" | "ownerPassword" | "extend" | "payment" | "period" | "history" | "active" | "suspended" | "revoked">(null);
  const [resetCopied, setResetCopied] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState(clinic.subscription.plan?.versionId ?? activePlans[0]?.versionId ?? "");
  const selectedPlan = activePlans.find((plan) => plan.versionId === selectedPlanId) ?? null;
  const close = (message: string) => (result: ActionState) => { if (result.ok) { setDialog(null); toast.success(message); } return result; };
  const [modulesState, modulesAction] = useActionState(async (previous: ActionState, formData: FormData) =>
    close(t("modulesUpdated"))(await updateClinicModulesAction(clinic.id, previous, formData)), initialActionState);
  const [specialtiesState, specialtiesAction] = useActionState(async (previous: ActionState, formData: FormData) =>
    close(t("specialtiesUpdated"))(await updateClinicSpecialtiesAction(clinic.id, previous, formData)), initialActionState);
  const [extendState, extendAction] = useActionState(async (previous: ActionState, formData: FormData) =>
    close(t("trial.extended"))(await extendTrialAction(clinic.id, previous, formData)), initialActionState);
  const [paymentState, paymentAction] = useActionState(async (previous: ActionState, formData: FormData) =>
    close(t("subscription.paymentSaved"))(await recordSubscriptionPaymentAction(clinic.id, previous, formData)), initialActionState);
  const [periodState, periodAction] = useActionState(async (previous: ActionState, formData: FormData) =>
    close(t("subscription.periodSaved"))(await adjustSubscriptionPeriodAction(clinic.id, previous, formData)), initialActionState);
  const [activeState, activeAction] = useActionState(async (previous: ActionState, formData: FormData) =>
    close(t("subscription.accessSaved"))(await setSubscriptionAccessAction(clinic.id, "active", previous, formData)), initialActionState);
  const [suspendedState, suspendedAction] = useActionState(async (previous: ActionState, formData: FormData) =>
    close(t("subscription.accessSaved"))(await setSubscriptionAccessAction(clinic.id, "suspended", previous, formData)), initialActionState);
  const [revokedState, revokedAction] = useActionState(async (previous: ActionState, formData: FormData) =>
    close(t("subscription.accessSaved"))(await setSubscriptionAccessAction(clinic.id, "revoked", previous, formData)), initialActionState);
  const [planState, planAction] = useActionState(async (previous: ActionState, formData: FormData) =>
    close(t("planCatalog.assigned"))(await assignSubscriptionPlanAction(clinic.id, previous, formData)), initialActionState);
  const [ownerResetState, ownerResetAction] = useActionState(async (previous: ActionState, formData: FormData) => {
    setResetCopied(false);
    return createOwnerPasswordResetAction(clinic.id, previous, formData);
  }, initialActionState);
  const ownerResetPath = (ownerResetState.data as { path?: string } | undefined)?.path;
  const ownerResetUrl = ownerResetPath && typeof location !== "undefined" ? `${location.origin}${ownerResetPath}` : ownerResetPath;
  const u = clinic.usage;
  const date = (value: string) => format.dateTime(new Date(`${value}T12:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const today = todayInZone(clinic.timezone, now);
  const renewalStartsOn = clinic.subscription.paidUntil && clinic.subscription.paidUntil >= today ? addDays(clinic.subscription.paidUntil, 1) : today;
  const renewalPaidUntil = addDays(renewalStartsOn, 29);
  const accessTone = clinic.subscription.access === "active" ? "bg-success" : clinic.subscription.access === "suspended" ? "bg-warning" : "bg-destructive";
  return <article className="rounded-xl border bg-card p-5">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><h3 className="font-semibold" dir="auto">{clinic.name}</h3><p className="text-sm text-muted-foreground"><bdi>{clinic.ownerName}</bdi> · <bdi>{clinic.ownerEmail}</bdi></p><SpecialtyList specialties={clinic.practiceSpecialties} className="mt-0.5 block text-sm" /></div>
      <div className="flex flex-col items-end gap-1"><PlanBadge state={state} />{clinic.status !== "active" ? <Badge variant="outline">{t(`statuses.${clinic.status}`)}</Badge> : null}</div>
    </div>
    {state.onTrial && state.endsAt ? <p className="mt-2 text-xs text-muted-foreground">{t("trial.endsOn", { date: format.dateTime(state.endsAt, { dateStyle: "medium" }) })}</p> : null}
    {!state.onTrial ? <section className="mt-4 border-y py-3" aria-label={t("subscription.title")}>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium"><span className={`size-2 rounded-full ${accessTone}`} aria-hidden />{t(`subscription.access.${clinic.subscription.access}`)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {clinic.subscription.startsOn && clinic.subscription.paidUntil
              ? t("subscription.period", { from: date(clinic.subscription.startsOn), to: date(clinic.subscription.paidUntil) })
              : t("subscription.unbounded")}
          </p>
          {clinic.subscription.accessReason ? <p className="mt-1 text-xs text-muted-foreground" dir="auto">{clinic.subscription.accessReason}</p> : null}
        </div>
        <div className="text-start sm:text-end">
          {subscription.expired ? <p className="text-sm font-medium text-destructive">{t("subscription.expired")}</p>
            : subscription.daysLeft !== null ? <p className="text-sm tabular-nums">{t("subscription.daysLeft", { days: subscription.daysLeft })}</p>
              : <p className="text-sm text-muted-foreground">{t("subscription.reviewDates")}</p>}
          <p className="mt-1 text-xs text-muted-foreground">{t("subscription.historyCount", { count: history.length })}</p>
        </div>
      </div>
      <div className="mt-3 border-t pt-3">
        <p className="text-sm font-medium">{clinic.subscription.plan ? <bdi>{clinic.subscription.plan.names[(locale === "ar" || locale === "en") ? locale : "fr"]}</bdi> : t("planCatalog.noPlan")}</p>
        <div className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {SUBSCRIPTION_LIMIT_KEYS.map((key) => {
            const limit = clinic.subscription.limits[key];
            const used = clinic.usage[key];
            return <p key={key} className={`flex justify-between gap-3 text-xs ${limit && used >= limit ? "text-warning-foreground" : "text-muted-foreground"}`}>
              <span>{t(`planCatalog.limits.${key}`)}</span>
              <span className="tabular-nums"><bdi dir="ltr">{limit ? `${used} / ${limit}` : `${used} / ∞`}</bdi></span>
            </p>;
          })}
        </div>
      </div>
    </section> : null}
    <p className="mt-3 text-sm">{t("usage.line", { patients: u.patients, appointments: u.appointments30d, invoices: u.invoices30d })}</p>
    <p className="text-xs text-muted-foreground">{u.lastActivityAt ? t("usage.lastActivity", { when: format.relativeTime(u.lastActivityAt, now) }) : t("usage.noActivity")}</p>
    {referral ? <ReferralFacts clinicId={clinic.id} referral={referral} /> : null}
    {state.onTrial ? <ActivationProgress clinic={clinic} /> : null}
    <div className="mt-3 flex flex-wrap gap-1.5">{clinic.enabledModules.filter((m) => m !== "core").map((module) => <Badge key={module} variant="secondary">{t(`modules.${module}.name`)}</Badge>)}</div>
    <div className="mt-4 flex flex-wrap gap-2">
      {activePlans.length ? <Button variant="outline" size="sm" onClick={() => setDialog("plan")}><Layers3Icon />{t("planCatalog.assign")}</Button> : null}
      <Button variant="outline" size="sm" onClick={() => setDialog("modules")}><Settings2Icon />{t("manageModules")}</Button>
      <Button variant="outline" size="sm" onClick={() => setDialog("specialties")}><StethoscopeIcon />{t("manageSpecialties")}</Button>
      <Button variant="outline" size="sm" onClick={() => { setResetCopied(false); setDialog("ownerPassword"); }}><KeyRoundIcon />{t("ownerPassword.button")}</Button>
      <Button variant="outline" size="sm" onClick={() => setDialog("extend")}><HourglassIcon />{state.onTrial ? t("trial.extend") : t("trial.start")}</Button>
      <Button size="sm" onClick={() => setDialog("payment")}><BanknoteIcon />{t("subscription.recordPayment")}</Button>
      {!state.onTrial ? <Button variant="outline" size="sm" onClick={() => setDialog("period")}><CalendarClockIcon />{t("subscription.adjustPeriod")}</Button> : null}
      {history.length ? <Button variant="ghost" size="sm" onClick={() => setDialog("history")}><HistoryIcon />{t("subscription.history")}</Button> : null}
      {clinic.subscription.access !== "active" ? <Button variant="outline" size="sm" onClick={() => setDialog("active")}><PlayCircleIcon />{t("subscription.reactivate")}</Button> : null}
      {clinic.subscription.access === "active" ? <Button variant="outline" size="sm" onClick={() => setDialog("suspended")}><PauseCircleIcon />{t("subscription.suspend")}</Button> : null}
      {clinic.subscription.access !== "revoked" ? <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setDialog("revoked")}><ShieldXIcon />{t("subscription.revoke")}</Button> : null}
    </div>
    <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) setDialog(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        {dialog === "plan" ? <>
          <DialogHeader><DialogTitle>{t("planCatalog.assignTitle", { clinic: clinic.name })}</DialogTitle><DialogDescription>{t("planCatalog.assignHint")}</DialogDescription></DialogHeader>
          <form action={planAction} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><FormError error={planState.error} /></div>
            <SelectField fieldClassName="sm:col-span-2" label={t("planCatalog.plan")} name="planVersionId" value={selectedPlanId} onChange={(event) => setSelectedPlanId(event.target.value)} error={planState.fieldErrors?.planVersionId} options={activePlans.map((plan) => ({ value: plan.versionId, label: `${plan.names[(locale === "ar" || locale === "en") ? locale : "fr"]} · v${plan.version}` }))} />
            <div key={selectedPlanId} className="sm:col-span-2"><PlanLimitFields limits={selectedPlan?.limits ?? {}} state={planState} /></div>
            <TextField fieldClassName="sm:col-span-2" label={t("planCatalog.reason")} name="reason" required defaultValue={planState.values?.reason} error={planState.fieldErrors?.reason} />
            <SubmitButton className="sm:col-span-2">{t("planCatalog.confirmAssign")}</SubmitButton>
          </form>
        </> : null}
        {dialog === "modules" ? <>
          <DialogHeader><DialogTitle>{t("manageClinic", { clinic: clinic.name })}</DialogTitle><DialogDescription>{t("enforcementHint")}</DialogDescription></DialogHeader>
          <form action={modulesAction} className="space-y-4"><FormError error={modulesState.error} /><ModuleChoices selected={clinic.enabledModules} /><SubmitButton className="w-full">{t("saveModules")}</SubmitButton></form>
        </> : null}
        {dialog === "specialties" ? <>
          <DialogHeader><DialogTitle>{t("specialtiesTitle", { clinic: clinic.name })}</DialogTitle><DialogDescription>{t("specialtiesHint")}</DialogDescription></DialogHeader>
          <form action={specialtiesAction} className="space-y-4"><FormError error={specialtiesState.error} /><SpecialtyPicker defaultValue={clinic.practiceSpecialties} error={specialtiesState.fieldErrors?.practiceSpecialties} /><SubmitButton className="w-full">{t("saveSpecialties")}</SubmitButton></form>
        </> : null}
        {dialog === "ownerPassword" ? <>
          <DialogHeader><DialogTitle>{t("ownerPassword.title", { owner: clinic.ownerName })}</DialogTitle><DialogDescription>{t("ownerPassword.hint")}</DialogDescription></DialogHeader>
          {ownerResetUrl ? <div className="rounded-xl border border-success/40 bg-success/10 p-4">
            <p className="flex items-center gap-2 font-medium"><CheckIcon className="size-4" aria-hidden />{t("ownerPassword.created")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("ownerPassword.shareHint")}</p>
            <code className="mt-3 block break-all rounded-lg bg-background p-3 text-xs" dir="ltr">{ownerResetUrl}</code>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => navigator.clipboard.writeText(ownerResetUrl).then(() => setResetCopied(true))}><CopyIcon />{resetCopied ? t("copied") : t("copy")}</Button>
              <form action={ownerResetAction}><SubmitButton variant="ghost"><KeyRoundIcon />{t("ownerPassword.replace")}</SubmitButton></form>
            </div>
          </div> : <form action={ownerResetAction} className="space-y-4">
            <FormError error={ownerResetState.error} />
            <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
              <input type="checkbox" name="resetMfa" className="mt-0.5 size-4 accent-primary" />
              <span><span className="block font-medium">{t("ownerPassword.resetMfa")}</span><span className="mt-0.5 block text-xs text-muted-foreground">{t("ownerPassword.resetMfaHint")}</span></span>
            </label>
            <SubmitButton className="w-full"><KeyRoundIcon />{t("ownerPassword.create")}</SubmitButton>
          </form>}
        </> : null}
        {dialog === "extend" ? <>
          <DialogHeader><DialogTitle>{state.onTrial ? t("trial.extend") : t("trial.start")}</DialogTitle><DialogDescription>{t("trial.extendHint")}</DialogDescription></DialogHeader>
          <form action={extendAction} className="space-y-4"><FormError error={extendState.error} />
            <SelectField label={t("trial.addDays")} name="days" defaultValue="14" options={EXTEND_CHOICES.map((d) => ({ value: String(d), label: t("trial.daysOption", { days: d }) }))} />
            <SubmitButton className="w-full">{t("trial.save")}</SubmitButton>
          </form>
        </> : null}
        {dialog === "payment" ? <>
          <DialogHeader><DialogTitle>{t("subscription.recordPayment")}</DialogTitle><DialogDescription>{t("subscription.paymentHint", { clinic: clinic.name })}</DialogDescription></DialogHeader>
          <form action={paymentAction} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><FormError error={paymentState.error} /></div>
            <TextField label={t("subscription.amount")} name="amount" inputMode="decimal" required defaultValue={paymentState.values?.amount} error={paymentState.fieldErrors?.amount} />
            <TextField label={t("subscription.currency")} name="currency" dir="ltr" required defaultValue={paymentState.values?.currency ?? "DZD"} error={paymentState.fieldErrors?.currency} />
            <SelectField label={t("subscription.method")} name="method" defaultValue={paymentState.values?.method ?? "ccp"} options={["ccp", "baridimob", "bank_transfer", "cash", "other"].map((value) => ({ value, label: t(`subscription.methods.${value}`) }))} />
            <TextField label={t("subscription.receivedOn")} name="receivedOn" type="date" required defaultValue={paymentState.values?.receivedOn ?? today} error={paymentState.fieldErrors?.receivedOn} />
            <TextField label={t("subscription.startsOn")} name="startsOn" type="date" required defaultValue={paymentState.values?.startsOn ?? renewalStartsOn} error={paymentState.fieldErrors?.startsOn} />
            <TextField label={t("subscription.paidUntil")} name="paidUntil" type="date" required defaultValue={paymentState.values?.paidUntil ?? renewalPaidUntil} error={paymentState.fieldErrors?.paidUntil} />
            <TextField label={t("subscription.reference")} name="reference" defaultValue={paymentState.values?.reference} />
            <TextField label={t("subscription.note")} name="note" defaultValue={paymentState.values?.note} />
            <SubmitButton className="sm:col-span-2">{t("subscription.savePayment")}</SubmitButton>
          </form>
        </> : null}
        {dialog === "period" ? <>
          <DialogHeader><DialogTitle>{t("subscription.adjustPeriod")}</DialogTitle><DialogDescription>{t("subscription.periodHint")}</DialogDescription></DialogHeader>
          <form action={periodAction} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><FormError error={periodState.error} /></div>
            <TextField label={t("subscription.startsOn")} name="startsOn" type="date" required defaultValue={periodState.values?.startsOn ?? clinic.subscription.startsOn ?? today} error={periodState.fieldErrors?.startsOn} />
            <TextField label={t("subscription.paidUntil")} name="paidUntil" type="date" required defaultValue={periodState.values?.paidUntil ?? clinic.subscription.paidUntil ?? addDays(today, 29)} error={periodState.fieldErrors?.paidUntil} />
            <TextField fieldClassName="sm:col-span-2" label={t("subscription.reason")} name="reason" required defaultValue={periodState.values?.reason} error={periodState.fieldErrors?.reason} />
            <SubmitButton className="sm:col-span-2">{t("subscription.savePeriod")}</SubmitButton>
          </form>
        </> : null}
        {dialog === "history" ? <>
          <DialogHeader><DialogTitle>{t("subscription.history")}</DialogTitle><DialogDescription>{t("subscription.historyHint", { clinic: clinic.name })}</DialogDescription></DialogHeader>
          <ol className="divide-y rounded-xl border">
            {history.map((event) => <li key={event.id} className="p-4">
              <div className="flex items-start justify-between gap-3"><p className="font-medium">{t(`subscription.events.${event.action}`)}</p><time className="shrink-0 text-xs tabular-nums text-muted-foreground">{format.dateTime(event.occurredAt, { dateStyle: "medium", timeStyle: "short" })}</time></div>
              {event.payment ? <p className="mt-1 text-sm">{formatMoney(event.payment.amountMinor, event.payment.currency, locale)} · {t(`subscription.methods.${event.payment.method}`)}{event.payment.reference ? <> · <bdi>{event.payment.reference}</bdi></> : null}</p> : null}
              {event.newStartsOn && event.newPaidUntil ? <p className="mt-1 text-sm text-muted-foreground">{t("subscription.period", { from: date(event.newStartsOn), to: date(event.newPaidUntil) })}</p> : null}
              {event.reason ? <p className="mt-1 text-sm text-muted-foreground" dir="auto">{event.reason}</p> : null}
              <p className="mt-1 text-xs text-muted-foreground"><bdi>{event.actorName}</bdi></p>
            </li>)}
          </ol>
        </> : null}
        {dialog === "active" || dialog === "suspended" || dialog === "revoked" ? <>
          <DialogHeader><DialogTitle>{t(`subscription.dialog.${dialog}.title`)}</DialogTitle><DialogDescription>{t(`subscription.dialog.${dialog}.hint`, { clinic: clinic.name })}</DialogDescription></DialogHeader>
          <form action={dialog === "active" ? activeAction : dialog === "suspended" ? suspendedAction : revokedAction} className="space-y-4">
            <FormError error={(dialog === "active" ? activeState : dialog === "suspended" ? suspendedState : revokedState).error} />
            <TextField label={t("subscription.reason")} name="reason" required error={(dialog === "active" ? activeState : dialog === "suspended" ? suspendedState : revokedState).fieldErrors?.reason} />
            <SubmitButton variant={dialog === "revoked" ? "destructive" : "default"} className="w-full">{t(`subscription.dialog.${dialog}.confirm`)}</SubmitButton>
          </form>
        </> : null}
      </DialogContent>
    </Dialog>
  </article>;
}
