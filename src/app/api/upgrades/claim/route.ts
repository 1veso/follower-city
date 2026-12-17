import { cleanText } from "@/lib/ads";
import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";
import { normalizeHandle } from "@/lib/handles";
import { claimPurchase } from "@/lib/purchases";
import { sameOriginOrBrowserless } from "@/lib/request";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!sameOriginOrBrowserless(request)) throw new HttpError("Cross-origin request blocked.", 403);
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    const token = cleanText(body.token, 120);
    const parsed = normalizeHandle(cleanText(body.handle, 40));
    if (!token) throw new HttpError("Missing confirmation.", 400);
    if (!parsed.ok) throw new HttpError(parsed.error, 400);
    const purchase = await claimPurchase(token, parsed.handle);
    return Response.json({ ok: true, handle: purchase.handle, upgrade: purchase.upgrade });
  } catch (error) {
    return errorResponse(error);
  }
}
