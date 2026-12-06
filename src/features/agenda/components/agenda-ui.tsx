"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatPhone } from "@/lib/phone";
import { useTranslations } from "next-intl";
import { ArrowRightLeftIcon, BellRingIcon, CalendarPlusIcon, Clock3Icon, FileTextIcon, Loader2Icon, MoveIcon, PlusIcon, SearchIcon, SirenIcon, UserRoundIcon } from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { toast } from "sonner";
import { FormError, SelectField, SubmitButton, TextAreaField, TextField, useErrorText } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { initialActionState, type ActionState } from "@/lib/action-state";
import { cn } from "@/lib/utils";
import { useClinicalResourceLabels } from "@/components/app/clinical-resource";
import { appointmentStatus, TONE_DOT, TONE_TEXT } from "../status";
import {
  cancelAppointmentAction,
  callQueueAction,
  confirmationAction,
  createAppointmentAction,
  rescheduleAppointmentAction,
  searchAgendaPatientsAction,
  queueChairAction,
  queuePriorityAction,
  transferQueueAction,
  visitStatusAction,
} from "../actions";
import { withTitle } from "@/lib/person-name";

export type Setup = {
  providers: Array<{ value: string; label: string }>;
  chairs: Array<{ value: string; label: string }>;
  types: Array<{ value: string; label: string; durationMin: number }>;
};

export type QueueSetup = {
  sites: Array<{ value: string; label: string }>;
  chairs: Array<{ value: string; label: string; branchId: string }>;
  providers: Array<{ value: string; label: string; branchIds: string[] | null }>;
};

type PatientResult = Awaited<ReturnType<typeof searchAgendaPatientsAction>>[number];

export type AppointmentViewItem = {
  id: string;
  patientId: string;
  patientName: string;
  patientNumber: string;
  phone: string | null;
  providerId: string;
  branchId: string;
  providerName: string;
  providerTitle: string | null;
  providerAgendaColor: string;
  chairName: string | null;
  typeName: string | null;
  typeColor: string | null;
  startTime: string;
  endTime: string;
  schedulingStatus: "requested" | "booked" | "cancelled" | "no_show";
  confirmationStatus: "pending" | "confirmed" | "declined" | "reschedule_requested";
  visitStatus: "not_arrived" | "arrived" | "waiting" | "in_treatment" | "completed";
  notes: string | null;
  version: number;
  chairId: string | null;
  typeId: string | null;
  /** Clinic-local YYYY-MM-DD of the start. */
  date: string;
  durationMin: number;
  waitingSince: string | null;
  queuePriority: "standard" | "urgent";
  queuePriorityReason: string | null;
  queueChairId: string | null;
  queueChairName: string | null;
  lastCalledAt: string | null;
  callCount: number;
  /** Today, not arrived, start time passed (computed by the page from the clinic's clock). */
  late?: boolean;
};

/** Picking an appointment type fills in its default duration (still editable). */
function typeDurationSync(setup: Setup) {
  return (event: React.FormEvent<HTMLFormElement>) => {
    const target = event.target as HTMLSelectElement;
    if (target.name !== "appointmentTypeId") return;
    const type = setup.types.find((x) => x.value === target.value);
    const duration = event.currentTarget.elements.namedItem("durationMin") as HTMLInputElement | null;
    if (type && duration) duration.value = String(type.durationMin);
  };
}

