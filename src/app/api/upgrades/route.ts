import { ensureReady } from "@/lib/db";
import { errorResponse } from "@/lib/errors";
import { listOwnedUpgrades } from "@/lib/purchases";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    await ensureReady();
    return Response.json({ owned: await listOwnedUpgrades() });
  } catch (error) {
    return errorResponse(error);
  }
}
