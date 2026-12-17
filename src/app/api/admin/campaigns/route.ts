import { assertAdmin } from "@/lib/admin-auth";
import { parseCampaignInput } from "@/lib/ads";
import { createCampaign, deleteCampaign, updateCampaign } from "@/lib/ads-db";
import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await assertAdmin(request);
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    const parsed = parseCampaignInput(body);
    if (typeof parsed === "string") throw new HttpError(parsed, 400);
    const campaign = await createCampaign(parsed);
    return Response.json({ campaign });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await assertAdmin(request);
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) throw new HttpError("Missing campaign.", 400);
    const parsed = parseCampaignInput(body);
    if (typeof parsed === "string") throw new HttpError(parsed, 400);
    const campaign = await updateCampaign(id, parsed);
    if (!campaign) throw new HttpError("Unknown campaign.", 404);
    return Response.json({ campaign });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    await assertAdmin(request);
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) throw new HttpError("Missing campaign.", 400);
    const removed = await deleteCampaign(id);
    if (!removed) throw new HttpError("Unknown campaign.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
