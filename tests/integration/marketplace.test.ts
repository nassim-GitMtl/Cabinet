import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  adjustMarketplacePeriod, getDirectory, listMarketplaceHistory, listMarketplaceListings, listOwnSubmissions,
  recordMarketplacePayment, saveMarketplaceListing, setMarketplaceStatus, submitListing, type ListingInput,
} from "@/features/marketplace/server";
import { listSites, updateSite } from "@/features/sites/server";
import { addDays, todayInZone } from "@/lib/dates";
import { ForbiddenError } from "@/server/auth/context";
import { db } from "@/server/db/client";
import { auditEvents, branches, marketplaceEvents, marketplaceListings, marketplacePayments, users } from "@/server/db/schema";
import { withDbContext } from "@/server/db/tenant";
import { contextFor, expectDbError, makeClinic } from "../support/factories";

const today = () => todayInZone("Africa/Algiers");
const mobile = () => `0550 ${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;
const e164 = (phone: string) => `+213${phone.replace(/\s/g, "").slice(1)}`;

const listing = (over: Partial<ListingInput> = {}): ListingInput => ({
  category: "nurse", name: "Infirmière Essai Hydra", wilaya: "16", locality: "Hydra", address: null,
  phone: mobile(), whatsapp: null, email: null, description: "Soins à domicile, pansements", ...over,
});

async function operator() {
  const home = await makeClinic("Essai Opérateur Annuaire");
  await db.update(users).set({ platformRole: "operator" }).where(eq(users.id, home.userId));
  return { userId: home.userId, fullName: "Operator", email: home.user.email };
}

const pay = (op: Awaited<ReturnType<typeof operator>>, id: string, startsOn = today(), paidUntil = addDays(today(), 29)) =>
  recordMarketplacePayment(op, id, {
    amountMinor: 300_000, currency: "DZD", method: "baridimob", reference: "BM-ANNUAIRE-1",
    receivedOn: today(), startsOn, paidUntil, note: null,
  });

describe("professional directory", () => {
  it("shows a proposal only once the operator verifies it and a paid period covers today", async () => {
    const op = await operator();
    const clinic = await makeClinic("Annuaire Hydra");
    const phone = mobile();

    const id = await submitListing(clinic, listing({ phone, name: "Infirmière Essai Kouba", locality: "Kouba" }));
    expect((await getDirectory(clinic, { wilaya: "16" })).listings.map((l) => l.id)).not.toContain(id);
    expect((await listOwnSubmissions(clinic)).find((s) => s.id === id)).toMatchObject({ status: "pending", visible: false, phone: e164(phone) });
    const [submitted] = await withDbContext({ organizationId: clinic.organizationId, actorType: "system" }, (tx) =>
      tx.select().from(auditEvents).where(eq(auditEvents.entityId, id)));
    expect(submitted).toMatchObject({ action: "marketplace.listing_submitted", metadata: { category: "nurse", wilaya: "16" } });

    await setMarketplaceStatus(op, id, "active", null);
    expect((await getDirectory(clinic, { wilaya: "16" })).listings.map((l) => l.id)).not.toContain(id);
    expect((await listMarketplaceListings(op)).find((l) => l.id === id)).toMatchObject({
      status: "active", visible: false, submittedByClinic: "Annuaire Hydra", verifiedAt: expect.any(Date),
    });

    await pay(op, id);
    const shown = await getDirectory(clinic, { wilaya: "16" });
    expect(shown.listings.find((l) => l.id === id)).toMatchObject({ name: "Infirmière Essai Kouba", locality: "Kouba", phone: e164(phone) });
    expect(shown.counts.find((c) => c.wilaya === "16" && c.category === "nurse")?.listings).toBeGreaterThanOrEqual(1);
    expect((await listOwnSubmissions(clinic)).find((s) => s.id === id)).toMatchObject({ status: "active", visible: true });

    // Other wilaya and other category do not show it; the whole country does.
    expect((await getDirectory(clinic, { wilaya: "31" })).listings.map((l) => l.id)).not.toContain(id);
    expect((await getDirectory(clinic, { wilaya: "16", category: "pharmacy" })).listings.map((l) => l.id)).not.toContain(id);
    expect((await getDirectory(clinic, { wilaya: "all", category: "nurse" })).listings.map((l) => l.id)).toContain(id);
  });

  it("opens on the wilaya of the site the person works at", async () => {
    const clinic = await makeClinic("Annuaire Oran");
    expect(await getDirectory(clinic)).toMatchObject({ siteWilaya: null, wilaya: null });
    const [site] = await listSites(clinic);
    await updateSite(clinic, site!.id, { name: site!.name, address: null, wilaya: "31", phone: null, email: null });
    expect(await getDirectory(clinic)).toMatchObject({ siteWilaya: "31", wilaya: "31" });
    expect(await getDirectory(clinic, { wilaya: "all" })).toMatchObject({ siteWilaya: "31", wilaya: null });

    await expect(updateSite(clinic, site!.id, { name: site!.name, address: null, wilaya: "70", phone: null, email: null }))
      .rejects.toMatchObject({ code: "invalidWilaya" });
    await expectDbError(withDbContext({ organizationId: clinic.organizationId, actorType: "system" }, (tx) =>
      tx.update(branches).set({ wilaya: "99" }).where(eq(branches.id, site!.id))), /branches_wilaya_ck/);
  });

  it("hides a listing when its period ends or it is suspended, and keeps every change", async () => {
    const op = await operator();
    const clinic = await makeClinic("Annuaire Expiration");
    const id = await saveMarketplaceListing(op, null, {
      ...listing({ category: "pharmacy", name: "Pharmacie Essai Centre", wilaya: "25", locality: null }),
      monthlyFeeMinor: 250_000, currency: "DZD",
    });
    const visible = async () => (await getDirectory(clinic, { wilaya: "25" })).listings.some((l) => l.id === id);
    expect(await visible()).toBe(false);

    const receipt = await pay(op, id);
    expect(await visible()).toBe(true);
    await adjustMarketplacePeriod(op, id, addDays(today(), -1), "Période corrigée");
    expect(await visible()).toBe(false);
    await adjustMarketplacePeriod(op, id, today(), "Dernier jour offert");
    expect(await visible()).toBe(true);
    await setMarketplaceStatus(op, id, "suspended", "Numéro injoignable");
    expect(await visible()).toBe(false);
    await expect(setMarketplaceStatus(op, id, "archived", " ")).rejects.toMatchObject({ code: "reasonRequired" });
    await setMarketplaceStatus(op, id, "archived", "Fermeture définitive");

    const history = await listMarketplaceHistory(op, id);
    expect(history.map((e) => e.action)).toEqual([
      "status_changed", "status_changed", "period_adjusted", "period_adjusted", "payment_recorded", "created",
    ]);
    expect(history.find((e) => e.action === "payment_recorded")?.payment).toMatchObject({ amountMinor: 300_000, method: "baridimob" });
    expect(history[0]).toMatchObject({ previousStatus: "suspended", newStatus: "archived", reason: "Fermeture définitive" });
    expect(receipt.paidUntil).toBe(addDays(today(), 29));
    expect((await listMarketplaceListings(op)).find((l) => l.id === id)).toMatchObject({ status: "archived", monthlyFeeMinor: 250_000 });
  });

  it("refuses duplicates, caps waiting proposals and checks the input", async () => {
    const clinic = await makeClinic("Annuaire Doublons");
    const phone = mobile();
    await submitListing(clinic, listing({ phone }));
    await expect(submitListing(clinic, listing({ phone, name: "Même numéro" }))).rejects.toMatchObject({ code: "duplicate" });
    await submitListing(clinic, listing({ phone, category: "care_assistant", name: "Autre métier, même numéro" }));

    await expect(submitListing(clinic, listing({ wilaya: "70" }))).rejects.toMatchObject({ code: "invalidWilaya" });
    await expect(submitListing(clinic, listing({ category: "surgeon" }))).rejects.toMatchObject({ code: "invalidCategory" });
    await expect(submitListing(clinic, listing({ phone: "12" }))).rejects.toMatchObject({ code: "invalidPhone" });
    await expect(submitListing(clinic, listing({ email: "pas-un-email" }))).rejects.toMatchObject({ code: "invalidEmail" });

    for (let i = 2; i < 20; i++) await submitListing(clinic, listing({ name: `Proposition ${i}` }));
    await expect(submitListing(clinic, listing({ name: "Une de trop" }))).rejects.toMatchObject({ code: "limit" });
  });

  it("keeps the tables behind the database functions and the right roles", async () => {
    const clinic = await makeClinic("Annuaire Accès");
    const ordinary = { userId: clinic.userId, fullName: "Owner", email: clinic.user.email };

    await expectDbError(db.select().from(marketplaceListings), /permission denied/);
    await expectDbError(db.select().from(marketplacePayments), /permission denied/);
    await expectDbError(db.select().from(marketplaceEvents), /permission denied/);
    await expect(listMarketplaceListings(ordinary)).rejects.toThrow();
    await expect(saveMarketplaceListing(ordinary, null, { ...listing(), monthlyFeeMinor: 0, currency: "DZD" })).rejects.toThrow();

    // A session that is not an active member of the clinic it names gets nothing.
    const stranger = await makeClinic("Annuaire Étranger");
    await expectDbError(withDbContext({ organizationId: clinic.organizationId, userId: stranger.userId, actorType: "staff" }, (tx) =>
      tx.execute(sql`select * from app_private.marketplace_directory(null, null)`)), /marketplace access denied/);

    const accountant = contextFor(clinic, "accountant");
    await expect(getDirectory(accountant)).rejects.toBeInstanceOf(ForbiddenError);
    const dentist = contextFor(clinic, "dentist");
    await expect(getDirectory(dentist)).resolves.toMatchObject({ listings: expect.any(Array) });
    await expect(submitListing(dentist, listing())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(submitListing(contextFor(clinic, "receptionist"), listing())).resolves.toEqual(expect.any(String));
  });
});
