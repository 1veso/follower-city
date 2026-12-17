import { billingMode } from "@/lib/billing";
import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";
import { cleanText } from "@/lib/ads";
import { applyOwnedUpgrade, markPurchasePaid, purchaseById } from "@/lib/purchases";
import { sameOriginOrBrowserless } from "@/lib/request";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Local stand-in for Stripe test mode. Refuses to run in production. */
export async function POST(request: Request) {
  try {
    if (!sameOriginOrBrowserless(request)) throw new HttpError("Cross-origin request blocked.", 403);
    if (billingMode() !== "mock") throw new HttpError("Not found.", 404);
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    const id = cleanText(body.purchaseId, 80);
    const purchase = await purchaseById(id);
    if (!purchase) throw new HttpError("Unknown checkout.", 404);
    const result = await markPurchasePaid({ purchaseId: purchase.id, stripeSessionId: `mock_${purchase.id}` });
    const applied = result === "missing" ? "missing" : await applyOwnedUpgrade(purchase.id);
    return Response.json({
      ok: true,
      result,
      applied,
      handle: purchase.handle,
      upgrade: purchase.upgrade,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
