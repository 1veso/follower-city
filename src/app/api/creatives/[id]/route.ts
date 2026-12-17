import { readCreative } from "@/lib/ads-db";
import { ensureReady } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  await ensureReady();
  const creative = await readCreative(id);
  if (!creative) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(creative.bytes), {
    headers: {
      "content-type": creative.contentType,
      "cache-control": "public, max-age=86400",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
    },
  });
}
