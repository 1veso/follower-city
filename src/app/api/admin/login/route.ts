import { adminConfigured, adminCookieHeader, adminToken, clearAdminCookieHeader } from "@/lib/admin-auth";
import { cleanText } from "@/lib/ads";
import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";
import { assertFormProof, assertAdminLoginAllowed, assertNotBot, noteAdminFailure, noteAdminSuccess } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { timingSafeEqual } from "node:crypto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!adminConfigured()) throw new HttpError("Not found.", 404);
    assertNotBot(request);
    await ensureReady();
    const ip = clientIp(request);
    await assertAdminLoginAllowed(ip);
    const body = (await request.json()) as Record<string, unknown>;
    assertFormProof(body);
    const password = cleanText(body.password, 200);
    const expected = process.env.ADMIN_PASSWORD?.trim() ?? "";
    const a = Buffer.from(password);
    const b = Buffer.from(expected);
    const match = a.length === b.length && expected.length > 0 && timingSafeEqual(a, b);
    if (!match) {
      await noteAdminFailure(ip);
      throw new HttpError("Wrong password.", 401);
    }
    await noteAdminSuccess(ip);
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json", "set-cookie": adminCookieHeader(adminToken()) },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export function DELETE() {
  if (!adminConfigured()) return Response.json({ error: "Not found." }, { status: 404 });
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json", "set-cookie": clearAdminCookieHeader() },
  });
}
