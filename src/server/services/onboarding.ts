import "server-only";
import { eq, sql } from "drizzle-orm";
import { audit } from "../audit";
import { ROLE_TEMPLATES, roleTemplatesForSpecialties } from "../authz/permissions";
import { starterCatalogFor } from "../catalog/starter-catalog";
import { db, type Database, type Tx } from "../db/client";
import {
  noteTemplates,
  appointmentTypes,
  chairs,
  workingHours,
  branches,
  legalEntities,
  memberships,
  organizations,
  roles,
  serviceCategories,
  servicePrices,
  services,
  users,
} from "../db/schema";
import { setTxOrganization } from "../db/tenant";
import { hashPassword } from "../auth/password";
import { currencyExponent } from "@/lib/money";
import { PRODUCT_MODULES } from "../authz/modules";
import { normalizePracticeSpecialties, practisesDentistry, practisesMedicine, type PracticeSpecialty } from "@/lib/practice-specialties";

export type RegisterClinicInput = {
  clinicName: string;
  kind: "solo" | "group" | "specialist" | "pediatric" | "multi_branch";
  ownerFullName: string;
  email: string;
  password: string;
  /** The owner treats patients (dentist or physician): becomes a provider with working hours. */
  ownerIsDentist: boolean;
  locale: "fr" | "en" | "ar";
  /** Specialties practised (docs/SPECIALTIES.md); default dentistry. Decide the roles, price list and defaults seeded. */
  practiceSpecialties?: readonly string[];
  currency?: string;
  timezone?: string;
  countryCode?: string;
  enabledModules?: string[];
  createdByPlatformUserId?: string;
  /** Free trial end (null/absent = paid). */
  trialEndsAt?: Date | null;
};

export class EmailTakenError extends Error {}

export type RegisteredClinic = { userId: string; organizationId: string };

/**
 * Creates a user, a new independent clinic tenant (organization + default
 * legal entity + main branch), system roles from templates, the owner
 * membership and the editable starter catalog of its specialties. All in one transaction.
 */
export async function registerClinic(
  input: RegisterClinicInput,
  database: Database = db,
  afterCreate?: (tx: Tx, clinic: RegisteredClinic) => Promise<void>,
) {
  const passwordHash = await hashPassword(input.password);
  const currency = input.currency ?? "DZD";
  const timezone = input.timezone ?? "Africa/Algiers";
  const specialties = normalizePracticeSpecialties(input.practiceSpecialties);

  return database.transaction(async (tx) => {
    const existing = await tx.execute(
      sql`select 1 from users where lower(email) = lower(${input.email}) limit 1`,
    );
    if (existing.length > 0) throw new EmailTakenError();

    const [user] = await tx
      .insert(users)
      .values({
        email: input.email.trim(),
        fullName: input.ownerFullName.trim(),
        passwordHash,
        locale: input.locale,
      })
      .returning({ id: users.id });

    // Allocate the org id first so RLS context can be set before inserting it
    // (INSERT ... RETURNING must satisfy the SELECT policy).
    const [{ id: organizationId }] = (await tx.execute<{ id: string }>(sql`select uuidv7() as id`)) as unknown as [
      { id: string },
    ];
    await setTxOrganization(tx, organizationId);
    await tx.execute(sql`select set_config('app.user_id', ${user!.id}, true)`);

    await tx.insert(organizations).values({
      id: organizationId,
      name: input.clinicName.trim(),
      kind: input.kind,
      practiceSpecialties: specialties,
      status: "active",
      defaultLocale: input.locale,
      defaultCurrency: currency,
      timezone,
      countryCode: input.countryCode ?? "DZ",
      // WhatsApp reminders cost the platform per message: only the operator turns them on (/platform).
      enabledModules: input.enabledModules ?? PRODUCT_MODULES.filter((m) => m !== "whatsapp_reminders"),
      settings: { currencyDisplay: currency === "DZD" ? "DA" : currency, dateFormat: "DD/MM/YYYY" },
      trialEndsAt: input.trialEndsAt ?? null,
    });

    const [legalEntity] = await tx
      .insert(legalEntities)
      .values({ organizationId, legalName: input.clinicName.trim(), currency, isDefault: true })
      .returning({ id: legalEntities.id });

    const [branch] = await tx
      .insert(branches)
      .values({ organizationId, legalEntityId: legalEntity!.id, name: input.clinicName.trim(), timezone })
      .returning({ id: branches.id });

    const roleRows = await tx
      .insert(roles)
      .values(
        roleTemplatesForSpecialties(specialties).map((key) => ({
          organizationId,
          key,
          name: ROLE_TEMPLATES[key].name,
          permissions: ROLE_TEMPLATES[key].permissions,
          isSystem: true,
        })),
      )
      .returning({ id: roles.id, key: roles.key });
    const ownerRole = roleRows.find((r) => r.key === "owner")!;

    const [membership] = await tx
      .insert(memberships)
      .values({
        organizationId,
        userId: user!.id,
        roleId: ownerRole.id,
        displayName: input.ownerFullName.trim(),
        title: input.ownerIsDentist ? "Dr" : null,
        isProvider: input.ownerIsDentist,
        practiceSpecialties: specialties,
      })
      .returning({ id: memberships.id });

    await seedSchedulingDefaults(tx, organizationId, branch!.id, input.ownerIsDentist ? membership!.id : null, specialties);
    await tx.insert(noteTemplates).values(starterNoteTemplates(specialties).map((n) => ({ organizationId, ...n })));

    await seedStarterCatalog(tx, organizationId, user!.id, currency, specialties);

    await audit(tx, {
      organizationId,
      actorType: input.createdByPlatformUserId ? "platform" : "staff",
      actorUserId: input.createdByPlatformUserId ?? user!.id,
      action: "organization.created",
      entityType: "organization",
      entityId: organizationId,
      metadata: input.createdByPlatformUserId
        ? { provisionedByPlatform: true, enabledModules: input.enabledModules ?? [], practiceSpecialties: specialties }
        : { practiceSpecialties: specialties },
    });

    const created = { userId: user!.id, organizationId };
    await afterCreate?.(tx, created);
    return created;
  });
}

