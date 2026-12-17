import { cleanText } from "@/lib/ads";
import { cleanVisitorId, recordAdEvent } from "@/lib/analytics";
import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";
import { guardWrite } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    const visitor = typeof body.visitorId === "string" ? body.visitorId.slice(0, 80) : null;
    await guardWrite(request, "analytics", visitor);
    const slotId = cleanText(body.slotId, 80);
    const campaignId = cleanText(body.campaignId, 80) || null;
    const type = body.type;
    if (!slotId || (type !== "impression" && type !== "click" && type !== "dwell")) {
      throw new HttpError("Unknown event.", 400);
    }
    const result = await recordAdEvent({
      slotId,
      campaignId,
      type,
      dwellMs: typeof body.dwellMs === "number" ? body.dwellMs : null,
      visitorId: cleanVisitorId(body.visitorId),
    });
    return Response.json({ ok: true, result });
  } catch (error) {
    return errorResponse(error);
  }
}
