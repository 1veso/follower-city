import { errorResponse, HttpError } from "@/lib/errors";
import { sameOriginOrBrowserless } from "@/lib/request";
import { clearSessionCookie } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!sameOriginOrBrowserless(request)) throw new HttpError("Cross-origin request blocked.", 403);
    return Response.json(
      { ok: true },
      { headers: { "set-cookie": clearSessionCookie(), "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