/** Structure-only starter note templates (clinics adapt the wording). */
const DENTAL_NOTE_TEMPLATES = [
  { name: "Consultation", kind: "consultation" as const, body: { chiefComplaint: "", observations: "Examen exobuccal :\nExamen endobuccal :", assessment: "", plan: "" } },
  { name: "Soins conservateurs", kind: "procedure" as const, body: { performedWork: "Anesthésie :\nPréparation :\nObturation :", plan: "Contrôle :" } },
  { name: "Extraction", kind: "procedure" as const, body: { performedWork: "Anesthésie :\nAvulsion :\nHémostase :", plan: "Conseils post-opératoires remis :\nContrôle :" } },
  { name: "Détartrage", kind: "procedure" as const, body: { performedWork: "Détartrage sus- et sous-gingival :\nPolissage :", plan: "Prochain détartrage :" } },
  { name: "Contrôle", kind: "progress" as const, body: { observations: "", assessment: "", plan: "" } },
];

const MEDICAL_NOTE_TEMPLATES = [
  { name: "Consultation médicale", kind: "consultation" as const, body: { chiefComplaint: "", observations: "Examen clinique :", assessment: "", plan: "" } },
  { name: "SOAP", kind: "consultation" as const, body: { chiefComplaint: "", observations: "Subjectif :\nObjectif :", assessment: "", plan: "" } },
  { name: "Suivi médical", kind: "progress" as const, body: { observations: "", assessment: "", plan: "" } },
  { name: "Suivi chronique", kind: "progress" as const, body: { chiefComplaint: "Évolution depuis le dernier suivi :", observations: "Constantes et résultats revus :", assessment: "", plan: "Prochain contrôle :" } },
];

export function starterNoteTemplates(specialties: readonly PracticeSpecialty[]) {
  return [...(practisesDentistry(specialties) ? DENTAL_NOTE_TEMPLATES : []), ...(practisesMedicine(specialties) ? MEDICAL_NOTE_TEMPLATES : [])];
}

/** Editable defaults: one chair (or consultation room), common appointment types, Sun–Thu working hours. */
export async function seedSchedulingDefaults(
  tx: Tx,
  organizationId: string,
  branchId: string,
  providerId: string | null,
  specialties: readonly PracticeSpecialty[] = ["dentistry"],
) {
  const dental = practisesDentistry(specialties);
  await tx.insert(chairs).values({ organizationId, branchId, name: dental ? "Fauteuil 1" : "Salle 1" });
  await tx.insert(appointmentTypes).values(
    starterAppointmentTypes(specialties).map((a) => ({ organizationId, code: a.code, name: a.name, defaultDurationMin: a.duration, color: a.color, isBookableOnline: ["CONSULT", "HYGIENE", "FOLLOWUP"].includes(a.code) })),
  );
  if (providerId) await tx.insert(workingHours).values(defaultWorkingHours(organizationId, providerId, branchId));
}

export function defaultWorkingHours(organizationId: string, providerId: string, branchId: string) {
  // Algeria: weekend is Friday–Saturday. ISO weekday 7 = Sunday.
  return [7, 1, 2, 3, 4].flatMap((weekday) =>
    [
      ["08:00", "12:00"],
      ["13:00", "17:00"],
    ].map(([startTime, endTime]) => ({ organizationId, providerId, branchId, weekday, startTime: startTime!, endTime: endTime! })),
  );
}

