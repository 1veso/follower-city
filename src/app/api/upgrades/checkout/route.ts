import Stripe from "stripe";
import { billingMode, upgradeOffer } from "@/lib/billing";
import { siteUrl } from "@/lib/config";
import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";
import { normalizeHandle } from "@/lib/handles";
import { currentUser } from "@/lib/current-user";
import { getResident } from "@/lib/residents";
import { attachStripeSession, createPendingPurchase, deletePurchase, sessionInbox } from "@/lib/purchases";
import { cleanText } from "@/lib/ads";
import { assertFormProof, guardWrite, sessionSubject } from "@/lib/rate-limit";
import { sameOriginOrBrowserless } from "@/lib/request";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!sameOriginOrBrowserless(request)) throw new HttpError("Cross-origin request blocked.", 403);
    const mode = billingMode();
    if (mode === "off") throw new HttpError("Not found.", 404);
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    assertFormProof(body);
    await guardWrite(request, "checkout", sessionSubject(request));
    const parsed = normalizeHandle(cleanText(body.handle, 40));
    if (!parsed.ok) throw new HttpError(parsed.error, 400);
    const offer = typeof body.upgrade === "string" ? upgradeOffer(body.upgrade) : null;
    if (!offer) throw new HttpError("Unknown upgrade.", 400);
    const user = await currentUser(request);
    if (!user) throw new HttpError("Sign in with X to upgrade your house.", 401);
    if (user.handle !== parsed.handle) throw new HttpError("You can only upgrade the house linked to your X account.", 403);
    const typed = cleanText(body.email, 120).toLowerCase();
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed) ? typed : "owner@session.follower.city";
    const resident = await getResident(parsed.handle);
    if (!resident) throw new HttpError("That house is not in the city yet.", 404);

    const purchase = await createPendingPurchase({
      handle: parsed.handle,
      upgrade: offer.id,
      email,
      amountCents: offer.priceCents,
    });

    if (mode === "mock") {
      return Response.json({ mode, url: `/upgrade/mock/${purchase.id}` });
    }

    const key = (process.env.STRIPE_SECRET_KEY ?? "").trim();
    try {
      const stripe = new Stripe(key);
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: sessionInbox(email) ? undefined : email,
        client_reference_id: purchase.id,
        metadata: { purchase_id: purchase.id, handle: parsed.handle, upgrade: offer.id },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: offer.priceCents,
              product_data: {
                name: `Follower City · ${offer.name}`,
                description: `Cosmetic upgrade for @${resident.display}. It appears when payment clears.`,
              },
            },
          },
        ],
        success_url: `${siteUrl()}/upgrade/receipt?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${siteUrl()}/@${resident.display}`,
      });
      if (!session.url || !session.id) throw new Error("Stripe did not return a checkout URL.");
      await attachStripeSession(purchase.id, session.id);
      return Response.json({ mode, url: session.url });
    } catch (error) {
      await deletePurchase(purchase.id);
      console.error(error);
      throw new HttpError("Checkout could not be started.", 502);
    }
  } catch (error) {
    return errorResponse(error);
  }
}
