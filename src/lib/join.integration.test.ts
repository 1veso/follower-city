import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { closeDb, ensureReady, getSql, resetForTests } from "./db";
import { assertAdminLoginAllowed, consumeJoinAttempt, noteAdminFailure, noteAdminSuccess } from "./rate-limit";
import { claimResident, getResident, linkOrClaimXUser, listResidents, seedConfiguredOwner } from "./residents";
import { grantFollowerUsernames, grantFollowerUsers, syncFollowers, syncStatus } from "./x-sync";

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
  process.env.DOWNTOWN_MAX_INDEX = "24";
  process.env.MIDTOWN_MAX_INDEX = "120";
  process.env.JOIN_RATE_LIMIT = "8";
  process.env.JOIN_RATE_WINDOW_SEC = "600";
  resetForTests();
  await ensureReady();
});

beforeEach(async () => {
  const sql = getSql();
  await sql`DELETE FROM house_upgrades`;
  await sql`DELETE FROM residents`;
  await sql`DELETE FROM join_attempts`;
  await sql`DELETE FROM rate_hits`;
  await sql`DELETE FROM admin_login_guard`;
  await sql`DELETE FROM x_followers_seen`;
  await sql`DELETE FROM x_sync_usage`;
  await sql`
    UPDATE sync_state
    SET pagination_token = NULL, bootstrapped = false, last_error = NULL, last_added = 0, last_users_read = 0, stopped_reason = NULL
    WHERE id = 1
  `;
});

afterAll(async () => {
  await closeDb();
});

it("assigns unique sequential lots when joins arrive together", async () => {
  const handles = Array.from({ length: 25 }, (_, index) => `fan_${index}`);
  const results = await Promise.all(handles.map((handle) => claimResident(handle)));
  const indices = results.map((result) => result.resident.index).sort((a, b) => a - b);
  expect(new Set(indices).size).toBe(25);
  expect(indices).toEqual(handles.map((_, index) => index));
  expect(results.every((result) => result.created)).toBe(true);
}, 20_000);

it("returns the existing lot for a duplicate handle, including case and @", async () => {
  const results = await Promise.all([
    claimResident("Ada_Lovelace"),
    claimResident("@ada_lovelace"),
    claimResident("ADA_LOVELACE"),
    claimResident("  @Ada_Lovelace "),
  ]);
  const indices = new Set(results.map((result) => result.resident.index));
  expect(indices.size).toBe(1);
  expect(results.filter((result) => result.created)).toHaveLength(1);
  expect(results.every((result) => result.resident.handle === "ada_lovelace")).toBe(true);
  expect(results.find((result) => result.created)?.resident.display).toBe("Ada_Lovelace");

  const again = await claimResident("ada_lovelace");
  expect(again.created).toBe(false);
  expect(again.resident.index).toBe([...indices][0]);
  expect(again.resident.display).toBe("Ada_Lovelace");
});

it("rejects handles that are not X-style names", async () => {
  await expect(claimResident("<script>alert(1)</script>")).rejects.toMatchObject({ status: 400 });
  await expect(claimResident("has space")).rejects.toMatchObject({ status: 400 });
  const listed = await listResidents(-1);
  expect(listed.total).toBe(0);
});

it("gives the configured owner lot 0 and keeps it on a later join", async () => {
  process.env.OWNER_HANDLE = "Harbor";
  const owner = await seedConfiguredOwner();
  expect(owner).toMatchObject({ handle: "harbor", display: "Harbor", index: 0, source: "owner" });
  const fan = await claimResident("early_fan");
  expect(fan.resident.index).toBe(1);
  const repeat = await claimResident("@harbor");
  expect(repeat.created).toBe(false);
  expect(repeat.resident.index).toBe(0);
  expect(repeat.resident.source).toBe("owner");
  process.env.OWNER_HANDLE = "";
});

it("does not insert demo residents unless the flag is on", async () => {
  process.env.SEED_DEMO_RESIDENTS = "false";
  resetForTests();
  await ensureReady();
  expect((await listResidents(-1)).total).toBe(0);

  process.env.SEED_DEMO_RESIDENTS = "true";
  process.env.OWNER_HANDLE = "harbor";
  resetForTests();
  await ensureReady();
  const seeded = await listResidents(-1);
  expect(seeded.residents.find((resident) => resident.handle === "harbor")).toMatchObject({ index: 0, source: "owner" });
  expect(seeded.residents.some((resident) => resident.handle === "nova" && resident.source === "demo")).toBe(true);
  expect(seeded.total).toBeGreaterThan(1);

  process.env.SEED_DEMO_RESIDENTS = "false";
  process.env.OWNER_HANDLE = "";
});

