import { cleanVisitorId, recordVisit } from "@/lib/analytics";
import { ensureReady } from "@/lib/db";
import { errorResponse } from "@/lib/errors";
import { guardWrite } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await ensureReady();
    const raw = await request.text();
    if (!raw) {
      await guardWrite(request, "analytics");
      return Response.json({ ok: true });
    }
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      await guardWrite(request, "analytics");
      return Response.json({ ok: true });
    }
    const visitor = typeof body.visitorId === "string" ? body.visitorId.slice(0, 80) : null;
    await guardWrite(request, "analytics", visitor);
    await recordVisit({
      visitorId: cleanVisitorId(body.visitorId),
      share: body.share === true,
      durationMs: typeof body.durationMs === "number" ? body.durationMs : null,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
