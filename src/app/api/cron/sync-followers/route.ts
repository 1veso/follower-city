import { getConfig } from "@/lib/config";
import { ensureReady } from "@/lib/db";
import { errorResponse } from "@/lib/errors";
import { syncFollowers } from "@/lib/x-sync";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function run(request: Request) {
  try {
    const config = getConfig();
    if (!config.xSyncEnabled) {
      return Response.json({ ok: true, skipped: true, reason: "X sync is off. Self-serve join still works." });
    }
    const authorization = request.headers.get("authorization");
    if (!config.cronSecret || authorization !== `Bearer ${config.cronSecret}`) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    await ensureReady();
    const result = await syncFollowers();
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return errorResponse(error);
  }
}

export function GET(request: Request) {
  return run(request);
}

export function POST(request: Request) {
  return run(request);
}
