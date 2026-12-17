import { assertAdmin } from "@/lib/admin-auth";
import { listCampaigns, listSlots } from "@/lib/ads-db";
import { campaignStats, revenueSummary } from "@/lib/analytics";
import { ensureReady } from "@/lib/db";
import { errorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function cell(value: string | number): string {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export async function GET(request: Request) {
  try {
    await assertAdmin(request);
    await ensureReady();
    const [slots, campaigns, stats, revenue] = await Promise.all([listSlots(), listCampaigns(), campaignStats(), revenueSummary()]);
    const byId = new Map(stats.map((row) => [row.campaignId, row]));
    const slotName = new Map(slots.map((slot) => [slot.id, slot.name]));
    const lines = [["kind", "name", "slot", "impressions", "clicks", "ctr", "avg_dwell_ms", "booked_cents", "status"]];
    for (const campaign of campaigns) {
      const stat = byId.get(campaign.id);
      lines.push([
        "campaign",
        campaign.advertiser,
        slotName.get(campaign.slotId) ?? campaign.slotId,
        stat?.impressions ?? 0,
        stat?.clicks ?? 0,
        stat ? stat.ctr.toFixed(4) : "0",
        stat ? Math.round(stat.dwellMs) : 0,
        campaign.bookedCents,
        campaign.active ? "active" : "paused",
      ].map(cell));
    }
    lines.push(["upgrades", "house upgrades", "", "", "", "", "", revenue.upgradeCents, `${revenue.upgradeCount} sales`].map(cell));
    lines.push(["sponsorships", "booked active campaigns", "", "", "", "", "", revenue.bookedCents, ""].map(cell));
    return new Response(lines.map((line) => line.join(",")).join("\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=follower-city-report.csv",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
