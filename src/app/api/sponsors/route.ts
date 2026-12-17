import { liveNow } from "@/lib/ads-db";
import { ensureReady } from "@/lib/db";
import { errorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    await ensureReady();
    const placements = await liveNow();
    return Response.json({
      placements: placements.map(({ slot, campaign }) => ({
        slotId: slot.id,
        type: slot.type,
        tier: slot.tier,
        campaignId: campaign.id,
        advertiser: campaign.advertiser,
        headline: campaign.headline,
        imageUrl: campaign.imageUrl,
        clickUrl: campaign.clickUrl,
        discountCode: campaign.discountCode,
        zoneLabel: campaign.zoneLabel,
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
