import "server-only";
import { and, asc, desc, eq, inArray, max, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/server/audit";
import { requirePermission, tenantTx, type ClinicContext } from "@/server/auth/context";
import {
  performedProcedures,
  serviceCategories,
  serviceFavorites,
  servicePrices,
  services,
} from "@/server/db/schema";
import type { Tx } from "@/server/db/client";
import type { LocalizedText } from "@/server/db/schema/_shared";
import { ConflictError } from "@/server/errors";
import { allowsDentalAnatomy, isPracticeSpecialty, isServiceSpecialtyCompatible, PRACTICE_SPECIALTIES, type PracticeSpecialty } from "@/lib/practice-specialties";
import { starterCatalogFor } from "@/server/catalog/starter-catalog";
import { seedStarterCatalog } from "@/server/services/onboarding";

export type CatalogService = {
  id: string;
  categoryId: string;
  code: string;
  name: LocalizedText;
  pricingUnit: string;
  anatomy: string;
  defaultDurationMin: number;
  priceMinor: number;
  currency: string;
  isDemoPrice: boolean;
  isActive: boolean;
  /** Practitioner fees: the lab fee entered at checkout comes off before the share is calculated. */
  deductLabBeforeShare: boolean;
  version: number;
};

export type CatalogCategory = {
  id: string;
  code: string;
  name: LocalizedText;
  /** Specialty whose practitioners use it; null = shared by every specialty. */
  specialty: PracticeSpecialty | null;
  services: CatalogService[];
};

const categoryColumns = {
  id: serviceCategories.id,
  code: serviceCategories.code,
  name: serviceCategories.name,
  specialty: serviceCategories.practiceSpecialty,
};
const specialtyOf = (value: string | null): PracticeSpecialty | null => (isPracticeSpecialty(value) ? value : null);

export type ServicePickerData = {
  categories: CatalogCategory[];
  favoriteIds: string[];
  recentIds: string[];
};

export async function listCatalog(ctx: ClinicContext, opts: { includeInactive?: boolean; specialties?: readonly PracticeSpecialty[] } = {}) {
  requirePermission(ctx, "catalog.read");
  return tenantTx(ctx, async (tx) => {
    const cats = await tx
      .select(categoryColumns)
      .from(serviceCategories)
      .where(eq(serviceCategories.isActive, true))
      .orderBy(asc(serviceCategories.sortOrder));
    const rows = await tx
      .select({
        id: services.id,
        categoryId: services.categoryId,
        code: services.code,
        name: services.name,
        pricingUnit: services.pricingUnit,
        anatomy: services.anatomy,
        defaultDurationMin: services.defaultDurationMin,
        priceMinor: services.priceMinor,
        currency: services.currency,
        isDemoPrice: services.isDemoPrice,
        isActive: services.isActive,
        deductLabBeforeShare: services.deductLabBeforeShare,
        version: services.version,
      })
      .from(services)
      .where(opts.includeInactive ? undefined : eq(services.isActive, true))
      .orderBy(asc(services.code));
    return cats
      .map<CatalogCategory>((c) => ({ ...c, specialty: specialtyOf(c.specialty), services: rows.filter((r) => r.categoryId === c.id) }))
      .filter((category) => !opts.specialties || isServiceSpecialtyCompatible(category.specialty, opts.specialties));
  });
}

/** Active catalog grouped for the reusable procedure/estimate/invoice picker. */
export async function getServicePickerData(ctx: ClinicContext): Promise<ServicePickerData> {
  requirePermission(ctx, "catalog.read");
  return tenantTx(ctx, async (tx) => {
    const [cats, rows, favorites, recentRows] = await Promise.all([
      tx
        .select(categoryColumns)
        .from(serviceCategories)
        .where(eq(serviceCategories.isActive, true))
        .orderBy(asc(serviceCategories.sortOrder)),
      tx
        .select({
          id: services.id,
          categoryId: services.categoryId,
          code: services.code,
          name: services.name,
          pricingUnit: services.pricingUnit,
          anatomy: services.anatomy,
          defaultDurationMin: services.defaultDurationMin,
          priceMinor: services.priceMinor,
          currency: services.currency,
          isDemoPrice: services.isDemoPrice,
          isActive: services.isActive,
          deductLabBeforeShare: services.deductLabBeforeShare,
          version: services.version,
        })
        .from(services)
        .where(eq(services.isActive, true))
        .orderBy(asc(services.code)),
      tx
        .select({ serviceId: serviceFavorites.serviceId })
        .from(serviceFavorites)
        .where(eq(serviceFavorites.userId, ctx.userId))
        .orderBy(desc(serviceFavorites.createdAt)),
      tx
        .select({ serviceId: performedProcedures.serviceId })
        .from(performedProcedures)
        .where(
          and(
            eq(performedProcedures.createdByUserId, ctx.userId),
            eq(performedProcedures.status, "completed"),
          ),
        )
        .orderBy(desc(performedProcedures.createdAt))
        .limit(50),
    ]);

    const activeIds = new Set(rows.map((row) => row.id));
    const recentIds = [
      ...new Set(recentRows.map((row) => row.serviceId).filter((id) => activeIds.has(id))),
    ].slice(0, 6);
    return {
      categories: cats.map<CatalogCategory>((category) => ({
        ...category,
        specialty: specialtyOf(category.specialty),
        services: rows.filter((row) => row.categoryId === category.id),
      })),
      favoriteIds: favorites.map((row) => row.serviceId).filter((id) => activeIds.has(id)),
      recentIds,
    };
  });
}

export class CatalogItemUnavailableError extends Error {}

export async function setServiceFavorite(ctx: ClinicContext, serviceId: string, favorite: boolean) {
  requirePermission(ctx, "catalog.read");
  return tenantTx(ctx, async (tx) => {
    const [service] = await tx
      .select({ id: services.id })
      .from(services)
      .where(and(eq(services.id, serviceId), eq(services.isActive, true)))
      .limit(1);
    if (!service) throw new CatalogItemUnavailableError();

    if (favorite) {
      await tx
        .insert(serviceFavorites)
        .values({ organizationId: ctx.organizationId, userId: ctx.userId, serviceId })
        .onConflictDoNothing();
    } else {
      await tx
        .delete(serviceFavorites)
        .where(
          and(
            eq(serviceFavorites.userId, ctx.userId),
            eq(serviceFavorites.serviceId, serviceId),
          ),
        );
    }
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: favorite ? "catalog.service.favorite_added" : "catalog.service.favorite_removed",
      entityType: "service",
      entityId: serviceId,
    });
  });
}

