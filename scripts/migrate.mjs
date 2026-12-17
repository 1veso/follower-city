import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required. Example: postgres://user:pass@host:5432/follower_city");
  process.exit(1);
}

const local = /localhost|127\.0\.0\.1/.test(url);
const sql = postgres(url, {
  max: 1,
  ssl: local ? false : "require",
  prepare: false,
  onnotice: () => undefined,
});

const dir = join(dirname(fileURLToPath(import.meta.url)), "../db/migrations");
const files = readdirSync(dir)
  .filter((file) => file.endsWith(".sql"))
  .sort();
for (const file of files) {
  await sql.unsafe(readFileSync(join(dir, file), "utf8"));
  console.log(`Applied db/migrations/${file}`);
}
await sql.end();
