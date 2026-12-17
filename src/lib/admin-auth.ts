import { createHmac, timingSafeEqual } from "node:crypto";
import { currentUser } from "./current-user";
import { ensureReady } from "./db";
import { HttpError } from "./errors";
import { readCookie as readNamedCookie } from "./session";

const COOKIE = "fc_admin";
const MAX_AGE_SEC = 60 * 60 * 12;

export function adminPassword(): string {
  return (process.env.ADMIN_PASSWORD ?? "").trim();
}

export function adminConfigured(): boolean {
  return adminPassword().length > 0;
}

function sign(exp: number, password: string): string {
  const payload = String(exp);
  const sig = createHmac("sha256", password).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function adminToken(now = Date.now()): string {
  const exp = now + MAX_AGE_SEC * 1000;
  return sign(exp, adminPassword());
}

export function adminTokenValid(token: string | undefined | null, now = Date.now()): boolean {
  const password = adminPassword();
  if (!password || !token) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const exp = Number(payload);
  if (!Number.isFinite(exp) || exp < now) return false;
  const expected = createHmac("sha256", password).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function adminCookieHeader(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MAX_AGE_SEC}${secure}`;
}

export function clearAdminCookieHeader(): string {
  return `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export async function assertAdmin(request: Request): Promise<void> {
  const token = readCookie(request.headers.get("cookie"));
  if (adminConfigured() && adminTokenValid(token)) return;
  await ensureReady();
  const user = await currentUser(request);
  if (user?.admin) return;
  if (!adminConfigured()) throw new HttpError("Not found.", 404);
  throw new HttpError("Sign in required.", 401);
}

export function readCookie(header: string | null, name = COOKIE): string | null {
  return readNamedCookie(header, name);
}
