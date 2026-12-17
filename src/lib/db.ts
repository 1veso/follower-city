import "server-only";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres, { type Sql } from "postgres";
import { getConfig } from "./config";

const pools = new Map<string, Sql>();
let ready: Promise<void> | null = null;

function sslFor(url: string): false | "require" {
  return /localhost|127\.0\.0\.1/.test(url) ? false : "require";
}

export function getSql(url = process.env.DATABASE_URL): Sql {
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  let sql = pools.get(url);
  if (!sql) {
    sql = postgres(url, {
      max: getConfig().poolMax,
      idle_timeout: 20,
      connect_timeout: 15,
      ssl: sslFor(url),
      prepare: false,
      onnotice: () => undefined,
    });
    pools.set(url, sql);
  }
  return sql;
}

export async function ensureReady(): Promise<void> {
  if (!ready) {
    ready = bootstrap().catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}

async function bootstrap(): Promise<void> {
  const sql = getSql();
  const dir = path.join(process.cwd(), "db/migrations");
  const files = readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await sql.unsafe(readFileSync(path.join(dir, file), "utf8"));
  }
  const { seedConfiguredOwner, seedDemoResidents } = await import("./residents");
  const { seedDemoCampaign } = await import("./ads-db");
  await seedConfiguredOwner();
  await seedDemoResidents();
  await seedDemoCampaign();
}

export function resetForTests(): void {
  ready = null;
}

export async function closeDb(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  const sql = pools.get(url);
  if (!sql) return;
  await sql.end({ timeout: 5 });
  pools.delete(url);
  ready = null;
}
