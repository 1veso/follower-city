import "server-only";
import { isObviousBot } from "./bot";
import { getConfig } from "./config";
import { getSql } from "./db";
import { HttpError } from "./errors";
import { HONEYPOT_FIELD } from "./form-fields";
import { formNonceValid } from "./form-nonce";
import { clientIp } from "./request";
import { readCookie, readSession, SESSION_COOKIE } from "./session";

export type RateScope = "auth" | "claim" | "analytics" | "checkout" | "admin";

type Rule = { ip: number; session: number; windowSec: number };

function ruleFor(scope: RateScope): Rule {
  const config = getConfig();
  if (scope === "auth") return { ip: config.rateAuthIp, session: config.rateAuthSession, windowSec: config.rateWindowSec };
  if (scope === "claim") return { ip: config.rateClaimIp, session: config.rateClaimSession, windowSec: config.rateWindowSec };
  if (scope === "analytics") return { ip: config.rateAnalyticsIp, session: config.rateAnalyticsSession, windowSec: config.rateWindowSec };
  if (scope === "checkout") return { ip: config.rateCheckoutIp, session: config.rateCheckoutSession, windowSec: config.rateWindowSec };
  return { ip: config.rateAdminIp, session: config.rateAdminIp, windowSec: config.rateAdminWindowSec };
}

export function sessionSubject(request: Request): string | null {
  const session = readSession(readCookie(request.headers.get("cookie"), SESSION_COOKIE));
  return session ? `x:${session.sub}` : null;
}

export async function consumeRateLimit(scope: string, subject: string, limit: number, windowSec: number): Promise<void> {
  const safeSubject = subject.slice(0, 128) || "unknown";
  const safeScope = scope.slice(0, 64);
  const sql = getSql();
  const rows = await sql<{ hits: number; retry_after: number }[]>`
    WITH win AS (
      SELECT to_timestamp(floor(extract(epoch FROM now()) / ${windowSec}) * ${windowSec}) AS start
    ),
    upsert AS (
      INSERT INTO rate_hits (scope, subject, window_start, hits)
      SELECT ${safeScope}, ${safeSubject}, win.start, 1 FROM win
      ON CONFLICT (scope, subject, window_start)
      DO UPDATE SET hits = rate_hits.hits + 1
      RETURNING hits, window_start
    )
    SELECT hits,
      GREATEST(1, ceil(extract(epoch FROM (window_start + make_interval(secs => ${windowSec}) - now()))))::int AS retry_after
    FROM upsert
  `;
  const hits = rows[0]?.hits ?? 0;
  if (hits > limit) {
    throw new HttpError("Too many requests. Try again shortly.", 429, rows[0]?.retry_after ?? windowSec);
  }
  if (Math.random() < 0.02) {
    await sql`DELETE FROM rate_hits WHERE window_start < now() - interval '2 days'`;
  }
}

/** Join attempts share the claim IP bucket. */
export async function consumeJoinAttempt(ip: string): Promise<void> {
  const { rateClaimIp, rateWindowSec } = getConfig();
  await consumeRateLimit("claim:ip", ip.slice(0, 64) || "unknown", rateClaimIp, rateWindowSec);
}

export function assertNotBot(request: Request): void {
  if (isObviousBot(request.headers.get("user-agent"))) {
    throw new HttpError("This action is not available to automated clients.", 403);
  }
}

export function assertFormProof(body: Record<string, unknown>): void {
  const trap = body[HONEYPOT_FIELD];
  if (typeof trap === "string" && trap.trim() !== "") {
    throw new HttpError("That form could not be sent.", 400);
  }
  if (!formNonceValid(body.nonce)) {
    throw new HttpError("That form expired. Reload it and try again.", 400);
  }
}

/**
 * Per-IP and, when a session or visitor id is present, per-session.
 * Both counters live in Postgres so they hold on serverless.
 */
export async function guardWrite(request: Request, scope: RateScope, sessionKey?: string | null): Promise<void> {
  assertNotBot(request);
  const rule = ruleFor(scope);
  await consumeRateLimit(`${scope}:ip`, clientIp(request), rule.ip, rule.windowSec);
  const session = (sessionKey ?? sessionSubject(request) ?? "").trim().slice(0, 120);
  if (session) await consumeRateLimit(`${scope}:session`, session, rule.session, rule.windowSec);
}

export async function assertAdminLoginAllowed(ip: string): Promise<void> {
  const { rateAdminIp, rateAdminWindowSec, rateAdminLockSec } = getConfig();
  const safeIp = ip.slice(0, 64) || "unknown";
  const sql = getSql();
  const rows = await sql<{ locked_until: Date | null; retry_after: number }[]>`
    SELECT locked_until,
      GREATEST(1, ceil(extract(epoch FROM (locked_until - now()))))::int AS retry_after
    FROM admin_login_guard
    WHERE subject = ${safeIp}
  `;
  const locked = rows[0]?.locked_until;
  if (locked && locked.getTime() > Date.now()) {
    throw new HttpError("Too many sign-in attempts. The desk is locked for a while.", 429, rows[0]?.retry_after ?? rateAdminLockSec);
  }
  await consumeRateLimit("admin:ip", safeIp, rateAdminIp, rateAdminWindowSec);
}

export async function noteAdminFailure(ip: string): Promise<void> {
  const { rateAdminIp, rateAdminLockSec } = getConfig();
  const safeIp = ip.slice(0, 64) || "unknown";
  await getSql()`
    INSERT INTO admin_login_guard (subject, failures, locked_until, updated_at)
    VALUES (
      ${safeIp},
      1,
      CASE WHEN 1 >= ${rateAdminIp} THEN now() + make_interval(secs => ${rateAdminLockSec}) ELSE NULL END,
      now()
    )
    ON CONFLICT (subject) DO UPDATE SET
      failures = admin_login_guard.failures + 1,
      locked_until = CASE
        WHEN admin_login_guard.failures + 1 >= ${rateAdminIp}
          THEN now() + make_interval(secs => ${rateAdminLockSec})
        ELSE admin_login_guard.locked_until
      END,
      updated_at = now()
  `;
}

export async function noteAdminSuccess(ip: string): Promise<void> {
  const safeIp = ip.slice(0, 64) || "unknown";
  await getSql()`DELETE FROM admin_login_guard WHERE subject = ${safeIp}`;
}
