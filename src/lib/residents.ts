import "server-only";
import { getConfig } from "./config";
import { getSql } from "./db";
import { HttpError, isUniqueViolation } from "./errors";
import { aliasTarget } from "./aliases";
import { normalizeHandle } from "./handles";
import type { ResidentDTO, ResidentSource } from "./types";
import { cleanProfileName, displayAvatar } from "./x-profile";

const DEMO_HANDLES = ["nova", "pixel", "juniper", "orbit", "maple", "indigo", "sable", "quill"];
const PAGE_LIMIT = 2000;

type ResidentRow = {
  handle: string;
  display_handle: string;
  join_index: number;
  created_at: Date | string;
  source: ResidentSource;
  x_user_id: string | null;
  profile_name: string | null;
  avatar_url: string | null;
  seed: string;
};

function mapRow(row: ResidentRow): ResidentDTO {
  const joinedAt = row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString();
  return {
    handle: row.handle,
    display: row.display_handle,
    index: Number(row.join_index),
    joinedAt,
    source: row.source,
    name: row.profile_name,
    avatar: displayAvatar(row.avatar_url),
    seed: row.seed || row.handle,
  };
}

/**
 * Claim a lot. An advisory transaction lock makes the join index unique even
 * when two requests arrive together. A repeat of the same handle returns the
 * existing lot instead of taking a new one.
 */
export async function claimResident(
  input: string,
  source: ResidentSource = "self",
): Promise<{ resident: ResidentDTO; created: boolean }> {
  const parsed = normalizeHandle(input);
  if (!parsed.ok) throw new HttpError(parsed.error, 400);

  const sql = getSql();
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(4815, 162342)`;
    const existing = await tx<ResidentRow[]>`
      SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
      FROM residents
      WHERE handle = ${parsed.handle}
    `;
    if (existing[0]) return { resident: mapRow(existing[0]), created: false };

    const reserved = aliasTarget(parsed.handle);
    if (reserved) {
      const canonical = await tx<ResidentRow[]>`
        SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
        FROM residents
        WHERE handle = ${reserved.handle}
      `;
      if (canonical[0]) return { resident: mapRow(canonical[0]), created: false };
      if (source !== "owner") throw new HttpError("That name is reserved.", 409);
    }

    let nextIndex: number;
    if (source === "owner") {
      const zero = await tx<{ taken: boolean }[]>`
        SELECT EXISTS(SELECT 1 FROM residents WHERE join_index = 0) AS taken
      `;
      if (!zero[0]?.taken) {
        nextIndex = 0;
      } else {
        const max = await tx<{ n: number }[]>`
          SELECT (COALESCE(MAX(join_index), -1) + 1)::int AS n FROM residents
        `;
        nextIndex = max[0]!.n;
      }
    } else {
      const max = await tx<{ n: number }[]>`
        SELECT (COALESCE(MAX(join_index), -1) + 1)::int AS n FROM residents
      `;
      nextIndex = max[0]!.n;
    }

    try {
      const inserted = await tx<ResidentRow[]>`
        INSERT INTO residents (handle, display_handle, join_index, source, seed)
        VALUES (${parsed.handle}, ${parsed.display}, ${nextIndex}, ${source}, ${parsed.handle})
        RETURNING handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
      `;
      return { resident: mapRow(inserted[0]!), created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const again = await tx<ResidentRow[]>`
        SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
        FROM residents
        WHERE handle = ${parsed.handle}
      `;
      if (again[0]) return { resident: mapRow(again[0]), created: false };
      throw error;
    }
  });
}

export async function getResident(handle: string): Promise<ResidentDTO | null> {
  const parsed = normalizeHandle(handle);
  if (!parsed.ok) return null;
  const sql = getSql();
  const rows = await sql<ResidentRow[]>`
    SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
    FROM residents
    WHERE handle = ${parsed.handle}
  `;
  if (rows[0]) return mapRow(rows[0]);
  const reserved = aliasTarget(parsed.handle);
  if (!reserved) return null;
  const canonical = await sql<ResidentRow[]>`
    SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
    FROM residents
    WHERE handle = ${reserved.handle}
  `;
  return canonical[0] ? mapRow(canonical[0]) : null;
}

export async function listResidents(after: number): Promise<{
  residents: ResidentDTO[];
  total: number;
  maxIndex: number;
}> {
  const sql = getSql();
  const rows = await sql<ResidentRow[]>`
    SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
    FROM residents
    WHERE join_index > ${after}
    ORDER BY join_index ASC
    LIMIT ${PAGE_LIMIT}
  `;
  const totals = await sql<{ total: number; max_index: number }[]>`
    SELECT count(*)::int AS total, COALESCE(MAX(join_index), -1)::int AS max_index
    FROM residents
  `;
  return {
    residents: rows.map(mapRow),
    total: totals[0]?.total ?? 0,
    maxIndex: totals[0]?.max_index ?? -1,
  };
}

export function residentPageLimit(): number {
  return PAGE_LIMIT;
}

export async function seedConfiguredOwner(): Promise<ResidentDTO | null> {
  const owner = getConfig().ownerHandle;
  if (!owner) return null;
  const parsed = normalizeHandle(owner);
  if (!parsed.ok) {
    console.error(`OWNER_HANDLE is invalid and was skipped: ${parsed.error}`);
    return null;
  }
  const sql = getSql();
  const owners = await sql<ResidentRow[]>`
    SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
    FROM residents
    WHERE source = 'owner'
    ORDER BY join_index ASC
    LIMIT 1
  `;
  const founder = owners[0];
  if (!founder) {
    const created = await claimResident(parsed.display, "owner");
    return created.resident;
  }
  if (founder.handle === parsed.handle) return mapRow(founder);
  // The seeded spelling can move to the live username. Seed, lot, and X id stay.
  // A founder row that is already some other handle is left in place, so a changed
  // OWNER_HANDLE cannot open a second lot 0.
  if (aliasTarget(founder.handle)?.handle !== parsed.handle) return mapRow(founder);
  const renamed = await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(4815, 162342)`;
    const current = await tx<ResidentRow[]>`
      SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
      FROM residents
      WHERE source = 'owner'
      ORDER BY join_index ASC
      LIMIT 1
    `;
    const row = current[0];
    if (!row || row.handle === parsed.handle || aliasTarget(row.handle)?.handle !== parsed.handle) {
      return row ? mapRow(row) : null;
    }
    await tx`UPDATE purchases SET handle = ${parsed.handle} WHERE handle = ${row.handle}`;
    const renamed = await tx<ResidentRow[]>`
      UPDATE residents
      SET handle = ${parsed.handle}, display_handle = ${parsed.display}
      WHERE handle = ${row.handle}
      RETURNING handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
    `;
    return mapRow(renamed[0]!);
  });
  return renamed ?? (await claimResident(parsed.display, "owner")).resident;
}