it("rate limits join attempts per IP", async () => {
  process.env.JOIN_RATE_LIMIT = "3";
  await consumeJoinAttempt("203.0.113.9");
  await consumeJoinAttempt("203.0.113.9");
  await consumeJoinAttempt("203.0.113.9");
  await expect(consumeJoinAttempt("203.0.113.9")).rejects.toMatchObject({ status: 429, retryAfter: expect.any(Number) });
  await expect(consumeJoinAttempt("203.0.113.10")).resolves.toBeUndefined();
  process.env.JOIN_RATE_LIMIT = "8";
});

it("locks the admin desk after repeated failures", async () => {
  process.env.RATE_ADMIN_IP = "2";
  process.env.RATE_ADMIN_LOCK_SEC = "300";
  try {
    await noteAdminFailure("198.51.100.8");
    await noteAdminFailure("198.51.100.8");
    await expect(assertAdminLoginAllowed("198.51.100.8")).rejects.toMatchObject({ status: 429 });
    await noteAdminSuccess("198.51.100.9");
    await expect(assertAdminLoginAllowed("198.51.100.9")).resolves.toBeUndefined();
  } finally {
    delete process.env.RATE_ADMIN_IP;
    delete process.env.RATE_ADMIN_LOCK_SEC;
  }
});

it("grants synced followers in follow order and skips someone who already joined", async () => {
  await claimResident("pixel");
  const backfill = await grantFollowerUsernames(["newer", "pixel", "oldest"], "backfill");
  expect(backfill.ordered).toEqual(["oldest", "newer"]);
  expect(backfill.added).toBe(2);
  const listed = await listResidents(-1);
  expect(listed.residents.map((resident) => [resident.handle, resident.index, resident.source])).toEqual([
    ["pixel", 0, "self"],
    ["oldest", 1, "x"],
    ["newer", 2, "x"],
  ]);

  const incremental = await grantFollowerUsernames(["brand_new", "slightly_older", "newer", "ignored"], "incremental");
  expect(incremental.ordered).toEqual(["slightly_older", "brand_new"]);
  const after = await listResidents(2);
  expect(after.residents.map((resident) => resident.handle)).toEqual(["slightly_older", "brand_new"]);
});

it("keeps the founder's lot and seed when they sign in, and follows a later rename", async () => {
  const founder = await claimResident("AeternitaxNex", "owner");
  expect(founder.resident).toMatchObject({ index: 0, seed: "aeternitaxnex", source: "owner" });
  const linked = await linkOrClaimXUser({
    id: "9001",
    username: "AeternitaxNex",
    name: "Aeternitas",
    avatar: "https://pbs.twimg.com/profile_images/1/a_normal.jpg",
  });
  expect(linked.created).toBe(false);
  expect(linked.resident).toMatchObject({
    index: 0,
    handle: "aeternitaxnex",
    seed: "aeternitaxnex",
    source: "owner",
    name: "Aeternitas",
    avatar: "https://pbs.twimg.com/profile_images/1/a_400x400.jpg",
  });
  await getSql()`INSERT INTO house_upgrades (handle, upgrade) VALUES ('aeternitaxnex', 'neon')`;
  const renamed = await linkOrClaimXUser({ id: "9001", username: "NewName", name: "Aeternitas", avatar: null });
  expect(renamed.resident).toMatchObject({ handle: "newname", display: "NewName", index: 0, seed: "aeternitaxnex", source: "owner" });
  const upgrades = await getSql()<{ handle: string }[]>`SELECT handle FROM house_upgrades`;
  expect(upgrades.map((row) => row.handle)).toEqual(["newname"]);
});

it("builds a new X house from the user id and refuses a second account on that handle", async () => {
  const created = await linkOrClaimXUser({
    id: "200",
    username: "pixel",
    name: "Pixel",
    avatar: "https://evil.example/a.png",
  });
  expect(created.created).toBe(true);
  expect(created.resident).toMatchObject({ handle: "pixel", index: 0, seed: "x:200", avatar: null, source: "x" });
  await expect(linkOrClaimXUser({ id: "201", username: "pixel", name: "Other", avatar: null })).rejects.toMatchObject({ status: 409 });
});

