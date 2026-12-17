import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "fc_session";
export const OAUTH_COOKIE = "fc_oauth";

const SESSION_MAX_SEC = 60 * 60 * 24 * 14;
const OAUTH_MAX_SEC = 60 * 10;

export type OauthPend = {
  state: string;
  verifier: string;
  exp: number;
};

export function sessionSecret(): string {
  return (process.env.SESSION_SECRET ?? "").trim();
}

export function xClientId(): string {
  return (process.env.X_CLIENT_ID ?? "").trim();
}

export function xClientSecret(): string {
  return (process.env.X_CLIENT_SECRET ?? "").trim();
}

/** True only when the site can complete a confidential OAuth code exchange and sign a session. */
export function xAuthConfigured(): boolean {
  return xClientId().length > 0 && xClientSecret().length > 0 && sessionSecret().length > 0;
}

/**
 * Free-text join is a local testing hatch. It is ignored in production even if the
 * flag is copied onto Vercel by mistake.
 */
export function devJoinEnabled(): boolean {
  return process.env.ALLOW_UNVERIFIED_JOIN === "true" && process.env.NODE_ENV !== "production";
}

export function joinMode(): "x" | "dev" | "closed" {
  if (xAuthConfigured()) return "x";
  if (devJoinEnabled()) return "dev";
  return "closed";
}

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function signPayload(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function sameToken(a: string, b: string): boolean {
  return safeEqual(a, b);
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decode<T>(payload: string): T | null {
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function signSession(sub: string, now = Date.now()): string {
  if (!/^\d{1,32}$/.test(sub)) throw new Error("X user id is not a numeric id.");
  if (!sessionSecret()) throw new Error("SESSION_SECRET is not set.");
  const payload = encode({ sub, exp: now + SESSION_MAX_SEC * 1000 });
  return `${payload}.${signPayload(payload)}`;
}

export function readSession(token: string | null | undefined, now = Date.now()): { sub: string } | null {
  if (!token || !sessionSecret()) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!safeEqual(sig, signPayload(payload))) return null;
  const body = decode<{ sub?: string; exp?: number }>(payload);
  if (!body?.sub || !/^\d{1,32}$/.test(body.sub)) return null;
  if (!body.exp || body.exp <= now) return null;
  return { sub: body.sub };
}

export function signOauth(pend: OauthPend): string {
  if (!sessionSecret()) throw new Error("SESSION_SECRET is not set.");
  const payload = encode(pend);
  return `${payload}.${signPayload(payload)}`;
}

export function readOauth(token: string | null | undefined, now = Date.now()): OauthPend | null {
  if (!token || !sessionSecret()) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!safeEqual(sig, signPayload(payload))) return null;
  const body = decode<OauthPend>(payload);
  if (!body?.state || !body.verifier || !body.exp || body.exp <= now) return null;
  return body;
}

function cookie(name: string, value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

export function sessionCookie(token: string): string {
  return cookie(SESSION_COOKIE, token, SESSION_MAX_SEC);
}

export function clearSessionCookie(): string {
  return cookie(SESSION_COOKIE, "", 0);
}

export function oauthCookie(token: string): string {
  return cookie(OAUTH_COOKIE, token, OAUTH_MAX_SEC);
}

export function clearOauthCookie(): string {
  return cookie(OAUTH_COOKIE, "", 0);
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("=") || "") || null;
  }
  return null;
}
