import type { Metadata } from "next";
import { tierForIndex, tierLabel } from "./city";
import { siteUrl, thresholdsFromConfig } from "./config";
import { ensureReady } from "./db";
import { normalizeHandle } from "./handles";
import { getResident } from "./residents";
import { housePath } from "./utils";

export async function residentMetadata(raw: string | undefined): Promise<Metadata> {
  if (!raw) return {};
  const parsed = normalizeHandle(raw);
  const display = parsed.ok ? parsed.display : "follower";
  let description = "A house in Follower City. Every follower gets a lot, from downtown out to the suburbs.";
  if (parsed.ok) {
    try {
      await ensureReady();
      const resident = await getResident(parsed.handle);
      if (resident) {
        const tier = tierLabel(tierForIndex(resident.index, thresholdsFromConfig()));
        description = `@${resident.display} lives in ${tier}, lot ${resident.index}. Claim your own house in Follower City.`;
      } else {
        description = `@${parsed.display} doesn't have a house yet. Claim a lot in Follower City.`;
      }
    } catch {
      description = `@${display} in Follower City.`;
    }
  }
  const title = `@${display}`;
  const image = parsed.ok ? `/house/${parsed.handle}/opengraph-image` : "/opengraph-image";
  const url = `${siteUrl()}${parsed.ok ? housePath(parsed.display) : "/"}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: `${title} · Follower City`,
      description,
      url,
      type: "website",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} · Follower City`,
      description,
      images: [image],
    },
  };
}
