import "server-only";
import { getConfig } from "./config";
import { getSql } from "./db";
import { HttpError } from "./errors";
import { normalizeHandle } from "./handles";
import { claimResident, knownHandles, knownXUserIds, linkOrClaimXUser } from "./residents";
import { grantsFromBackfill, grantsFromIncremental } from "./x-order";

export type FollowerUser = {
  id: string;
  username: string;
  name?: string | null;
  avatar?: string | null;
};

type XUser = { id?: string; username?: string; name?: string; profile_image_url?: string };
type XPage = {
  data?: XUser[];
  meta?: { next_token?: string; result_count?: number };
};

type SyncState = {
  pagination_token: string | null;
  bootstrapped: boolean;
  last_run_at: Date | null;
  last_error: string | null;
  last_added: number;
  last_users_read: number;
  stopped_reason: string | null;
};

async function readState(): Promise<SyncState> {
  const rows = await getSql()<SyncState[]>`
    SELECT pagination_token, bootstrapped, last_run_at, last_error, last_added, last_users_read, stopped_reason
    FROM sync_state WHERE id = 1
  `;
  return (
    rows[0] ?? {
      pagination_token: null,
      bootstrapped: false,
      last_run_at: null,
      last_error: null,
      last_added: 0,
      last_users_read: 0,
      stopped_reason: null,
    }
  );
}

async function writeState(patch: {
  paginationToken?: string | null;
  bootstrapped?: boolean;
  lastError?: string | null;
  lastAdded: number;
  lastUsersRead: number;
  stoppedReason?: string | null;
}) {
  await getSql()`
    UPDATE sync_state
    SET pagination_token = ${patch.paginationToken ?? null},
        bootstrapped = ${patch.bootstrapped ?? false},
        last_run_at = now(),
        last_error = ${patch.lastError ?? null},
        last_added = ${patch.lastAdded},
        last_users_read = ${patch.lastUsersRead},
        stopped_reason = ${patch.stoppedReason ?? null}
    WHERE id = 1
  `;
}

async function usageCount(span: "day" | "month"): Promise<number> {
  const sql = getSql();
  const rows =
    span === "month"
      ? await sql<{ n: number }[]>`
          SELECT COALESCE(sum(users_read), 0)::int AS n
          FROM x_sync_usage
          WHERE day >= date_trunc('month', timezone('UTC', now()))::date
        `
      : await sql<{ n: number }[]>`
          SELECT COALESCE(sum(users_read), 0)::int AS n
          FROM x_sync_usage
          WHERE day = (timezone('UTC', now()))::date
        `;
  return rows[0]?.n ?? 0;
}

async function addUsage(count: number): Promise<void> {
  if (count <= 0) return;
  await getSql()`
    INSERT INTO x_sync_usage (day, users_read)
    VALUES ((timezone('UTC', now()))::date, ${count})
    ON CONFLICT (day) DO UPDATE SET users_read = x_sync_usage.users_read + ${count}
  `;
}

async function seenIds(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const sql = getSql();
  const rows = await sql<{ x_user_id: string }[]>`
    SELECT x_user_id FROM x_followers_seen WHERE x_user_id IN ${sql(ids)}
  `;
  return new Set(rows.map((row) => row.x_user_id));
}

async function rememberFollowers(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const sql = getSql();
  await sql`
    INSERT INTO x_followers_seen (x_user_id, last_seen_at)
    SELECT id, now() FROM unnest(${ids}::text[]) AS id
    ON CONFLICT (x_user_id) DO UPDATE SET last_seen_at = now()
  `;
}

