import type { Thresholds } from "./types";

function intEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw == null || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export function getConfig() {
  const downtownMaxIndex = intEnv("DOWNTOWN_MAX_INDEX", 24, 0, 1_000_000);
  let midtownMaxIndex = intEnv("MIDTOWN_MAX_INDEX", 120, 0, 5_000_000);
  if (midtownMaxIndex < downtownMaxIndex) midtownMaxIndex = downtownMaxIndex;

  return {
    databaseUrl: process.env.DATABASE_URL ?? "",
    ownerHandle: (process.env.OWNER_HANDLE ?? "").trim(),
    downtownMaxIndex,
    midtownMaxIndex,
    rateWindowSec: intEnv("RATE_WINDOW_SEC", intEnv("JOIN_RATE_WINDOW_SEC", 600, 1, 86_400), 1, 86_400),
    rateAuthIp: intEnv("RATE_AUTH_IP", 30, 1, 10_000),
    rateAuthSession: intEnv("RATE_AUTH_SESSION", 12, 1, 10_000),
    rateClaimIp: intEnv("RATE_CLAIM_IP", intEnv("JOIN_RATE_LIMIT", 8, 1, 1000), 1, 10_000),
    rateClaimSession: intEnv("RATE_CLAIM_SESSION", 6, 1, 10_000),
    rateAnalyticsIp: intEnv("RATE_ANALYTICS_IP", 240, 1, 100_000),
    rateAnalyticsSession: intEnv("RATE_ANALYTICS_SESSION", 120, 1, 100_000),
    rateCheckoutIp: intEnv("RATE_CHECKOUT_IP", 10, 1, 10_000),
    rateCheckoutSession: intEnv("RATE_CHECKOUT_SESSION", 6, 1, 10_000),
    rateAdminIp: intEnv("RATE_ADMIN_IP", 5, 1, 1000),
    rateAdminWindowSec: intEnv("RATE_ADMIN_WINDOW_SEC", 900, 1, 86_400),
    rateAdminLockSec: intEnv("RATE_ADMIN_LOCK_SEC", 1800, 60, 86_400),
    seedDemo: process.env.SEED_DEMO_RESIDENTS === "true",
    xSyncEnabled: process.env.X_SYNC_ENABLED === "true",
    xBearerToken: (process.env.X_BEARER_TOKEN ?? "").trim(),
    xOwnerUserId: (process.env.X_OWNER_USER_ID ?? "").trim(),
    xSyncMaxPages: intEnv("X_SYNC_MAX_PAGES", 10, 1, 100),
    xSyncMaxUsersPerRun: intEnv("X_SYNC_MAX_USERS_PER_RUN", 500, 1, 5000),
    xSyncDailyUserCap: intEnv("X_SYNC_DAILY_USER_CAP", 1000, 1, 100_000),
    cronSecret: (process.env.CRON_SECRET ?? "").trim(),
    poolMax: intEnv("PG_POOL_MAX", 3, 1, 20),
  };
}

export function thresholdsFromConfig(): Thresholds {
  const config = getConfig();
  return {
    downtownMaxIndex: config.downtownMaxIndex,
    midtownMaxIndex: config.midtownMaxIndex,
  };
}

export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/$/, "")}`;
  return "http://127.0.0.1:3847";
}