/** `patient`: preselected when coming from a patient file ("Prendre rendez-vous"); the form then opens directly. */
export function NewAppointmentButton({ setup, date, patient = null }: { setup: Setup; date: string; patient?: PatientResult | null }) {
  const t = useTranslations("agenda");
  const router = useRouter();
  const [open, setOpen] = useState(patient !== null);
  const change = (next: boolean) => {
    setOpen(next);
    // Drop ?patient= once used, so a refresh does not reopen the form.
    if (!next && patient) router.replace(`/agenda?date=${date}`);
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <CalendarPlusIcon aria-hidden />
        {t("new")}
      </Button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("new")}</DialogTitle>
            <DialogDescription>{t("newHint")}</DialogDescription>
          </DialogHeader>
          {open ? <AppointmentForm setup={setup} date={date} initialPatient={patient} close={() => change(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AppointmentForm({ setup, date, close, initialPatient = null }: { setup: Setup; date: string; close: () => void; initialPatient?: PatientResult | null }) {
  const t = useTranslations("agenda");
  const resource = useClinicalResourceLabels();
  const router = useRouter();
  const [query, setQuery] = useState(initialPatient ? `${initialPatient.firstName} ${initialPatient.lastName}` : "");
  const [results, setResults] = useState<PatientResult[]>([]);
  const [selected, setSelected] = useState<PatientResult | null>(initialPatient);
  const [searching, startSearch] = useTransition();
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await createAppointmentAction(previous, formData);
    if (result.ok) {
      close();
      router.refresh();
      toast.success(t("created"));
    }
    return result;
  }, initialActionState);

  useEffect(() => {
    if (query.trim().length < 2 || selected) {
      return;
    }
    const timer = window.setTimeout(() => {
      startSearch(async () => setResults(await searchAgendaPatientsAction(query)));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, selected]);

  const values = state.values ?? {};
  const errors = state.fieldErrors ?? {};
  const firstType = setup.types[0];
  return (
    <form action={action} onChange={typeDurationSync(setup)} className="space-y-4" noValidate>
      <FormError error={state.error} />
      <div className="grid gap-1.5">
        <Label htmlFor="appointment-patient-search">{t("patient")} <span className="text-destructive">*</span></Label>
        {selected ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 p-3">
            <span className="min-w-0">
              <span className="block truncate font-medium"><bdi>{selected.firstName} {selected.lastName}</bdi></span>
              <span className="block text-xs text-muted-foreground"><bdi>{selected.patientNumber}</bdi></span>
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={() => { setSelected(null); setQuery(""); setResults([]); }}>
              {t("changePatient")}
            </Button>
          </div>
        ) : (
          <div className="relative">
            <SearchIcon className="absolute start-3 top-3 size-4 text-muted-foreground" aria-hidden />
            <Input
              id="appointment-patient-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("patientSearch")}
              className="ps-9"
              autoComplete="off"
            />
            {query.trim().length >= 2 ? (
              <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg">
                {searching ? <p className="p-3 text-sm text-muted-foreground">{t("searching")}</p> : results.length ? results.map((patient) => (
                  <button
                    key={patient.id}
                    type="button"
                    className="flex w-full items-center justify-between gap-3 rounded-md p-2 text-start hover:bg-accent"
                    onClick={() => { setSelected(patient); setQuery(`${patient.firstName} ${patient.lastName}`); }}
                  >
                    <span><bdi>{patient.firstName} {patient.lastName}</bdi></span>
                    <span className="text-xs text-muted-foreground"><bdi>{patient.patientNumber}</bdi></span>
                  </button>
                )) : <p className="p-3 text-sm text-muted-foreground">{t("noPatient")}</p>}
              </div>
            ) : null}
          </div>
        )}
        <input type="hidden" name="patientId" value={selected?.id ?? values.patientId ?? ""} />
        {errors.patientId ? <p className="text-xs font-medium text-destructive">{t("errors.patientUnavailable")}</p> : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("date")} name="date" type="date" required defaultValue={values.date ?? date} error={errors.date} />
        <TextField label={t("time")} name="time" type="time" required defaultValue={values.time ?? "09:00"} error={errors.time} />
        <SelectField label={t("provider")} name="providerId" required defaultValue={values.providerId ?? setup.providers[0]?.value} options={setup.providers} error={errors.providerId} />
        <SelectField label={resource.singular} name="chairId" required defaultValue={values.chairId ?? setup.chairs[0]?.value} options={setup.chairs} error={errors.chairId} />
        <SelectField label={t("type")} name="appointmentTypeId" required defaultValue={values.appointmentTypeId ?? firstType?.value} options={setup.types} error={errors.appointmentTypeId} />
        <TextField label={t("duration")} name="durationMin" type="number" min={5} max={480} step={5} required defaultValue={values.durationMin ?? String(firstType?.durationMin ?? 30)} error={errors.durationMin} />
      </div>
      <TextAreaField label={t("notes")} name="notes" optionalLabel rows={2} defaultValue={values.notes} error={errors.notes} hint={t("notesHint")} />
      <div className="flex items-start gap-3 rounded-lg border p-3">
        <Checkbox id="outside-hours" name="outsideHoursOverride" defaultChecked={values.outsideHoursOverride === "on"} />
        <Label htmlFor="outside-hours" className="font-normal">
          {t("outsideHoursOverride")}
          <span className="mt-0.5 block text-xs text-muted-foreground">{t("outsideHoursHint")}</span>
        </Label>
      </div>
      <SubmitButton className="w-full" disabled={!selected}>{t("book")}</SubmitButton>
    </form>
  );
}

const NEXT_VISIT: Record<AppointmentViewItem["visitStatus"], AppointmentViewItem["visitStatus"] | null> = {
  not_arrived: "arrived",
  arrived: "waiting",
  waiting: "in_treatment",
  in_treatment: "completed",
  completed: null,
};

export function AppointmentCard({ item, canManage, reception = false, setup, queueSetup }: { item: AppointmentViewItem; canManage: boolean; reception?: boolean; setup?: Setup; queueSetup?: QueueSetup }) {
  const t = useTranslations("agenda");
  const resource = useClinicalResourceLabels();
  const tr = useTranslations();
  const [moving, setMoving] = useState(false);
  const errorText = useErrorText();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const next = NEXT_VISIT[item.visitStatus];
  const done = item.visitStatus === "completed";
  const run = (task: () => Promise<ActionState>) => start(async () => {
    const result = await task();
    if (result.error) toast.error(errorText(result.error));
    else router.refresh();
  });
  return (
    <div className={cn("min-w-0", reception && "p-3 sm:p-4")}>
      <div className={cn(reception && "grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto]")}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(
            "flex w-full items-start gap-3 text-start transition-colors duration-150 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            reception ? "rounded-lg px-2 py-2 sm:px-3" : "rounded-lg p-3",
          )}
        >
          <span className={cn("w-14 shrink-0 tabular-nums", done && "opacity-60")}>
            <bdi dir="ltr" className="block text-base leading-6 font-medium">{item.startTime}</bdi>
            <bdi dir="ltr" className="block text-xs text-muted-foreground">{item.endTime}</bdi>
          </span>
          <span className={cn("min-w-0 flex-1", done && "opacity-60")}>
            <span className="block truncate leading-6 font-medium"><bdi>{item.patientName}</bdi></span>
            {item.typeName || item.chairName ? (
              <span className="block truncate text-xs text-muted-foreground">
                {[item.typeName, item.chairName].filter(Boolean).map((part, index) => <span key={index}>{index ? " · " : null}<bdi>{part}</bdi></span>)}
              </span>
            ) : null}
            {item.queuePriority === "urgent" ? (
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {item.queuePriority === "urgent" ? <Badge variant="destructive"><SirenIcon aria-hidden />{t("queue.urgent")}</Badge> : null}
              </span>
            ) : null}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-0.5 pt-0.5">
            <AppointmentStatus item={item} />
            {item.waitingSince && (item.visitStatus === "arrived" || item.visitStatus === "waiting") ? <WaitingElapsed since={item.waitingSince} /> : null}
          </span>
        </button>
        {/* Reception desk: the next step in one tap (arrival, waiting room, treatment, done) without opening the card. */}
        {reception && canManage && next ? (
          <Button size="sm" variant="outline" className="w-full sm:mt-2 sm:w-auto" disabled={pending} onClick={() => run(() => visitStatusAction(item.id, next))}>
            {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
            {t(`visitAction.${next}`)}
          </Button>
        ) : null}
      </div>
      {reception && canManage && queueSetup && (item.visitStatus === "arrived" || item.visitStatus === "waiting") ? (
        <QueueControls item={item} setup={queueSetup} />
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("details")}</DialogTitle>
            <DialogDescription><bdi dir="ltr">{item.startTime}–{item.endTime}</bdi> · <bdi>{withTitle(item.providerTitle, item.providerName)}</bdi></DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg border p-3">
              <Link href={`/patients/${item.patientId}`} className="font-semibold hover:underline"><bdi>{item.patientName}</bdi></Link>
              <p className="text-xs text-muted-foreground"><bdi>{item.patientNumber}</bdi>{item.phone ? <> · <bdi dir="ltr">{formatPhone(item.phone)}</bdi></> : null}</p>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div><dt className="text-xs text-muted-foreground">{t("type")}</dt><dd><bdi>{item.typeName ?? t("noType")}</bdi></dd></div>
                <div><dt className="text-xs text-muted-foreground">{resource.singular}</dt><dd><bdi>{item.chairName ?? resource.none}</bdi></dd></div>
              </dl>
              {item.notes ? <p className="mt-3 whitespace-pre-line rounded-md bg-muted p-2 text-sm" dir="auto">{item.notes}</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <AppointmentStatus item={item} />
              {item.visitStatus !== "not_arrived" ? <span className="text-xs text-muted-foreground">{t(`confirmation.${item.confirmationStatus}`)}</span> : null}
            </div>
            {canManage ? (
              <div className="space-y-3 border-t pt-4">
                {item.confirmationStatus !== "confirmed" && item.visitStatus === "not_arrived" ? (
                  <Button disabled={pending} onClick={() => run(() => confirmationAction(item.id, "confirmed"))}>{t("confirm")}</Button>
                ) : null}
                {next ? (
                  <Button disabled={pending} onClick={() => run(() => visitStatusAction(item.id, next))}>
                    {t(`visitAction.${next}`)}
                  </Button>
                ) : null}
                {item.visitStatus === "in_treatment" || item.visitStatus === "completed" ? (
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="mb-2 text-xs font-medium text-muted-foreground">{t("afterVisit")}</p>
                    <div className="flex flex-wrap gap-2">
                      <ButtonLink href={`/patients/${item.patientId}/procedures/new`} variant="outline" size="sm">
                        <PlusIcon aria-hidden />
                        {tr("procedures.add")}
                      </ButtonLink>
                      <ButtonLink href={`/patients/${item.patientId}/billing/new`} variant="outline" size="sm">
                        <FileTextIcon aria-hidden />
                        {tr("billing.bill")}
                      </ButtonLink>
                    </div>
                  </div>
                ) : null}
                {item.visitStatus === "not_arrived" && setup && !moving ? (
                  <Button variant="outline" onClick={() => setMoving(true)}>
                    <MoveIcon aria-hidden />
                    {t("reschedule")}
                  </Button>
                ) : null}
                {moving && setup ? <RescheduleForm item={item} setup={setup} close={() => { setMoving(false); setOpen(false); }} /> : null}
                {item.visitStatus === "not_arrived" ? (
                  <div className="flex flex-wrap gap-2">
                    <CancelButton appointmentId={item.id} kind="cancelled" onDone={() => { setOpen(false); router.refresh(); }} />
                    <CancelButton appointmentId={item.id} kind="no_show" onDone={() => { setOpen(false); router.refresh(); }} />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** One coloured dot and one word: what matters about this appointment right now. */
export function AppointmentStatus({ item }: { item: Pick<AppointmentViewItem, "confirmationStatus" | "visitStatus" | "late"> }) {
  const t = useTranslations("agenda");
  const status = appointmentStatus(item);
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap", TONE_TEXT[status.tone])}>
      <span className={cn("size-2 shrink-0 rounded-full", TONE_DOT[status.tone])} aria-hidden />
      {t(status.key as never)}
    </span>
  );
}

function WaitingElapsed({ since }: { since: string }) {
  const t = useTranslations("agenda.queue");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const minutes = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs tabular-nums", minutes >= 30 ? "font-medium text-destructive" : "text-muted-foreground")}>
      <Clock3Icon className="size-3.5" aria-hidden />{t("elapsed", { minutes })}
    </span>
  );
}

function QueueControls({ item, setup }: { item: AppointmentViewItem; setup: QueueSetup }) {
  const t = useTranslations("agenda.queue");
  const resource = useClinicalResourceLabels();
  const errorText = useErrorText();
  const router = useRouter();
  const [chairId, setChairId] = useState(item.queueChairId ?? "");
  const [pending, start] = useTransition();
  const chairs = setup.chairs.filter((chair) => chair.branchId === item.branchId);
  const run = (task: () => Promise<ActionState>, success?: string) => start(async () => {
    const result = await task();
    if (result.error) toast.error(errorText(result.error));
    else {
      if (success) toast.success(success);
      router.refresh();
    }
  });
  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      <div className="flex items-center gap-2">
        <select
          aria-label={resource.singular}
          value={chairId}
          onChange={(event) => setChairId(event.target.value)}
          className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
        >
          <option value="">{resource.unassigned}</option>
          {chairs.map((chair) => <option key={chair.value} value={chair.value}>{chair.label}</option>)}
        </select>
        <Button size="sm" variant="outline" disabled={pending || chairId === (item.queueChairId ?? "")} onClick={() => run(() => queueChairAction(item.id, chairId || null), t("assigned"))}>
          {t("assign")}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          size="sm"
          disabled={pending || item.visitStatus !== "waiting" || !item.queueChairId}
          onClick={() => run(() => callQueueAction(item.id), t(item.callCount ? "recalled" : "called"))}
        >
          <BellRingIcon aria-hidden />
          {t(item.callCount ? "recall" : "call")}
        </Button>
        <PriorityButton item={item} />
        <TransferButton item={item} setup={setup} />
      </div>
      {!item.queueChairId && item.visitStatus === "waiting" ? <p className="text-xs text-muted-foreground">{t("assignBeforeCall")}</p> : null}
      {item.queuePriorityReason ? <p className="text-xs text-muted-foreground" dir="auto">{t("priorityReason")}: {item.queuePriorityReason}</p> : null}
    </div>
  );
}

function PriorityButton({ item }: { item: AppointmentViewItem }) {
  const t = useTranslations("agenda.queue");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const nextPriority = item.queuePriority === "urgent" ? "standard" as const : "urgent" as const;
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await queuePriorityAction(item.id, nextPriority, previous, formData);
    if (result.ok) { setOpen(false); router.refresh(); }
    return result;
  }, initialActionState);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <SirenIcon aria-hidden />{t(nextPriority === "urgent" ? "markUrgent" : "restoreStandard")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(nextPriority === "urgent" ? "markUrgent" : "restoreStandard")}</DialogTitle>
            <DialogDescription>{t("priorityHint")}</DialogDescription>
          </DialogHeader>
          <form action={action} className="space-y-4">
            <FormError error={state.error} />
            <TextAreaField label={t("reason")} name="reason" required rows={3} maxLength={300} defaultValue={state.values?.reason} error={state.fieldErrors?.reason} />
            <SubmitButton className="w-full">{t("savePriority")}</SubmitButton>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TransferButton({ item, setup }: { item: AppointmentViewItem; setup: QueueSetup }) {
  const t = useTranslations("agenda.queue");
  const resource = useClinicalResourceLabels();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [siteId, setSiteId] = useState(item.branchId);
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await transferQueueAction(item.id, previous, formData);
    if (result.ok) { setOpen(false); router.refresh(); }
    return result;
  }, initialActionState);
  const values = state.values ?? {};
  const providers = setup.providers.filter((provider) => !provider.branchIds || provider.branchIds.includes(siteId));
  const chairs = setup.chairs.filter((chair) => chair.branchId === siteId);
  return (
    <>
      <Button size="sm" variant="outline" className="col-span-2" onClick={() => setOpen(true)}>
        <ArrowRightLeftIcon aria-hidden />{t("transfer")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("transfer")}</DialogTitle>
            <DialogDescription>{t("transferHint")}</DialogDescription>
          </DialogHeader>
          <form action={action} className="space-y-4">
            <FormError error={state.error} />
            <SelectField label={t("site")} name="branchId" value={siteId} onChange={(event) => setSiteId(event.target.value)} options={setup.sites} error={state.fieldErrors?.branchId} />
            <SelectField label={t("provider")} name="providerId" defaultValue={values.providerId ?? (providers.some((p) => p.value === item.providerId) ? item.providerId : providers[0]?.value)} options={providers} error={state.fieldErrors?.providerId} />
            <SelectField label={resource.singular} name="chairId" defaultValue={values.chairId ?? (siteId === item.branchId ? item.queueChairId ?? "" : "")} options={chairs} placeholder={resource.unassigned} error={state.fieldErrors?.chairId} />
            <TextAreaField label={t("reason")} name="reason" required rows={3} maxLength={300} defaultValue={values.reason} error={state.fieldErrors?.reason} />
            <SubmitButton className="w-full">{t("confirmTransfer")}</SubmitButton>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RescheduleForm({ item, setup, close }: { item: AppointmentViewItem; setup: Setup; close: () => void }) {
  const t = useTranslations("agenda");
  const resource = useClinicalResourceLabels();
  const router = useRouter();
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await rescheduleAppointmentAction(item.id, item.version, previous, formData);
    if (result.ok) {
      close();
      router.refresh();
      toast.success(t("rescheduled"));
    }
    return result;
  }, initialActionState);
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} onChange={typeDurationSync(setup)} className="space-y-3 rounded-lg border p-3" noValidate>
      <p className="text-xs text-muted-foreground">{t("rescheduleHint")}</p>
      <FormError error={state.error} />
      <input type="hidden" name="patientId" value={item.patientId} />
      <input type="hidden" name="notes" value={v.notes ?? item.notes ?? ""} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t("date")} name="date" type="date" required defaultValue={v.date ?? item.date} error={e.date} />
        <TextField label={t("time")} name="time" type="time" required defaultValue={v.time ?? item.startTime} error={e.time} />
        <SelectField label={t("provider")} name="providerId" defaultValue={v.providerId ?? item.providerId} options={setup.providers} error={e.providerId} />
        <SelectField label={resource.singular} name="chairId" defaultValue={v.chairId ?? item.chairId ?? ""} options={setup.chairs} placeholder={resource.none} />
        <SelectField label={t("type")} name="appointmentTypeId" defaultValue={v.appointmentTypeId ?? item.typeId ?? ""} options={setup.types} placeholder={t("noType")} />
        <TextField label={t("duration")} name="durationMin" type="number" min={5} max={480} step={5} defaultValue={v.durationMin ?? String(item.durationMin)} error={e.durationMin} />
      </div>
      <div className="flex items-start gap-3">
        <Checkbox id={`move-override-${item.id}`} name="outsideHoursOverride" defaultChecked={v.outsideHoursOverride === "on"} />
        <Label htmlFor={`move-override-${item.id}`} className="font-normal">{t("outsideHoursOverride")}</Label>
      </div>
      <SubmitButton className="w-full">{t("save")}</SubmitButton>
    </form>
  );
}

function CancelButton({ appointmentId, kind, onDone }: { appointmentId: string; kind: "cancelled" | "no_show"; onDone: () => void }) {
  const t = useTranslations("agenda");
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await cancelAppointmentAction(appointmentId, kind, previous, formData);
    if (result.ok) { setOpen(false); onDone(); }
    return result;
  }, initialActionState);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>{t(kind === "cancelled" ? "cancelAppointment" : "markNoShow")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(kind === "cancelled" ? "cancelAppointment" : "markNoShow")}</DialogTitle>
            <DialogDescription>{t(kind === "cancelled" ? "cancelHint" : "noShowHint")}</DialogDescription>
          </DialogHeader>
          <form action={action} className="space-y-4">
            <FormError error={state.error} />
            {kind === "cancelled" ? <TextField label={t("reason")} name="reason" required defaultValue={state.values?.reason} /> : <input type="hidden" name="reason" value="" />}
            <SubmitButton variant="destructive" className="w-full">{t("confirm")}</SubmitButton>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EmptyAgenda({ reception = false }: { reception?: boolean }) {
  const t = useTranslations("agenda");
  return (
    <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
      {reception ? <UserRoundIcon className="mx-auto mb-2 size-8" aria-hidden /> : <Clock3Icon className="mx-auto mb-2 size-8" aria-hidden />}
      <p>{t(reception ? "emptyReception" : "emptyDay")}</p>
    </div>
  );
}