it("does not take over a reserved handle that is not linked to this X account", async () => {
  await claimResident("taken", "self");
  await linkOrClaimXUser({ id: "300", username: "original", name: "Original", avatar: null });
  await expect(linkOrClaimXUser({ id: "300", username: "taken", name: "Original", avatar: null })).rejects.toMatchObject({ status: 409 });
  expect(await getResident("taken")).toMatchObject({ index: 0, seed: "taken" });
  expect(await getResident("original")).toMatchObject({ index: 1, seed: "x:300" });
});

it("keeps the founder house when the live X username is spelled differently", async () => {
  process.env.OWNER_HANDLE = "AeternitaxNex";
  process.env.X_OWNER_USER_ID = "";
  try {
  const founder = await claimResident("AeternitaxNex", "owner");
  expect(founder.resident).toMatchObject({ index: 0, handle: "aeternitaxnex", seed: "aeternitaxnex", source: "owner" });

  const duplicate = await linkOrClaimXUser({
    id: "1965839849279336448",
    username: "AeternitasNex",
    name: "Aeternitas Nexoria",
    avatar: "https://pbs.twimg.com/profile_images/1/a_normal.jpg",
  });
  expect(duplicate.created).toBe(true);
  expect(duplicate.resident).toMatchObject({ handle: "aeternitasnex", index: 1, seed: "x:1965839849279336448", source: "x" });

  process.env.X_OWNER_USER_ID = "1965839849279336448";
  const repaired = await linkOrClaimXUser({
    id: "1965839849279336448",
    username: "AeternitasNex",
    name: "Aeternitas Nexoria",
    avatar: "https://pbs.twimg.com/profile_images/1/a_normal.jpg",
  });
  expect(repaired.created).toBe(false);
  expect(repaired.resident).toMatchObject({
    handle: "aeternitaxnex",
    display: "AeternitaxNex",
    index: 0,
    seed: "aeternitaxnex",
    source: "owner",
    name: "Aeternitas Nexoria",
    avatar: "https://pbs.twimg.com/profile_images/1/a_400x400.jpg",
  });
  const after = await listResidents(-1);
  expect(after.total).toBe(1);
  expect(after.residents.map((resident) => resident.index)).toEqual([0]);

  const again = await linkOrClaimXUser({
    id: "1965839849279336448",
    username: "AeternitasNex",
    name: "Aeternitas Nexoria",
    avatar: null,
  });
  expect(again.created).toBe(false);
  expect(again.resident.index).toBe(0);
  expect((await listResidents(-1)).total).toBe(1);

  const stranger = await linkOrClaimXUser({ id: "555", username: "someoneelse", name: "Someone", avatar: null });
  expect(stranger.created).toBe(true);
  expect(stranger.resident.index).toBe(1);
  expect((await getResident("aeternitaxnex"))?.source).toBe("owner");
  } finally {
    process.env.OWNER_HANDLE = "";
    process.env.X_OWNER_USER_ID = "";
  }
});

it("links the configured owner id onto lot 0 before creating a house", async () => {
  process.env.OWNER_HANDLE = "AeternitaxNex";
  process.env.X_OWNER_USER_ID = "1965839849279336448";
  try {
  await claimResident("AeternitaxNex", "owner");
  const [first, second] = await Promise.all([
    linkOrClaimXUser({ id: "1965839849279336448", username: "AeternitasNex", name: "Aeternitas Nexoria", avatar: null }),
    linkOrClaimXUser({ id: "1965839849279336448", username: "AeternitasNex", name: "Aeternitas Nexoria", avatar: null }),
  ]);
  expect([first, second].every((result) => result.resident.index === 0 && result.resident.seed === "aeternitaxnex")).toBe(true);
  expect((await listResidents(-1)).total).toBe(1);
  } finally {
    process.env.OWNER_HANDLE = "";
    process.env.X_OWNER_USER_ID = "";
  }
});