const DEFAULT_APPOINTMENT_TYPES = [
  { code: "CONSULT", name: { fr: "Consultation", en: "Consultation", ar: "استشارة" }, duration: 20, color: "teal" },
  { code: "CARE", name: { fr: "Soins", en: "Treatment", ar: "علاج" }, duration: 30, color: "blue" },
  { code: "HYGIENE", name: { fr: "Détartrage", en: "Hygiene", ar: "إزالة الجير" }, duration: 30, color: "green" },
  { code: "SURGERY", name: { fr: "Chirurgie", en: "Surgery", ar: "جراحة" }, duration: 60, color: "red" },
  { code: "PROSTH", name: { fr: "Prothèse", en: "Prosthetics", ar: "تركيبات" }, duration: 45, color: "violet" },
  { code: "FOLLOWUP", name: { fr: "Contrôle", en: "Follow-up", ar: "متابعة" }, duration: 15, color: "gray" },
  { code: "URGENT", name: { fr: "Urgence", en: "Emergency", ar: "استعجال" }, duration: 20, color: "orange" },
];
const DENTAL_ONLY_TYPES = ["HYGIENE", "SURGERY", "PROSTH"];

/** Dental clinics keep every type; medical-only clinics get consultation, care, follow-up and emergency. */
export function starterAppointmentTypes(specialties: readonly PracticeSpecialty[]) {
  return practisesDentistry(specialties) ? DEFAULT_APPOINTMENT_TYPES : DEFAULT_APPOINTMENT_TYPES.filter((a) => !DENTAL_ONLY_TYPES.includes(a.code));
}

export async function seedStarterCatalog(
  tx: Tx,
  organizationId: string,
  userId: string,
  currency: string,
  specialties: readonly PracticeSpecialty[] = ["dentistry"],
  /** Category codes the clinic already has (left untouched); new categories are placed after them. */
  existingCategoryCodes: ReadonlySet<string> = new Set(),
) {
  const factor = 10 ** currencyExponent(currency);
  const categories = starterCatalogFor(specialties).filter((category) => !existingCategoryCodes.has(category.code));
  for (const [index, category] of categories.entries()) {
    const [cat] = await tx
      .insert(serviceCategories)
      .values({ organizationId, code: category.code, name: category.name, practiceSpecialty: category.specialty, sortOrder: existingCategoryCodes.size + index })
      .returning({ id: serviceCategories.id });
    const created = await tx
      .insert(services)
      .values(
        category.services.map((svc) => ({
          organizationId,
          categoryId: cat!.id,
          code: svc.code,
          name: svc.name,
          pricingUnit: svc.unit,
          anatomy: svc.anatomy,
          defaultDurationMin: svc.durationMin,
          priceMinor: svc.demoPrice * factor,
          currency,
          isDemoPrice: true,
        })),
      )
      // A code the clinic already uses for one of its own services is kept as it is.
      .onConflictDoNothing({ target: [services.organizationId, services.code] })
      .returning({ id: services.id, priceMinor: services.priceMinor });
    if (!created.length) continue;
    await tx.insert(servicePrices).values(
      created.map((c) => ({
        organizationId,
        serviceId: c.id,
        priceMinor: c.priceMinor,
        currency,
        reason: "starter_catalog_demo",
        changedByUserId: userId,
      })),
    );
  }
}

/**
 * When a clinic takes up more specialties: adds the roles, price list, note templates and appointment types they need
 * and the clinic does not have yet. Never removes or changes anything the clinic already has (its own prices stay).
 */
export async function addSpecialtyDefaults(tx: Tx, organizationId: string, userId: string, specialties: readonly PracticeSpecialty[]) {
  const [org] = await tx.select({ currency: organizations.defaultCurrency }).from(organizations).where(eq(organizations.id, organizationId));
  if (!org) return;
  await tx.insert(roles).values(roleTemplatesForSpecialties(specialties).map((key) => ({
    organizationId, key, name: ROLE_TEMPLATES[key].name, permissions: ROLE_TEMPLATES[key].permissions, isSystem: true,
  }))).onConflictDoNothing({ target: [roles.organizationId, roles.key] });
  await tx.insert(noteTemplates).values(starterNoteTemplates(specialties).map((n) => ({ organizationId, ...n })))
    .onConflictDoNothing({ target: [noteTemplates.organizationId, noteTemplates.name] });
  await tx.insert(appointmentTypes).values(starterAppointmentTypes(specialties).map((a) => ({
    organizationId, code: a.code, name: a.name, defaultDurationMin: a.duration, color: a.color, isBookableOnline: ["CONSULT", "HYGIENE", "FOLLOWUP"].includes(a.code),
  }))).onConflictDoNothing({ target: [appointmentTypes.organizationId, appointmentTypes.code] });
  const existing = await tx.select({ code: serviceCategories.code }).from(serviceCategories).where(eq(serviceCategories.organizationId, organizationId));
  await seedStarterCatalog(tx, organizationId, userId, org.currency, specialties, new Set(existing.map((row) => row.code)));
}