export async function seedDemoResidents(): Promise<void> {
  if (!getConfig().seedDemo) return;
  const rows = await getSql()<{ n: number }[]>`
    SELECT count(*)::int AS n FROM residents WHERE source <> 'owner'
  `;
  if ((rows[0]?.n ?? 0) > 0) return;
  for (const handle of DEMO_HANDLES) {
    await claimResident(handle, "demo");
  }
}

export async function knownHandles(): Promise<Set<string>> {
  const rows = await getSql()<{ handle: string }[]>`SELECT handle FROM residents`;
  return new Set(rows.map((row) => row.handle));
}

export async function knownXUserIds(): Promise<Set<string>> {
  const rows = await getSql()<{ x_user_id: string }[]>`SELECT x_user_id FROM residents WHERE x_user_id IS NOT NULL`;
  return new Set(rows.map((row) => row.x_user_id));
}

export async function getResidentByXId(xUserId: string): Promise<ResidentDTO | null> {
  if (!/^\d{1,32}$/.test(xUserId)) return null;
  const rows = await getSql()<ResidentRow[]>`
    SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
    FROM residents
    WHERE x_user_id = ${xUserId}
  `;
  return rows[0] ? mapRow(rows[0]) : null;
}

export type XAccount = {
  id: string;
  username: string;
  name: string;
  avatar: string | null;
};

/**
 * Attach an authenticated X account to a house.
 * The X user id is the stable identity. A later username change updates the
 * displayed handle and leaves join_index and seed alone, so the lot and the
 * building stay put. Linking onto a row whose x_user_id is still null (the
 * founder, or a follower reserved before this column existed) keeps that row's
 * seed, which for those rows is the handle they were created with.
 */
