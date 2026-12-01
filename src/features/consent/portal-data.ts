import "server-only";

import { sql } from "drizzle-orm";
import type { LocalizedText } from "@/server/db/schema/_shared";
import { withDbContext } from "@/server/db/tenant";
import type { PatientPortalContext } from "@/server/portal/session";

export type PortalClinicLink = {
  organizationId: string;
  patientId: string;
  organizationName: string;
  timezone: string;
  currencyDisplay: string;
};

export type PortalAppointment = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  schedulingStatus: "requested" | "booked" | "cancelled" | "no_show";
  confirmationStatus: "pending" | "confirmed" | "declined" | "reschedule_requested";
  visitStatus: "not_arrived" | "arrived" | "waiting" | "in_treatment" | "completed";
  providerName: string;
  providerTitle: string | null;
  typeName: Record<string, string> | null;
};

export type PortalEstimate = {
  id: string;
  status: "proposed" | "accepted" | "completed";
  title: string;
  currency: string;
  totalMinor: number;
  acceptedAt: Date | null;
  items: Array<{ id: string; name: Record<string, string>; code: string; quantity: number; amountMinor: number }>;
  scheduleId: string | null;
  agreement: null | { signedAt: string; language: "fr" | "ar" | "bilingual"; signerName: string };
  installments: Array<{
    id: string;
    number: number;
    dueDate: string;
    amountMinor: number;
    paidMinor: number;
    remainingMinor: number;
    commitment: null | { promisedOn: string; amountMinor: number; note: string | null };
  }>;
};

export type PortalPaymentAgreement = {
  organizationId: string;
  organizationName: string;
  timezone: string;
  currencyDisplay: string;
  scheduleId: string;
  snapshot: {
    clinicName: string;
    patientName: string;
    recordedByName: string;
    planTitle: string;
    versionNumber: number;
    currency: string;
    totalMinor: number;
    installments: Array<{ number: number; dueDate: string; amountMinor: number }>;
  };
  termsSnapshot: LocalizedText;
  language: "fr" | "ar" | "bilingual";
  signerName: string;
  signerRelationship: string | null;
  witnessName: string | null;
  evidenceHash: string;
  signedAt: Date;
};

export type PortalInvoice = {
  id: string;
  number: string;
  status: "issued" | "void";
  documentDate: string;
  dueDate: string | null;
  currency: string;
  totalMinor: number;
  balanceMinor: number;
};

export type PortalPayment = {
  id: string;
  receiptNumber: string;
  receivedOn: string;
  method: "cash" | "card" | "bank_transfer" | "cheque" | "other";
  status: "posted" | "reversed";
  currency: string;
  amountMinor: number;
};

export type PortalClinicData = PortalClinicLink & {
  appointments: PortalAppointment[];
  estimates: PortalEstimate[];
  invoices: PortalInvoice[];
  payments: PortalPayment[];
};

