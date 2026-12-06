import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { and, eq, inArray, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  addMissingStarterCategories,
  createCategory,
  createService,
  DentalAnatomyError,
  DuplicateCodeError,
  getMissingStarterCategories,
  getServicePickerData,
  listCatalog,
  SpecialtyNotPractisedError,
  UnknownCategoryError,
  updateCategory,
  updateService,
  type ServiceInput,
} from "@/features/catalog/server";
import type { PracticeSpecialty } from "@/lib/practice-specialties";
import { ForbiddenError, type ClinicContext } from "@/server/auth/context";
import { auditEvents, organizations, serviceCategories, services } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { registerClinic } from "@/server/services/onboarding";
import { contextFor, expectDbError } from "../support/factories";

async function clinic(name: string, practiceSpecialties: PracticeSpecialty[], role: Parameters<typeof contextFor>[1] = "owner") {
  const { userId, organizationId } = await registerClinic({
    clinicName: name, kind: "solo", ownerFullName: "Dr Prestations", email: `services-${randomUUID()}@example.test`,
    password: "correct-horse-battery", ownerIsDentist: true, locale: "fr", practiceSpecialties,
  });
  return withSpecialties(contextFor({ userId, organizationId, name }, role), practiceSpecialties);
}

const withSpecialties = (ctx: ClinicContext, practiceSpecialties: PracticeSpecialty[]): ClinicContext => ({
  ...ctx,
  practiceSpecialties,
  activeSpecialty: practiceSpecialties[0]!,
  organization: { ...ctx.organization, practiceSpecialties },
});

type Tx = Parameters<Parameters<typeof withDbContext>[1]>[0];
const system = <T>(organizationId: string, run: (tx: Tx) => Promise<T>) => withDbContext({ organizationId, actorType: "system" }, run);

async function categoryIds(ctx: ClinicContext) {
  const rows = await system(ctx.organizationId, (tx) => tx.select({ id: serviceCategories.id, code: serviceCategories.code }).from(serviceCategories));
  return Object.fromEntries(rows.map((row) => [row.code, row.id])) as Record<string, string>;
}

const service = (categoryId: string, extra: Partial<ServiceInput> = {}): ServiceInput => ({
  categoryId, code: `T-${randomUUID().slice(0, 8)}`, nameFr: "Prestation test", pricingUnit: "procedure", anatomy: "none",
  defaultDurationMin: 20, priceMinor: 150_000, ...extra,
});