it("renames the founder to the live spelling and reserves the old one", async () => {
  process.env.OWNER_HANDLE = "AeternitasNex";
  process.env.X_OWNER_USER_ID = "1965839849279336448";
  try {
    await getSql()`
      INSERT INTO residents (handle, display_handle, join_index, source, seed, x_user_id, profile_name)
      VALUES ('aeternitaxnex', 'AeternitaxNex', 0, 'owner', 'aeternitaxnex', '1965839849279336448', 'Aeternitas Nexoria')
    `;
    const renamed = await seedConfiguredOwner();
    expect(renamed).toMatchObject({
      handle: "aeternitasnex",
      display: "AeternitasNex",
      index: 0,
      seed: "aeternitaxnex",
      source: "owner",
    });
    const alias = await claimResident("AeternitaxNex", "self");
    expect(alias.created).toBe(false);
    expect(alias.resident.handle).toBe("aeternitasnex");
    expect(await getResident("AeternitaxNex")).toMatchObject({ handle: "aeternitasnex", index: 0, seed: "aeternitaxnex" });
    await expect(linkOrClaimXUser({ id: "777", username: "AeternitaxNex", name: "Squat", avatar: null })).rejects.toMatchObject({ status: 409 });
    const signedIn = await linkOrClaimXUser({
      id: "1965839849279336448",
      username: "AeternitasNex",
      name: "Aeternitas Nexoria",
      avatar: null,
    });
    expect(signedIn.created).toBe(false);
    expect(signedIn.resident).toMatchObject({ handle: "aeternitasnex", index: 0, seed: "aeternitaxnex", source: "owner" });
    expect((await listResidents(-1)).total).toBe(1);
  } finally {
    process.env.OWNER_HANDLE = "";
    process.env.X_OWNER_USER_ID = "";
  }
});

it("reads each follower once, stops at a known id, and honors the daily cap", async () => {
  process.env.X_BEARER_TOKEN = "";
  process.env.X_SYNC_ENABLED = "true";
  process.env.X_OWNER_USER_ID = "1965839849279336448";
  process.env.X_SYNC_MAX_USERS_PER_RUN = "2";
  process.env.X_SYNC_DAILY_USER_CAP = "2";
  process.env.X_SYNC_MAX_PAGES = "5";
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const token = new URL(url).searchParams.get("pagination_token");
    const data = token
      ? [{ id: "9002", username: "laterfan", name: "Later" }]
      : [
          { id: "9001", username: "newfan", name: "New" },
          { id: "9002", username: "laterfan", name: "Later" },
        ];
    return new Response(JSON.stringify({ data, meta: { next_token: token ? null : "page-2" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const missingBearer = await syncFollowers();
    expect(missingBearer.skipped).toBe(true);
    expect(calls).toHaveLength(0);
    process.env.X_BEARER_TOKEN = "test-bearer";
    const first = await syncFollowers();
    expect(first.skipped).toBeUndefined();
    expect(first.usersRead).toBe(2);
    expect(first.usersReadToday).toBe(2);
    expect(first.added).toBe(2);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("max_results=2");
    const capped = await syncFollowers();
    expect(capped.reason).toBe("daily cap");
    expect(capped.usersRead).toBe(0);
    expect(calls).toHaveLength(1);
    process.env.X_SYNC_DAILY_USER_CAP = "10";
    const second = await syncFollowers();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain("pagination_token=page-2");
    expect(second.usersRead).toBe(1);
    expect(second.added).toBe(0);
    expect(second.reason).toBe("caught up");
    const status = await syncStatus();
    expect(status.usersReadToday).toBe(3);
    expect(status.usersReadMonth).toBe(3);
    expect(status.enabled).toBe(true);
    expect(status.lastRunAt).toBeTruthy();
  } finally {
    globalThis.fetch = original;
    process.env.X_SYNC_ENABLED = "false";
    process.env.X_BEARER_TOKEN = "";
    process.env.X_OWNER_USER_ID = "";
    delete process.env.X_SYNC_MAX_USERS_PER_RUN;
    delete process.env.X_SYNC_DAILY_USER_CAP;
    delete process.env.X_SYNC_MAX_PAGES;
  }
});

it("stores the X id on followers granted by sync", async () => {
  const granted = await grantFollowerUsers(
    [
      { id: "8", username: "newer", name: "Newer" },
      { id: "9", username: "older", name: "Older" },
    ],
    "backfill",
  );
  expect(granted.ordered).toEqual(["older", "newer"]);
  expect(await getResident("older")).toMatchObject({ index: 0, seed: "x:9" });
  expect(await getResident("newer")).toMatchObject({ index: 1, seed: "x:8" });
  const again = await linkOrClaimXUser({ id: "9", username: "older", name: "Older", avatar: null });
  expect(again.created).toBe(false);
  expect(again.resident.index).toBe(0);
});
