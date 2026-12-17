import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { recordAdEvent } from "./analytics";
import { closeDb, ensureReady, getSql, resetForTests } from "./db";
import { claimResident } from "./residents";
import { applyOwnedUpgrade, claimPurchase, createPendingPurchase, markPurchasePaid } from "./purchases";

function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_TEST ?? "postgres://follower:follower@127.0.0.1:5432/follower_city_test";
  const dbName = url.split("?")[0]?.split("/").pop() ?? "";
  if (!dbName.toLowerCase().includes("test")) {
    throw new Error(`Refusing to wipe database "${dbName}". Point DATABASE_URL_TEST at a database whose name includes "test".`);
  }
  return url;
}

beforeAll(async () => {
  process.env.DATABASE_URL = testDatabaseUrl();
  process.env.PG_POOL_MAX = "15";
  process.env.OWNER_HANDLE = "";
  process.env.SEED_DEMO_RESIDENTS = "false";
  process.env.SEED_DEMO_CAMPAIGN = "false";
  resetForTests();
  await ensureReady();
});

beforeEach(async () => {
  const sql = getSql();
  await sql`DELETE FROM ad_events`;
  await sql`DELETE FROM purchases`;
  await sql`DELETE FROM house_upgrades`;
  await sql`DELETE FROM residents`;
});

afterAll(async () => {
  await closeDb();
});

it("counts an impression once per visitor and every time without one", async () => {
  const first = await recordAdEvent({ slotId: "roof-downtown", campaignId: "camp", type: "impression", visitorId: "visitor-12345678" });
  const second = await recordAdEvent({ slotId: "roof-downtown", campaignId: "camp", type: "impression", visitorId: "visitor-12345678" });
  const anonA = await recordAdEvent({ slotId: "roof-downtown", campaignId: "camp", type: "impression", visitorId: null });
  const anonB = await recordAdEvent({ slotId: "roof-downtown", campaignId: "camp", type: "impression", visitorId: null });
  expect(first).toBe("stored");
  expect(second).toBe("duplicate");
  expect(anonA).toBe("stored");
  expect(anonB).toBe("stored");
  const rows = await getSql()`SELECT count(*)::int AS n FROM ad_events WHERE event_type = 'impression'`;
  expect(rows[0]?.n).toBe(3);
});

it("pays a checkout once and applies the upgrade only when the handle is confirmed", async () => {
  await claimResident("nova");
  const purchase = await createPendingPurchase({ handle: "nova", upgrade: "helipad", email: "nova@example.com", amountCents: 800 });
  expect(await markPurchasePaid({ purchaseId: purchase.id, stripeSessionId: "cs_test_nova" })).toBe("paid");
  expect(await markPurchasePaid({ purchaseId: purchase.id, stripeSessionId: "cs_test_nova" })).toBe("duplicate");

  const before = await getSql()`SELECT upgrade FROM house_upgrades WHERE handle = 'nova'`;
  expect(before).toHaveLength(0);

  await expect(claimPurchase(purchase.claimToken, "harbor")).rejects.toMatchObject({ status: 400 });
  const claimed = await claimPurchase(purchase.claimToken, "nova");
  expect(claimed.status).toBe("claimed");
  const after = await getSql()`SELECT upgrade FROM house_upgrades WHERE handle = 'nova'`;
  expect(after.map((row) => row.upgrade)).toEqual(["helipad"]);
  await expect(claimPurchase(purchase.claimToken, "nova")).rejects.toMatchObject({ status: 409 });
});

it("applies a paid upgrade without a second confirmation", async () => {
  await claimResident("nova");
  const purchase = await createPendingPurchase({
    handle: "nova",
    upgrade: "neon",
    email: "owner@session.follower.city",
    amountCents: 500,
  });
  expect(await markPurchasePaid({ purchaseId: purchase.id, stripeSessionId: "cs_test_apply" })).toBe("paid");
  expect(await applyOwnedUpgrade(purchase.id)).toBe("applied");
  const rows = await getSql()<{ upgrade: string }[]>`SELECT upgrade FROM house_upgrades WHERE handle = 'nova'`;
  expect(rows.map((row) => row.upgrade)).toEqual(["neon"]);
  const status = await getSql()<{ status: string }[]>`SELECT status FROM purchases WHERE id = ${purchase.id}`;
  expect(status[0]?.status).toBe("claimed");
  expect(await applyOwnedUpgrade(purchase.id)).toBe("applied");
});