describe("services by specialty", () => {
  it("starts each specialty with its own list and gives the picker each category's specialty", async () => {
    const ctx = await clinic("Prestations Mixte", ["dentistry", "cardiology"]);
    const picker = await getServicePickerData(ctx);
    const byCode = Object.fromEntries(picker.categories.map((category) => [category.code, category]));
    expect(byCode.CONS?.specialty).toBe("dentistry");
    expect(byCode.CARD?.specialty).toBe("cardiology");
    expect(byCode["MED-DOC"]?.specialty).toBeNull();
    expect(byCode["MED-CONS"]?.specialty).toBe("general_medicine");
    expect(byCode.CARD?.services.map((item) => item.code)).toContain("CARD-02");
    expect(byCode.CARD?.services.every((item) => item.isDemoPrice && item.anatomy === "none")).toBe(true);
    const cardiologyCatalog = await listCatalog({ ...ctx, activeSpecialty: "cardiology" }, { specialties: ["cardiology"] });
    expect(cardiologyCatalog.map((category) => category.code)).toEqual(["MED-CONS", "MED-CARE", "CARD", "MED-DOC"]);
  });

  it("keeps per-tooth, surface, arch and quadrant services in dental categories", async () => {
    const cardio = await clinic("Prestations Cardio", ["cardiology"]);
    const ids = await categoryIds(cardio);
    await expect(createService(cardio, service(ids.CARD!, { anatomy: "tooth" }))).rejects.toBeInstanceOf(DentalAnatomyError);
    await expect(createService(cardio, service(ids.CARD!, { pricingUnit: "surface" }))).rejects.toBeInstanceOf(DentalAnatomyError);
    // A shared category is dental only where the clinic practises dentistry.
    await expect(createService(cardio, service(ids["MED-DOC"]!, { anatomy: "quadrant" }))).rejects.toBeInstanceOf(DentalAnatomyError);
    await expect(createService(cardio, service(ids.CARD!, { pricingUnit: "session" }))).resolves.toEqual(expect.any(String));

    const mixed = await clinic("Prestations Dent Cardio", ["dentistry", "cardiology"]);
    const mixedIds = await categoryIds(mixed);
    const crownId = await createService(mixed, service(mixedIds.PROS!, { pricingUnit: "tooth", anatomy: "tooth" }));
    await expect(createService(mixed, service(mixedIds["MED-DOC"]!, { anatomy: "tooth" }))).resolves.toEqual(expect.any(String));
    // Moving a per-tooth service into a cardiology category is refused, and nothing changes.
    const [crown] = await system(mixed.organizationId, (tx) => tx.select().from(services).where(eq(services.id, crownId)));
    const input = service(mixedIds.CARD!, { code: crown!.code, pricingUnit: "tooth", anatomy: "tooth" });
    await expect(updateService(mixed, crownId, input, crown!.version)).rejects.toBeInstanceOf(DentalAnatomyError);
    const [after] = await system(mixed.organizationId, (tx) => tx.select({ categoryId: services.categoryId }).from(services).where(eq(services.id, crownId)));
    expect(after!.categoryId).toBe(mixedIds.PROS);
  });

  it("lets managers create and move categories within the clinic's specialties", async () => {
    const ctx = await clinic("Prestations Categories", ["dentistry", "dermatology"]);
    const ids = await categoryIds(ctx);
    const base = { nameFr: "Esthétique médicale", nameEn: "Aesthetic medicine", nameAr: "الطب التجميلي" };

    await expect(createCategory(ctx, { ...base, code: "AEST", specialty: "cardiology" })).rejects.toBeInstanceOf(SpecialtyNotPractisedError);
    await expect(createCategory(ctx, { ...base, code: "DERM", specialty: "dermatology" })).rejects.toBeInstanceOf(DuplicateCodeError);
    const id = await createCategory(ctx, { ...base, code: "AEST", specialty: "dermatology" });
    await updateCategory(ctx, id, { ...base, code: "AEST", specialty: "shared" });
    const [saved] = await system(ctx.organizationId, (tx) => tx.select().from(serviceCategories).where(eq(serviceCategories.id, id)));
    expect(saved).toMatchObject({ code: "AEST", practiceSpecialty: null, name: { fr: "Esthétique médicale", en: "Aesthetic medicine", ar: "الطب التجميلي" } });

    // The dental restorations hold per-tooth services: they cannot become dermatology.
    await expect(updateCategory(ctx, ids.REST!, { nameFr: "Soins", code: "REST", specialty: "dermatology" })).rejects.toBeInstanceOf(DentalAnatomyError);
    await expect(updateCategory(ctx, ids.REST!, { nameFr: "Soins", code: "AEST", specialty: "dentistry" })).rejects.toBeInstanceOf(DuplicateCodeError);

    const audits = await system(ctx.organizationId, (tx) =>
      tx.select({ action: auditEvents.action, metadata: auditEvents.metadata }).from(auditEvents)
        .where(and(eq(auditEvents.entityId, id), inArray(auditEvents.action, ["catalog.category.created", "catalog.category.updated"]))));
    expect(audits.map((row) => row.action).sort()).toEqual(["catalog.category.created", "catalog.category.updated"]);
    expect(audits.find((row) => row.action === "catalog.category.updated")?.metadata).toEqual({ specialtyFrom: "dermatology", specialtyTo: null });

    const reception = { ...ctx, ...contextFor({ userId: ctx.userId, organizationId: ctx.organizationId }, "receptionist"), organization: ctx.organization };
    await expect(createCategory(reception, { ...base, code: "X1", specialty: "shared" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getMissingStarterCategories(reception)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(addMissingStarterCategories(reception)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("adds the starter lists a clinic is missing, once, without touching its own services", async () => {
    const ctx = await clinic("Prestations Ajout", ["dentistry"]);
    await system(ctx.organizationId, (tx) => tx.update(services).set({ priceMinor: 999_900 }).where(eq(services.code, "CONS-01")));
    // A clinic that took up ophthalmology before specialty lists existed has no ophthalmology category.
    await system(ctx.organizationId, (tx) =>
      tx.update(organizations).set({ practiceSpecialties: ["dentistry", "ophthalmology"] }).where(eq(organizations.id, ctx.organizationId)));
    const eye = withSpecialties(ctx, ["dentistry", "ophthalmology"]);

    const missing = await getMissingStarterCategories(eye);
    expect(missing.map((category) => [category.code, category.specialty])).toEqual([
      ["MED-CONS", "general_medicine"], ["MED-CARE", "general_medicine"],
      ["OPH", "ophthalmology"], ["MED-DOC", null],
    ]);
    expect(await addMissingStarterCategories(eye)).toBe(4);
    expect(await addMissingStarterCategories(eye)).toBe(0);
    expect(await getMissingStarterCategories(eye)).toEqual([]);

    const rows = await system(ctx.organizationId, (tx) =>
      tx.select({ code: services.code, priceMinor: services.priceMinor, isDemoPrice: services.isDemoPrice, specialty: serviceCategories.practiceSpecialty })
        .from(services).innerJoin(serviceCategories, eq(serviceCategories.id, services.categoryId)));
    expect(rows.find((row) => row.code === "CONS-01")?.priceMinor).toBe(999_900);
    expect(rows.filter((row) => row.code === "OPH-05")).toEqual([{ code: "OPH-05", priceMinor: 300_000, isDemoPrice: true, specialty: "ophthalmology" }]);
    const [added] = await system(ctx.organizationId, (tx) => tx.select({ metadata: auditEvents.metadata }).from(auditEvents).where(eq(auditEvents.action, "catalog.starter_added")));
    expect(added?.metadata).toEqual({ categories: ["MED-CONS", "MED-CARE", "OPH", "MED-DOC"] });
  });

  it("never reads or changes another clinic's categories", async () => {
    const first = await clinic("Prestations Premier", ["cardiology"]);
    const second = await clinic("Prestations Second", ["cardiology"]);
    const firstIds = await categoryIds(first);
    await expect(updateCategory(second, firstIds.CARD!, { nameFr: "Piratée", code: "CARD", specialty: "cardiology" })).rejects.toBeInstanceOf(UnknownCategoryError);
    await expect(createService(second, service(firstIds.CARD!))).rejects.toBeInstanceOf(UnknownCategoryError);
    const [card] = await system(first.organizationId, (tx) => tx.select({ name: serviceCategories.name }).from(serviceCategories).where(eq(serviceCategories.id, firstIds.CARD!)));
    expect(card!.name.fr).toBe("Cardiologie");
    expect((await getServicePickerData(second)).categories.some((category) => category.id === firstIds.CARD)).toBe(false);
  });

  it("refuses an unknown specialty on a category in the database", async () => {
    const ctx = await clinic("Prestations Controle", ["dentistry"]);
    await expectDbError(
      system(ctx.organizationId, (tx) =>
        tx.insert(serviceCategories).values({ organizationId: ctx.organizationId, code: "BAD", name: { fr: "X" }, practiceSpecialty: "astrology" })),
      /service_categories_practice_specialty_ck/,
    );
  });

  it("files existing price lists under the right specialty when the migration runs", async () => {
    const statements = readFileSync(path.resolve(__dirname, "../../drizzle/0081_service_specialties.sql"), "utf8")
      .split("--> statement-breakpoint")
      .map((part) => part.replace(/^--.*$/gm, "").trim())
      .filter((part) => part.startsWith("UPDATE"));
    expect(statements).toHaveLength(2);

    const legacy = async (name: string, specialties: PracticeSpecialty[], codes: string[]) => {
      const ctx = await clinic(name, specialties);
      await system(ctx.organizationId, async (tx) => {
        for (const code of codes) {
          await tx.insert(serviceCategories).values({ organizationId: ctx.organizationId, code, name: { fr: code } }).onConflictDoNothing();
        }
        await tx.update(serviceCategories).set({ practiceSpecialty: null });
        for (const statement of statements) await tx.execute(sql.raw(statement));
      });
      const rows = await system(ctx.organizationId, (tx) => tx.select({ code: serviceCategories.code, specialty: serviceCategories.practiceSpecialty }).from(serviceCategories));
      return Object.fromEntries(rows.map((row) => [row.code, row.specialty]));
    };

    const general = await legacy("Prestations Ancien Mixte", ["dentistry", "general_medicine"], []);
    expect(general).toMatchObject({ CONS: "dentistry", PEDO: "dentistry", "MED-CONS": "general_medicine", "MED-CARE": "general_medicine", "MED-DOC": null });
    const pediatrics = await legacy("Prestations Ancien Pediatrie", ["pediatrics"], ["MED-CONS", "MED-CARE"]);
    expect(pediatrics).toMatchObject({ "MED-CONS": "pediatrics", "MED-CARE": "pediatrics", PED: null, "MED-DOC": null });
    const several = await legacy("Prestations Ancien Plusieurs", ["pediatrics", "cardiology"], ["MED-CONS"]);
    expect(several["MED-CONS"]).toBeNull();
  });
});
