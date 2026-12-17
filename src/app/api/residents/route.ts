import { thresholdsFromConfig } from "@/lib/config";
import { ensureReady } from "@/lib/db";
import { errorResponse } from "@/lib/errors";
import { listResidents, residentPageLimit } from "@/lib/residents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await ensureReady();
    const raw = new URL(request.url).searchParams.get("after");
    let after = -1;
    if (raw != null && raw !== "") {
      const cursor = Number(raw);
      if (!Number.isInteger(cursor) || cursor < -1 || cursor > 1_000_000_000) {
        return Response.json({ error: "Bad cursor." }, { status: 400 });
      }
      after = cursor;
    }
    const page = await listResidents(after);
    return Response.json(
      { ...page, limit: residentPageLimit(), thresholds: thresholdsFromConfig() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