export async function getServiceWithHistory(ctx: ClinicContext, id: string) {
  requirePermission(ctx, "catalog.read");
  return tenantTx(ctx, async (tx) => {
    const [service] = await tx.select().from(services).where(eq(services.id, id)).limit(1);
    if (!service) return null;
    const history = await tx
      .select()
      .from(servicePrices)
      .where(eq(servicePrices.serviceId, id))
      .orderBy(sql`${servicePrices.effectiveFrom} desc`);
    return { service, history };
  });
}

export const serviceInputSchema = z.object({
  categoryId: z.uuid(),
  code: z.string().trim().min(1, "required").max(30),
  nameFr: z.string().trim().min(1, "required").max(200),
  nameEn: z.string().trim().max(200).optional(),
  nameAr: z.string().trim().max(200).optional(),
  pricingUnit: z.enum(["procedure", "tooth", "surface", "arch", "quadrant", "session", "item"]),
  anatomy: z.enum(["none", "tooth", "surface", "arch", "quadrant"]),
  defaultDurationMin: z.coerce.number().int().min(0).max(600),
  priceMinor: z.number().int().min(0),
  priceChangeReason: z.string().trim().max(300).optional(),
  deductLabBeforeShare: z.boolean().optional(),
});
export type ServiceInput = z.infer<typeof serviceInputSchema>;

const nameOf = (i: ServiceInput): LocalizedText => ({
  fr: i.nameFr,
  ...(i.nameEn ? { en: i.nameEn } : {}),
  ...(i.nameAr ? { ar: i.nameAr } : {}),
});

export class DuplicateCodeError extends Error {}
/** Tooth, surface, arch or quadrant on a category that is not dental. */
export class DentalAnatomyError extends Error {}
export class UnknownCategoryError extends Error {}

const DENTAL_UNITS = new Set(["tooth", "surface", "arch", "quadrant"]);

/** The category must exist; dental anatomy and per-tooth pricing are kept for dental categories. */
async function checkCategory(tx: Tx, ctx: ClinicContext, input: ServiceInput) {
  const [category] = await tx
    .select({ specialty: serviceCategories.practiceSpecialty })
    .from(serviceCategories)
    .where(eq(serviceCategories.id, input.categoryId))
    .limit(1);
  if (!category) throw new UnknownCategoryError();
  const dental = input.anatomy !== "none" || DENTAL_UNITS.has(input.pricingUnit);
  if (dental && !allowsDentalAnatomy(category.specialty, ctx.organization.practiceSpecialties)) throw new DentalAnatomyError();
}

