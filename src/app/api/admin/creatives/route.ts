import { assertAdmin } from "@/lib/admin-auth";
import { saveCreative } from "@/lib/ads-db";
import { ensureReady } from "@/lib/db";
import { errorResponse, HttpError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export async function POST(request: Request) {
  try {
    await assertAdmin(request);
    await ensureReady();
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError("Choose an image.", 400);
    if (!TYPES.has(file.type)) throw new HttpError("Use a PNG, JPEG, or WebP.", 400);
    if (file.size > 1_500_000) throw new HttpError("Images need to be under 1.5 MB.", 413);
    const bytes = Buffer.from(await file.arrayBuffer());
    const id = await saveCreative(file.type, bytes);
    return Response.json({ url: `/api/creatives/${id}` });
  } catch (error) {
    return errorResponse(error);
  }
}
