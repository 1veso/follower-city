import Stripe from "stripe";
import { paidNoticeFromEvent } from "@/lib/billing";
import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";
import { applyOwnedUpgrade, markPurchasePaid, purchaseById, sendUpgradeNote } from "@/lib/purchases";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const secret = (process.env.STRIPE_WEBHOOK_SECRET ?? "").trim();
    const key = (process.env.STRIPE_SECRET_KEY ?? "").trim();
    if (!secret || !key) throw new HttpError("Not found.", 404);
    const payload = await request.text();
    const signature = request.headers.get("stripe-signature");
    if (!signature) throw new HttpError("Missing signature.", 400);
    const stripe = new Stripe(key);
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(payload, signature, secret);
    } catch {
      throw new HttpError("Invalid signature.", 400);
    }
    const notice = paidNoticeFromEvent(event);
    if (!notice) return Response.json({ ok: true, ignored: true });
    await ensureReady();
    const result = await markPurchasePaid({ purchaseId: notice.purchaseId, stripeSessionId: notice.stripeSessionId });
    if (result === "paid") {
      await applyOwnedUpgrade(notice.purchaseId);
      const purchase = await purchaseById(notice.purchaseId);
      if (purchase) await sendUpgradeNote(purchase.email, purchase.handle);
    }
    return Response.json({ ok: true, result });
  } catch (error) {
    return errorResponse(error);
  }
}