export async function createService(ctx: ClinicContext, input: ServiceInput) {
  requirePermission(ctx, "catalog.manage");
  return tenantTx(ctx, async (tx) => {
    await checkCategory(tx, ctx, input);
    const exists = await tx
      .select({ id: services.id })
      .from(services)
      .where(eq(services.code, input.code))
      .limit(1);
    if (exists.length) throw new DuplicateCodeError();
    const [svc] = await tx
      .insert(services)
      .values({
        organizationId: ctx.organizationId,
        categoryId: input.categoryId,
        code: input.code,
        name: nameOf(input),
        pricingUnit: input.pricingUnit,
        anatomy: input.anatomy,
        defaultDurationMin: input.defaultDurationMin,
        priceMinor: input.priceMinor,
        currency: ctx.organization.defaultCurrency,
        deductLabBeforeShare: input.deductLabBeforeShare ?? false,
      })
      .returning({ id: services.id });
    await tx.insert(servicePrices).values({
      organizationId: ctx.organizationId,
      serviceId: svc!.id,
      priceMinor: input.priceMinor,
      currency: ctx.organization.defaultCurrency,
      reason: "created",
      changedByUserId: ctx.userId,
    });
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: "catalog.service.created",
      entityType: "service",
      entityId: svc!.id,
    });
    return svc!.id;
  });
}

/**
 * Updates a service. A price change appends to service_prices and clears the
 * demo flag; it never touches estimates or issued invoices (they hold snapshots).
 */
export async function updateService(ctx: ClinicContext, id: string, input: ServiceInput, expectedVersion: number) {
  requirePermission(ctx, "catalog.manage");
  return tenantTx(ctx, async (tx) => {
    const [current] = await tx.select().from(services).where(eq(services.id, id)).limit(1);
    if (!current) throw new ConflictError();
    await checkCategory(tx, ctx, input);
    if (input.code !== current.code) {
      const clash = await tx.select({ id: services.id }).from(services).where(eq(services.code, input.code)).limit(1);
      if (clash.length) throw new DuplicateCodeError();
    }
    const priceChanged = current.priceMinor !== input.priceMinor;
    const updated = await tx
      .update(services)
      .set({
        categoryId: input.categoryId,
        code: input.code,
        name: nameOf(input),
        pricingUnit: input.pricingUnit,
        anatomy: input.anatomy,
        defaultDurationMin: input.defaultDurationMin,
        priceMinor: input.priceMinor,
        deductLabBeforeShare: input.deductLabBeforeShare ?? current.deductLabBeforeShare,
        isDemoPrice: priceChanged ? false : current.isDemoPrice,
        updatedAt: new Date(),
        version: sql`${services.version} + 1`,
      })
      .where(and(eq(services.id, id), eq(services.version, expectedVersion)))
      .returning({ id: services.id });
    if (!updated.length) throw new ConflictError();
    if (priceChanged) {
      await tx.insert(servicePrices).values({
        organizationId: ctx.organizationId,
        serviceId: id,
        priceMinor: input.priceMinor,
        currency: current.currency,
        reason: input.priceChangeReason || null,
        changedByUserId: ctx.userId,
      });
    }
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: priceChanged ? "catalog.service.price_changed" : "catalog.service.updated",
      entityType: "service",
      entityId: id,
      metadata: priceChanged ? { from: current.priceMinor, to: input.priceMinor } : {},
    });
  });
}

