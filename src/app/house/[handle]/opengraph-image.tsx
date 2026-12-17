import { ImageResponse } from "next/og";
import { tierForIndex, tierLabel } from "@/lib/city";
import { thresholdsFromConfig } from "@/lib/config";
import { ensureReady } from "@/lib/db";
import { normalizeHandle } from "@/lib/handles";
import { cityCard } from "@/lib/og-card";
import { getResident } from "@/lib/residents";

export const runtime = "nodejs";
export const alt = "A house in Follower City";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function HouseImage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const parsed = normalizeHandle(decodeURIComponent(handle));
  const display = parsed.ok ? `@${parsed.display}` : "@follower";
  let subtitle = "Claim a lot in Follower City.";
  if (parsed.ok) {
    try {
      await ensureReady();
      const resident = await getResident(parsed.handle);
      if (resident) {
        const tier = tierLabel(tierForIndex(resident.index, thresholdsFromConfig()));
        subtitle = `${tier} · lot ${resident.index}`;
        return new ImageResponse(cityCard(`@${resident.display}`, subtitle, resident.seed), size);
      }
      subtitle = "This name doesn't have a house yet.";
    } catch {
      subtitle = "A house in the shared skyline.";
    }
  }
  return new ImageResponse(cityCard(display, subtitle, parsed.ok ? parsed.handle : handle), size);
}
