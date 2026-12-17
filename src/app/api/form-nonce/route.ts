import { ensureReady } from "@/lib/db";
import { errorResponse } from "@/lib/errors";
import { issueFormNonce } from "@/lib/form-nonce";
import { guardWrite } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await ensureReady();
    await guardWrite(request, "auth");
    return Response.json({ nonce: issueFormNonce() }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
