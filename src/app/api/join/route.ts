import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";
import { assertFormProof, guardWrite } from "@/lib/rate-limit";
import { sameOriginOrBrowserless } from "@/lib/request";
import { claimResident } from "@/lib/residents";
import { joinMode } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!sameOriginOrBrowserless(request)) {
      return Response.json({ error: "Cross-origin request blocked." }, { status: 403 });
    }
    const mode = joinMode();
    if (mode !== "dev") {
      throw new HttpError(mode === "x" ? "Sign in with X to claim a house." : "Sign in with X opens soon.", 403);
    }
    await ensureReady();
    const text = await request.text();
    if (text.length > 2_000) throw new HttpError("Payload too large.", 413);
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      throw new HttpError("Send JSON with a handle.", 400);
    }
    const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    assertFormProof(record);
    await guardWrite(request, "claim");
    const handle = typeof record.handle === "string" ? record.handle : "";
    const result = await claimResident(handle, "self");
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
