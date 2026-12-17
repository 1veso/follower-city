import { assertAdmin } from "@/lib/admin-auth";
import { listCampaigns, listSlots } from "@/lib/ads-db";
import { audienceStats, campaignStats, revenueSummary } from "@/lib/analytics";
import { ensureReady, getSql } from "@/lib/db";
import { errorResponse } from "@/lib/errors";
import { syncStatus } from "@/lib/x-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await assertAdmin(request);
    await ensureReady();
    const [slots, campaigns, stats, revenue, audience] = await Promise.all([
      listSlots(),
      listCampaigns(),
      campaignStats(),
      revenueSummary(),
      audienceStats(),
    ]);
    const sync = await syncStatus();
    const leads = await getSql()<
      { id: string; name: string; email: string; company: string | null; budget: string | null; message: string; created_at: Date }[]
    >`SELECT id, name, email, company, budget, message, created_at FROM leads ORDER BY created_at DESC LIMIT 50`;
    return Response.json({
      slots,
      campaigns,
      stats,
      revenue,
      audience,
      sync,
      leads: leads.map((lead) => ({
        id: lead.id,
        name: lead.name,
        email: lead.email,
        company: lead.company,
        budget: lead.budget,
        message: lead.message,
        createdAt: lead.created_at.toISOString(),
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
