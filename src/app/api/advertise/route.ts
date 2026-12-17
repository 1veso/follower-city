import { randomUUID } from "node:crypto";
import { cleanText } from "@/lib/ads";
import { listSlots, liveNow } from "@/lib/ads-db";
import { audienceStats } from "@/lib/analytics";
import { ensureReady, getSql } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";
import { assertFormProof, guardWrite } from "@/lib/rate-limit";
import { sameOriginOrBrowserless } from "@/lib/request";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    await ensureReady();
    const [slots, live, audience] = await Promise.all([listSlots(), liveNow(), audienceStats()]);
    const booked = new Set(live.map((item) => item.slot.id));
    return Response.json({
      audience,
      email: (process.env.ADVERTISE_EMAIL ?? "").trim() || null,
      slots: slots.filter((slot) => slot.active).map((slot) => ({
        id: slot.id,
        type: slot.type,
        tier: slot.tier,
        name: slot.name,
        weeklyPriceCents: slot.weeklyPriceCents,
        cpmCents: slot.cpmCents,
        booked: booked.has(slot.id),
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    if (!sameOriginOrBrowserless(request)) throw new HttpError("Cross-origin request blocked.", 403);
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    assertFormProof(body);
    await guardWrite(request, "claim");
    const name = cleanText(body.name, 80);
    const email = cleanText(body.email, 120).toLowerCase();
    const company = cleanText(body.company, 80);
    const budget = cleanText(body.budget, 40);
    const message = cleanText(body.message, 2000);
    if (!name || !message) throw new HttpError("Name and a note are required.", 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError("Enter a real email.", 400);
    await getSql()`
      INSERT INTO leads (id, name, email, company, budget, message)
      VALUES (${randomUUID()}, ${name}, ${email}, ${company || null}, ${budget || null}, ${message})
    `;
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