export async function listPatientPortalData(ctx: PatientPortalContext): Promise<PortalClinicData[]> {
  const links = await withDbContext(
    { actorType: "patient", networkPatientId: ctx.networkPatientId },
    async (tx) => tx.execute<{
      organization_id: string; patient_id: string; organization_name: string;
      timezone: string; currency_display: string;
    }>(sql`select * from app_private.patient_portal_links()`),
  );

  return Promise.all(links.map(async (link) => withDbContext({
    organizationId: link.organization_id,
    actorType: "patient",
    networkPatientId: ctx.networkPatientId,
  }, async (tx) => {
    const [appointments, estimates, invoices, payments] = await Promise.all([
      tx.execute<PortalAppointment>(sql`
        select a.id, a.starts_at as "startsAt", a.ends_at as "endsAt",
               a.scheduling_status as "schedulingStatus",
               a.confirmation_status as "confirmationStatus",
               a.visit_status as "visitStatus", m.display_name as "providerName",
               m.title as "providerTitle", t.name as "typeName"
          from appointments a
          join memberships m on m.id = a.provider_id
          left join appointment_types t on t.id = a.appointment_type_id
         where a.organization_id = ${link.organization_id}
           and a.patient_id = ${link.patient_id}
         order by a.starts_at desc limit 20`),
      tx.execute<PortalEstimate>(sql`
        select p.id, p.status, v.title, v.currency, v.total_minor as "totalMinor",
               d.decided_at as "acceptedAt",
               (select ps.id from payment_schedules ps
                 where ps.version_id = v.id
                   and not exists (select 1 from payment_schedules ns where ns.supersedes_schedule_id = ps.id)
                 order by ps.created_at desc limit 1) as "scheduleId",
               (select jsonb_build_object('signedAt', a.signed_at, 'language', a.language, 'signerName', a.signer_name)
                  from payment_schedules ps join payment_schedule_agreements a on a.schedule_id = ps.id
                 where ps.version_id = v.id
                   and not exists (select 1 from payment_schedules ns where ns.supersedes_schedule_id = ps.id)
                 order by ps.created_at desc limit 1) as agreement,
               coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.service_snapshot->'name', 'code', i.service_snapshot->>'code',
                 'quantity', i.quantity, 'amountMinor', i.quantity * i.unit_price_minor) order by i.sort_order)
                 from treatment_plan_items i where i.version_id = v.id), '[]'::jsonb) items,
               coalesce((select jsonb_agg(jsonb_build_object('id', si.id, 'number', si.installment_number, 'dueDate', si.due_date,
                 'amountMinor', si.amount_minor, 'paidMinor', coalesce((select sum(case when pay.status = 'posted' then pay.amount_minor
                   - coalesce((select sum(r.amount_minor) from refunds r where r.payment_id = pay.id), 0) else 0 end)
                   from payment_installment_receipts pr join payments pay on pay.id = pr.payment_id where pr.installment_id = si.id), 0),
                 'commitment', (select jsonb_build_object('promisedOn', pc.promised_on, 'amountMinor', pc.amount_minor, 'note', pc.note)
                   from payment_installment_commitments pc
                  where pc.installment_id = si.id and pc.kind = 'promised'
                    and not exists (select 1 from payment_installment_commitments next where next.supersedes_commitment_id = pc.id)
                  order by pc.created_at desc limit 1)) order by si.installment_number)
                 from payment_schedules ps join payment_schedule_installments si on si.schedule_id = ps.id
                where ps.version_id = v.id and not exists (select 1 from payment_schedules ns where ns.supersedes_schedule_id = ps.id)), '[]'::jsonb) installments
          from treatment_plans p
          join treatment_plan_versions v
            on v.plan_id = p.id and v.version_number = p.current_version
          left join treatment_plan_decisions d
            on d.version_id = v.id and d.decision = 'accepted'
         where p.organization_id = ${link.organization_id}
           and p.patient_id = ${link.patient_id}
           and p.status in ('proposed', 'accepted', 'completed')
         order by coalesce(d.decided_at, p.updated_at) desc limit 20`),
      tx.execute<PortalInvoice>(sql`
        select i.id, i.number, i.status, i.document_date as "documentDate",
               i.due_date as "dueDate", i.currency, i.total_minor as "totalMinor",
               greatest(0, i.total_minor
                 - coalesce((select sum(c.amount_minor) from credit_notes c where c.invoice_id = i.id), 0)
                 - coalesce((select sum(a.amount_minor) from payment_allocations a where a.invoice_id = i.id), 0)
               ) as "balanceMinor"
          from invoices i
         where i.organization_id = ${link.organization_id}
           and i.patient_id = ${link.patient_id} and i.status in ('issued', 'void')
         order by i.document_date desc, i.number desc limit 30`),
      tx.execute<PortalPayment>(sql`
        select p.id, p.receipt_number as "receiptNumber", p.received_on as "receivedOn",
               p.method, p.status, p.currency, p.amount_minor as "amountMinor"
          from payments p
         where p.organization_id = ${link.organization_id}
           and p.patient_id = ${link.patient_id}
         order by p.received_on desc, p.created_at desc limit 30`),
    ]);
    return {
      organizationId: link.organization_id,
      patientId: link.patient_id,
      organizationName: link.organization_name,
      timezone: link.timezone,
      currencyDisplay: link.currency_display,
      appointments,
      estimates: estimates.map((estimate) => ({ ...estimate, totalMinor: Number(estimate.totalMinor),
        items: estimate.items.map((item) => ({ ...item, quantity: Number(item.quantity), amountMinor: Number(item.amountMinor) })),
        installments: estimate.installments.map((item) => {
          const amountMinor = Number(item.amountMinor);
          const paidMinor = Number(item.paidMinor);
          return {
            ...item,
            number: Number(item.number),
            amountMinor,
            paidMinor,
            remainingMinor: Math.max(0, amountMinor - paidMinor),
            commitment: item.commitment ? { ...item.commitment, amountMinor: Number(item.commitment.amountMinor) } : null,
          };
        }),
      })),
      invoices: invoices.map((invoice) => ({
        ...invoice, totalMinor: Number(invoice.totalMinor), balanceMinor: Number(invoice.balanceMinor),
      })),
      payments: payments.map((payment) => ({ ...payment, amountMinor: Number(payment.amountMinor) })),
    };
  })));
}