export async function linkOrClaimXUser(account: XAccount): Promise<{ resident: ResidentDTO; created: boolean }> {
  if (!/^\d{1,32}$/.test(account.id)) throw new HttpError("X user id was not usable.", 400);
  const parsed = normalizeHandle(account.username);
  if (!parsed.ok) throw new HttpError("X returned a handle the city cannot use.", 400);
  const name = cleanProfileName(account.name, parsed.display);
  const avatar = displayAvatar(account.avatar);

  const configuredOwnerId = getConfig().xOwnerUserId;
  const ownerKey = normalizeHandle(getConfig().ownerHandle);
  const sql = getSql();
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(4815, 162342)`;

    const load = async (where: "id" | "handle" | "founder") => {
      if (where === "id") {
        return tx<ResidentRow[]>`
          SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
          FROM residents WHERE x_user_id = ${account.id}
        `;
      }
      if (where === "handle") {
        return tx<ResidentRow[]>`
          SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
          FROM residents WHERE handle = ${parsed.handle}
        `;
      }
      return tx<ResidentRow[]>`
        SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
        FROM residents
        WHERE source = 'owner' AND (x_user_id IS NULL OR x_user_id = ${account.id})
        ORDER BY join_index ASC
        LIMIT 1
      `;
    };

    const keepFounderName = (row: ResidentRow) =>
      row.source === "owner" && ownerKey.ok && row.handle === ownerKey.handle;

    const writeLinked = async (row: ResidentRow) => {
      const freeze = keepFounderName(row);
      if (!freeze && row.handle !== parsed.handle) {
        const occupant = await tx<{ x_user_id: string | null }[]>`
          SELECT x_user_id FROM residents WHERE handle = ${parsed.handle}
        `;
        if (occupant[0]) {
          throw new HttpError(
            occupant[0].x_user_id
              ? "That handle already belongs to another house."
              : "That handle is already reserved, so this house keeps its current name.",
            409,
          );
        }
        await tx`UPDATE purchases SET handle = ${parsed.handle} WHERE handle = ${row.handle}`;
      }
      const nextHandle = freeze ? row.handle : parsed.handle;
      const nextDisplay = freeze ? row.display_handle : parsed.display;
      const updated = await tx<ResidentRow[]>`
        UPDATE residents
        SET handle = ${nextHandle},
            display_handle = ${nextDisplay},
            x_user_id = ${account.id},
            profile_name = ${name},
            avatar_url = ${avatar}
        WHERE handle = ${row.handle} AND (x_user_id IS NULL OR x_user_id = ${account.id})
        RETURNING handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
      `;
      if (!updated[0]) throw new HttpError("That house is already linked to another X account.", 409);
      return mapRow(updated[0]);
    };

    const foldDuplicateIntoFounder = async (extra: ResidentRow, founder: ResidentRow) => {
      await tx`
        DELETE FROM house_upgrades extra_upgrade
        USING house_upgrades founder_upgrade
        WHERE extra_upgrade.handle = ${extra.handle}
          AND founder_upgrade.handle = ${founder.handle}
          AND extra_upgrade.upgrade = founder_upgrade.upgrade
      `;
      await tx`UPDATE house_upgrades SET handle = ${founder.handle} WHERE handle = ${extra.handle}`;
      await tx`UPDATE purchases SET handle = ${founder.handle} WHERE handle = ${extra.handle}`;
      await tx`UPDATE residents SET x_user_id = NULL WHERE handle = ${extra.handle}`;
      const resident = await writeLinked(founder);
      await tx`DELETE FROM residents WHERE handle = ${extra.handle}`;
      return resident;
    };

    const byId = await load("id");
    const current = byId[0];
    if (current) {
      const founder = configuredOwnerId === account.id ? (await load("founder"))[0] : undefined;
      if (founder && founder.handle !== current.handle && !founder.x_user_id) {
        return { resident: await foldDuplicateIntoFounder(current, founder), created: false };
      }
      return { resident: await writeLinked(current), created: false };
    }

    const byHandle = await tx<ResidentRow[]>`
      SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
      FROM residents
      WHERE handle = ${parsed.handle}
    `;
    const named = byHandle[0];
    if (named) {
      if (named.x_user_id && named.x_user_id !== account.id) {
        throw new HttpError("That house is already linked to another X account.", 409);
      }
      return { resident: await writeLinked(named), created: false };
    }

    if (configuredOwnerId === account.id) {
      const founder = (await load("founder"))[0];
      if (founder) return { resident: await writeLinked(founder), created: false };
    }

    const reserved = aliasTarget(parsed.handle);
    if (reserved) {
      const canonical = await tx<ResidentRow[]>`
        SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
        FROM residents WHERE handle = ${reserved.handle}
      `;
      const row = canonical[0];
      const allowed = !!row && (row.x_user_id === account.id || (configuredOwnerId !== "" && configuredOwnerId === account.id));
      if (!row || !allowed) throw new HttpError("That name is reserved.", 409);
      return { resident: await writeLinked(row), created: false };
    }

    const max = await tx<{ n: number }[]>`
      SELECT (COALESCE(MAX(join_index), -1) + 1)::int AS n FROM residents
    `;
    const nextIndex = max[0]!.n;
    const seed = `x:${account.id}`;
    try {
      const inserted = await tx<ResidentRow[]>`
        INSERT INTO residents (handle, display_handle, join_index, source, x_user_id, profile_name, avatar_url, seed)
        VALUES (${parsed.handle}, ${parsed.display}, ${nextIndex}, 'x', ${account.id}, ${name}, ${avatar}, ${seed})
        RETURNING handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
      `;
      return { resident: mapRow(inserted[0]!), created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const again = await tx<ResidentRow[]>`
        SELECT handle, display_handle, join_index, created_at, source, x_user_id, profile_name, avatar_url, seed
        FROM residents
        WHERE x_user_id = ${account.id} OR handle = ${parsed.handle}
      `;
      const row = again.find((item) => item.x_user_id === account.id) ?? again[0];
      if (row?.x_user_id === account.id) return { resident: mapRow(row), created: false };
      throw new HttpError("That house is already linked to another X account.", 409);
    }
  });
}
