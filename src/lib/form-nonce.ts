import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const NONCE_MS = 20 * 60 * 1000;

function nonceSecret(): string {
  const dedicated = (process.env.FORM_NONCE_SECRET ?? "").trim();
  if (dedicated) return dedicated;
  const session = (process.env.SESSION_SECRET ?? "").trim();
  if (session) return session;
  if (process.env.NODE_ENV === "production") return "";
  return "follower-city-local-form";
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Short-lived token for a public form. Tied to the server secret, not to a user. */
export function issueFormNonce(now = Date.now()): string {
  const secret = nonceSecret();
  if (!secret) throw new Error("SESSION_SECRET is not set.");
  const payload = Buffer.from(JSON.stringify({ exp: now + NONCE_MS, n: randomBytes(8).toString("base64url") })).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function formNonceValid(value: unknown, now = Date.now()): boolean {
  if (typeof value !== "string") return false;
  const secret = nonceSecret();
  if (!secret) return false;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return false;
  const payload = value.slice(0, dot);
  const sig = value.slice(dot + 1);
  if (!safeEqual(sig, sign(payload, secret))) return false;
  try {
    const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: number };
    return typeof body.exp === "number" && body.exp > now;
  } catch {
    return false;
  }
}