/** Deactivation keeps the service and all its history; it only hides it from pickers. */
export async function setServiceActive(ctx: ClinicContext, id: string, active: boolean) {
  requirePermission(ctx, "catalog.manage");
  return tenantTx(ctx, async (tx) => {
    await tx
      .update(services)
      .set({ isActive: active, updatedAt: new Date(), version: sql`${services.version} + 1` })
      .where(eq(services.id, id));
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: active ? "catalog.service.activated" : "catalog.service.deactivated",
      entityType: "service",
      entityId: id,
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Categories and specialties

export const categoryInputSchema = z.object({
  code: z.string().trim().min(1, "required").max(30),
  nameFr: z.string().trim().min(1, "required").max(120),
  nameEn: z.string().trim().max(120).optional(),
  nameAr: z.string().trim().max(120).optional(),
  /** "shared" = every specialty. */
  specialty: z.enum(["shared", ...PRACTICE_SPECIALTIES]),
});
export type CategoryInput = z.infer<typeof categoryInputSchema>;

/** A specialty the clinic does not practise (a category may keep the one it already had). */
export class SpecialtyNotPractisedError extends Error {}

const categoryName = (input: CategoryInput): LocalizedText => ({
  fr: input.nameFr,
  ...(input.nameEn ? { en: input.nameEn } : {}),
  ...(input.nameAr ? { ar: input.nameAr } : {}),
});

async function categoryCodeTaken(tx: Tx, code: string, exceptId?: string) {
  const rows = await tx
    .select({ id: serviceCategories.id })
    .from(serviceCategories)
    .where(exceptId ? and(eq(serviceCategories.code, code), ne(serviceCategories.id, exceptId)) : eq(serviceCategories.code, code))
    .limit(1);
  return rows.length > 0;
}

export async function createCategory(ctx: ClinicContext, input: CategoryInput) {
  requirePermission(ctx, "catalog.manage");
  const specialty = input.specialty === "shared" ? null : input.specialty;
  if (specialty && !ctx.organization.practiceSpecialties.includes(specialty)) throw new SpecialtyNotPractisedError();
  return tenantTx(ctx, async (tx) => {
    if (await categoryCodeTaken(tx, input.code)) throw new DuplicateCodeError();
    const [last] = await tx.select({ value: max(serviceCategories.sortOrder) }).from(serviceCategories);
    const [category] = await tx
      .insert(serviceCategories)
      .values({
        organizationId: ctx.organizationId,
        code: input.code,
        name: categoryName(input),
        practiceSpecialty: specialty,
        sortOrder: (last?.value ?? -1) + 1,
      })
      .returning({ id: serviceCategories.id });
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: "catalog.category.created",
      entityType: "service_category",
      entityId: category!.id,
      metadata: { specialty },
    });
    return category!.id;
  });
}

/**
 * Renames a category or moves it to another specialty. A category holding services priced or recorded per tooth,
 * surface, arch or quadrant stays dental.
 */
export async function updateCategory(ctx: ClinicContext, id: string, input: CategoryInput) {
  requirePermission(ctx, "catalog.manage");
  const specialty = input.specialty === "shared" ? null : input.specialty;
  return tenantTx(ctx, async (tx) => {
    const [current] = await tx
      .select({ code: serviceCategories.code, specialty: serviceCategories.practiceSpecialty })
      .from(serviceCategories)
      .where(eq(serviceCategories.id, id))
      .limit(1);
    if (!current) throw new UnknownCategoryError();
    if (specialty && specialty !== current.specialty && !ctx.organization.practiceSpecialties.includes(specialty)) {
      throw new SpecialtyNotPractisedError();
    }
    if (input.code !== current.code && (await categoryCodeTaken(tx, input.code, id))) throw new DuplicateCodeError();
    if (!allowsDentalAnatomy(specialty, ctx.organization.practiceSpecialties)) {
      const [dental] = await tx
        .select({ id: services.id })
        .from(services)
        .where(
          and(
            eq(services.categoryId, id),
            or(ne(services.anatomy, "none"), inArray(services.pricingUnit, ["tooth", "surface", "arch", "quadrant"])),
          ),
        )
        .limit(1);
      if (dental) throw new DentalAnatomyError();
    }
    await tx
      .update(serviceCategories)
      .set({ code: input.code, name: categoryName(input), practiceSpecialty: specialty })
      .where(eq(serviceCategories.id, id));
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: "catalog.category.updated",
      entityType: "service_category",
      entityId: id,
      metadata: current.specialty !== specialty ? { specialtyFrom: current.specialty, specialtyTo: specialty } : {},
    });
  });
}

export type MissingStarterCategory = { code: string; name: LocalizedText; specialty: PracticeSpecialty | null; services: number };

/** Starter categories of the clinic's specialties that the clinic does not have (by code). */
export async function getMissingStarterCategories(ctx: ClinicContext): Promise<MissingStarterCategory[]> {
  requirePermission(ctx, "catalog.manage");
  return tenantTx(ctx, async (tx) => {
    const existing = new Set((await tx.select({ code: serviceCategories.code }).from(serviceCategories)).map((row) => row.code));
    return starterCatalogFor(ctx.organization.practiceSpecialties)
      .filter((category) => !existing.has(category.code))
      .map((category) => ({ code: category.code, name: category.name, specialty: category.specialty, services: category.services.length }));
  });
}

/**
 * Adds the missing starter categories with their demonstration prices. Never changes a category or service the clinic
 * already has (a service code already in use is skipped).
 */
export async function addMissingStarterCategories(ctx: ClinicContext): Promise<number> {
  requirePermission(ctx, "catalog.manage");
  return tenantTx(ctx, async (tx) => {
    const existing = new Set((await tx.select({ code: serviceCategories.code }).from(serviceCategories)).map((row) => row.code));
    const missing = starterCatalogFor(ctx.organization.practiceSpecialties).filter((category) => !existing.has(category.code));
    if (!missing.length) return 0;
    await seedStarterCatalog(tx, ctx.organizationId, ctx.userId, ctx.organization.defaultCurrency, ctx.organization.practiceSpecialties, existing);
    await audit(tx, {
      organizationId: ctx.organizationId,
      actorType: "staff",
      actorUserId: ctx.userId,
      action: "catalog.starter_added",
      entityType: "service_category",
      metadata: { categories: missing.map((category) => category.code) },
    });
    return missing.length;
  });
}
