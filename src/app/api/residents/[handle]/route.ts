import { thresholdsFromConfig } from "@/lib/config";
import { ensureReady } from "@/lib/db";
import { errorResponse } from "@/lib/errors";
import { getResident } from "@/lib/residents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ handle: string }> }) {
  try {
    await ensureReady();
    const { handle } = await context.params;
    const resident = await getResident(decodeURIComponent(handle));
    if (!resident) return Response.json({ error: "No house for that handle." }, { status: 404 });
    return Response.json({ resident, thresholds: thresholdsFromConfig() }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