async function fetchFollowerPage(paginationToken: string | null, maxResults: number): Promise<{ users: FollowerUser[]; nextToken: string | null }> {
  const { xBearerToken, xOwnerUserId } = getConfig();
  if (!xBearerToken || !xOwnerUserId) {
    throw new HttpError("X sync needs X_BEARER_TOKEN and X_OWNER_USER_ID.", 400);
  }
  if (!/^\d{1,32}$/.test(xOwnerUserId)) {
    throw new HttpError("X_OWNER_USER_ID should be the numeric user id, not the @handle.", 400);
  }

  const url = new URL(`https://api.x.com/2/users/${xOwnerUserId}/followers`);
  url.searchParams.set("max_results", String(Math.min(1000, Math.max(1, maxResults))));
  url.searchParams.set("user.fields", "id,username,name,profile_image_url");
  if (paginationToken) url.searchParams.set("pagination_token", paginationToken);

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${xBearerToken}` },
    cache: "no-store",
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240);
    throw new HttpError(`X API returned ${response.status}. ${detail}`, 502);
  }
  const body = (await response.json()) as XPage;
  const users = (body.data ?? []).flatMap((user) => {
    if (!user.id || !/^\d{1,32}$/.test(user.id) || !user.username) return [];
    return [{ id: user.id, username: user.username, name: user.name ?? null, avatar: user.profile_image_url ?? null }];
  });
  return { users, nextToken: body.meta?.next_token ?? null };
}

export async function grantFollowerUsernames(
  usernamesNewestFirst: string[],
  mode: "backfill" | "incremental",
): Promise<{ added: number; ordered: string[] }> {
  const known = await knownHandles();
  const ordered = mode === "backfill" ? grantsFromBackfill(usernamesNewestFirst, known) : grantsFromIncremental(usernamesNewestFirst, known);
  let added = 0;
  for (const display of ordered) {
    const result = await claimResident(display, "x");
    if (result.created) added += 1;
  }
  return { added, ordered };
}

/** Same ordering as the username grant, but each new house is tied to the X user id. */
export async function grantFollowerUsers(
  usersNewestFirst: FollowerUser[],
  mode: "backfill" | "incremental",
): Promise<{ added: number; ordered: string[] }> {
  const known = await knownHandles();
  const linked = await knownXUserIds();
  const fresh = usersNewestFirst.filter((user) => user.id && !linked.has(user.id));
  const usernames = fresh.map((user) => user.username);
  const ordered = mode === "backfill" ? grantsFromBackfill(usernames, known) : grantsFromIncremental(usernames, known);
  const byHandle = new Map<string, FollowerUser>();
  for (const user of fresh) {
    const parsed = normalizeHandle(user.username);
    if (parsed.ok && !byHandle.has(parsed.handle)) byHandle.set(parsed.handle, user);
  }
  let added = 0;
  for (const display of ordered) {
    const parsed = normalizeHandle(display);
    const user = parsed.ok ? byHandle.get(parsed.handle) : undefined;
    if (!user) continue;
    const result = await linkOrClaimXUser({
      id: user.id,
      username: user.username,
      name: user.name ?? user.username,
      avatar: user.avatar ?? null,
    });
    if (result.created) added += 1;
  }
  return { added, ordered };
}

export type SyncReport = {
  added: number;
  bootstrapped: boolean;
  pages: number;
  usersRead: number;
  usersReadToday: number;
  usersReadMonth: number;
  skipped?: boolean;
  reason?: string;
};

export async function syncStatus() {
  const config = getConfig();
  const state = await readState();
  const [usersReadToday, usersReadMonth] = await Promise.all([usageCount("day"), usageCount("month")]);
  return {
    enabled: config.xSyncEnabled && config.xBearerToken.length > 0,
    flag: config.xSyncEnabled,
    bearerSet: config.xBearerToken.length > 0,
    lastRunAt: state.last_run_at ? state.last_run_at.toISOString() : null,
    lastError: state.last_error,
    lastAdded: state.last_added,
    lastUsersRead: state.last_users_read,
    stoppedReason: state.stopped_reason,
    usersReadToday,
    usersReadMonth,
    dailyCap: config.xSyncDailyUserCap,
    perRunCap: config.xSyncMaxUsersPerRun,
    bootstrapped: state.bootstrapped,
  };
}

/**
 * Read followers newest-first. A saved pagination token continues an unfinished
 * backfill so those pages are not requested again. A page that contains an id
 * we have already stored ends the walk. Nothing here runs unless sync is on
 * and a bearer token is set, and sign-in does not call it.
 */
export async function syncFollowers(): Promise<SyncReport> {
  const config = getConfig();
  const idle = { added: 0, bootstrapped: false, pages: 0, usersRead: 0, usersReadToday: 0, usersReadMonth: 0, skipped: true as const };
  if (!config.xSyncEnabled || !config.xBearerToken) {
    return { ...idle, reason: !config.xSyncEnabled ? "X sync is off." : "X_BEARER_TOKEN is not set." };
  }

  const sql = getSql();
  const reserved = await sql.reserve();
  let locked = false;
  try {
    const lock = await reserved<{ locked: boolean }[]>`SELECT pg_try_advisory_lock(4815, 162343) AS locked`;
    locked = lock[0]?.locked === true;
    if (!locked) {
      const [usersReadToday, usersReadMonth] = await Promise.all([usageCount("day"), usageCount("month")]);
      return { ...idle, skipped: true, reason: "A sync is already running.", usersReadToday, usersReadMonth };
    }

    const state = await readState();
    const alreadyToday = await usageCount("day");
    const roomToday = config.xSyncDailyUserCap - alreadyToday;
    if (roomToday <= 0) {
      await writeState({
        paginationToken: state.pagination_token,
        bootstrapped: state.bootstrapped,
        lastError: null,
        lastAdded: 0,
        lastUsersRead: 0,
        stoppedReason: "daily cap",
      });
      return {
        added: 0,
        bootstrapped: state.bootstrapped,
        pages: 0,
        usersRead: 0,
        usersReadToday: alreadyToday,
        usersReadMonth: await usageCount("month"),
        reason: "daily cap",
      };
    }

    const budget = Math.min(config.xSyncMaxUsersPerRun, roomToday);
    const ordering = state.pagination_token ? "backfill" : "incremental";
    let token = state.pagination_token;
    let pages = 0;
    let usersRead = 0;
    let added = 0;
    let hitSeen = false;
    let nextToken: string | null = null;

    while (pages < config.xSyncMaxPages && usersRead < budget) {
      const page = await fetchFollowerPage(token, budget - usersRead);
      pages += 1;
      usersRead += page.users.length;
      await addUsage(page.users.length);
      nextToken = page.nextToken;
      const ids = page.users.map((user) => user.id);
      const known = await seenIds(ids);
      if (ids.some((id) => known.has(id))) hitSeen = true;
      const fresh = page.users.filter((user) => !known.has(user.id));
      if (fresh.length > 0) {
        const granted = await grantFollowerUsers(fresh, ordering);
        added += granted.added;
      }
      await rememberFollowers(ids);
      token = page.nextToken;
      if (hitSeen || !page.nextToken || page.users.length === 0) break;
    }

    const resume = !hitSeen && nextToken && usersRead >= budget ? nextToken : !hitSeen && nextToken && pages >= config.xSyncMaxPages ? nextToken : null;
    const bootstrapped = resume == null;
    const stoppedReason = hitSeen ? "caught up" : resume ? "run cap" : "end of list";
    await writeState({
      paginationToken: resume,
      bootstrapped,
      lastError: null,
      lastAdded: added,
      lastUsersRead: usersRead,
      stoppedReason,
    });
    const [usersReadToday, usersReadMonth] = await Promise.all([usageCount("day"), usageCount("month")]);
    return { added, bootstrapped, pages, usersRead, usersReadToday, usersReadMonth, reason: stoppedReason };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 400) : "X sync failed";
    const state = await readState().catch(() => null);
    if (state) {
      await writeState({
        paginationToken: state.pagination_token,
        bootstrapped: state.bootstrapped,
        lastError: message,
        lastAdded: 0,
        lastUsersRead: 0,
        stoppedReason: "error",
      }).catch(() => undefined);
    }
    throw error;
  } finally {
    if (locked) await reserved`SELECT pg_advisory_unlock(4815, 162343)`.catch(() => undefined);
    reserved.release();
  }
}
