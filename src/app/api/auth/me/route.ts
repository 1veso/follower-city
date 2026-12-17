import { currentUser } from "@/lib/current-user";
import { ensureReady } from "@/lib/db";
import { errorResponse } from "@/lib/errors";
import { devJoinEnabled, xAuthConfigured } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await ensureReady();
    const user = await currentUser(request);
    return Response.json(
      { configured: xAuthConfigured(), devJoin: devJoinEnabled(), user },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
