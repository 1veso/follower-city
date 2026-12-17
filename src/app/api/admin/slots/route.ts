import { assertAdmin } from "@/lib/admin-auth";
import { cleanText } from "@/lib/ads";
import { updateSlot } from "@/lib/ads-db";
import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  try {
    await assertAdmin(request);
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    const id = cleanText(body.id, 80);
    if (!id) throw new HttpError("Missing slot.", 400);
    const weekly = body.weeklyDollars == null ? undefined : Math.round(Number(body.weeklyDollars) * 100);
    const cpm = body.cpmDollars == null ? undefined : Math.round(Number(body.cpmDollars) * 100);
    if ((weekly != null && (!Number.isFinite(weekly) || weekly < 0)) || (cpm != null && (!Number.isFinite(cpm) || cpm < 0))) {
      throw new HttpError("Price looks wrong.", 400);
    }
    const slot = await updateSlot(id, {
      name: body.name == null ? undefined : cleanText(body.name, 80),
      weeklyPriceCents: weekly,
      cpmCents: cpm,
      active: typeof body.active === "boolean" ? body.active : undefined,
    });
    if (!slot) throw new HttpError("Unknown slot.", 404);
    return Response.json({ slot });
  } catch (error) {
    return errorResponse(error);
  }
}