/**
 * Reads one immutable agreement only after proving the patient-to-clinic link,
 * then narrows the tenant query to that exact local patient and schedule.
 */
export async function getPortalPaymentAgreement(
  ctx: PatientPortalContext,
  organizationId: string,
  scheduleId: string,
): Promise<PortalPaymentAgreement | null> {
  const links = await withDbContext(
    { actorType: "patient", networkPatientId: ctx.networkPatientId },
    async (tx) => tx.execute<{
      organization_id: string;
      patient_id: string;
      organization_name: string;
      timezone: string;
      currency_display: string;
    }>(sql`select * from app_private.patient_portal_links()`),
  );
  const link = links.find((candidate) => candidate.organization_id === organizationId);
  if (!link) return null;

  return withDbContext({
    organizationId,
    actorType: "patient",
    networkPatientId: ctx.networkPatientId,
  }, async (tx) => {
    const [agreement] = await tx.execute<{
      schedule_id: string;
      snapshot: PortalPaymentAgreement["snapshot"];
      terms_snapshot: LocalizedText;
      language: "fr" | "ar" | "bilingual";
      signer_name: string;
      signer_relationship: string | null;
      witness_name: string | null;
      evidence_hash: string;
      signed_at: Date;
    }>(sql`
      select a.schedule_id, a.snapshot, a.terms_snapshot, a.language, a.signer_name,
             a.signer_relationship, a.witness_name, a.evidence_hash, a.signed_at
        from payment_schedule_agreements a
        join payment_schedules s on s.id = a.schedule_id
       where a.organization_id = ${organizationId}
         and a.patient_id = ${link.patient_id}
         and a.schedule_id = ${scheduleId}
         and s.patient_id = ${link.patient_id}
         and not exists (select 1 from payment_schedules next where next.supersedes_schedule_id = s.id)
       limit 1`);
    if (!agreement || !["fr", "ar", "bilingual"].includes(agreement.language)) return null;
    return {
      organizationId,
      organizationName: link.organization_name,
      timezone: link.timezone,
      currencyDisplay: link.currency_display,
      scheduleId: agreement.schedule_id,
      snapshot: agreement.snapshot,
      termsSnapshot: agreement.terms_snapshot,
      language: agreement.language,
      signerName: agreement.signer_name,
      signerRelationship: agreement.signer_relationship,
      witnessName: agreement.witness_name,
      evidenceHash: agreement.evidence_hash,
      signedAt: agreement.signed_at,
    };
  });
}
