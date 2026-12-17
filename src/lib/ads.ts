import { tierForIndex, type Tier } from "./city";
import type { ResidentDTO, Thresholds } from "./types";

export const SLOT_TYPES = ["rooftop_billboard", "facade", "district_zero", "zone_naming", "modal_card"] as const;
export type SlotType = (typeof SLOT_TYPES)[number];

export const SLOT_TIERS = ["downtown", "midtown", "suburbs", "city"] as const;
export type SlotTier = (typeof SLOT_TIERS)[number];

export type AdSlot = {
  id: string;
  type: SlotType;
  tier: SlotTier;
  name: string;
  weeklyPriceCents: number;
  cpmCents: number;
  active: boolean;
};

export type Campaign = {
  id: string;
  slotId: string;
  advertiser: string;
  headline: string;
  imageUrl: string | null;
  clickUrl: string;
  discountCode: string | null;
  zoneLabel: string | null;
  bookedCents: number;
  startsAt: string;
  endsAt: string | null;
  active: boolean;
};

export type LivePlacement = {
  slot: AdSlot;
  campaign: Campaign;
};

const ROTATE_MS = 20_000;

export function isSlotType(value: string): value is SlotType {
  return (SLOT_TYPES as readonly string[]).includes(value);
}

export function isSlotTier(value: string): value is SlotTier {
  return (SLOT_TIERS as readonly string[]).includes(value);
}

/** Campaigns that should be on this slot at `now`, in a stable order. */
export function eligibleCampaigns(campaigns: Campaign[], slotId: string, now: number): Campaign[] {
  return campaigns
    .filter((campaign) => {
      if (campaign.slotId !== slotId || !campaign.active) return false;
      const start = Date.parse(campaign.startsAt);
      const end = campaign.endsAt ? Date.parse(campaign.endsAt) : Number.POSITIVE_INFINITY;
      if (!Number.isFinite(start) || now < start) return false;
      if (Number.isFinite(end) && now > end) return false;
      return true;
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Rotate active campaigns on one slot. The window is fixed so every visitor
 * sees the same creative at the same moment, and the order does not jump
 * when a campaign is inserted in the middle of the list.
 */
export function rotateCampaign(campaigns: Campaign[], slotId: string, now: number, windowMs = ROTATE_MS): Campaign | null {
  const list = eligibleCampaigns(campaigns, slotId, now);
  if (list.length === 0) return null;
  const bucket = Math.floor(now / windowMs);
  return list[((bucket % list.length) + list.length) % list.length] ?? null;
}

export function livePlacements(slots: AdSlot[], campaigns: Campaign[], now: number): LivePlacement[] {
  const placed: LivePlacement[] = [];
  for (const slot of slots) {
    if (!slot.active) continue;
    const campaign = rotateCampaign(campaigns, slot.id, now);
    if (!campaign) continue;
    placed.push({ slot, campaign });
  }
  return placed;
}

function hashSlot(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Pick a real house for a rooftop or facade. The same slot always lands on
 * the same house until that house leaves the district. Two slots in one
 * district do not share a roof.
 */
export function assignBuildings(
  placements: LivePlacement[],
  residents: ResidentDTO[],
  thresholds: Thresholds,
): Map<string, ResidentDTO> {
  const used = new Set<string>();
  const assigned = new Map<string, ResidentDTO>();
  const physical = placements.filter((item) => item.slot.type === "rooftop_billboard" || item.slot.type === "facade");
  for (const item of physical) {
    const tier = item.slot.tier;
    if (tier === "city") continue;
    const pool = residents
      .filter((resident) => tierForIndex(resident.index, thresholds) === (tier as Tier) && !used.has(resident.handle))
      .sort((a, b) => a.index - b.index);
    if (pool.length === 0) continue;
    const start = hashSlot(item.slot.id) % pool.length;
    const resident = pool[start];
    if (!resident) continue;
    used.add(resident.handle);
    assigned.set(item.slot.id, resident);
  }
  return assigned;
}

export function safeHttpUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function safeImageRef(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.startsWith("/api/creatives/") || trimmed.startsWith("/sponsors/")) {
    if (trimmed.includes("..") || trimmed.includes("\\") || /\s/.test(trimmed)) return null;
    return trimmed;
  }
  return safeHttpUrl(trimmed);
}

export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, max);
}

export function parseCampaignInput(body: Record<string, unknown>):
  | {
      slotId: string;
      advertiser: string;
      headline: string;
      imageUrl: string | null;
      clickUrl: string;
      discountCode: string | null;
      zoneLabel: string | null;
      bookedCents: number;
      startsAt: string;
      endsAt: string | null;
      active: boolean;
    }
  | string {
  const slotId = cleanText(body.slotId, 80);
  const advertiser = cleanText(body.advertiser, 80);
  const headline = cleanText(body.headline, 160);
  const clickRaw = cleanText(body.clickUrl, 500);
  const clickUrl = safeHttpUrl(clickRaw) ?? (clickRaw.startsWith("/") && !clickRaw.startsWith("//") ? clickRaw : null);
  if (!slotId || !advertiser || !headline || !clickUrl) return "Advertiser, headline, slot, and a link are required.";
  const imageRaw = cleanText(body.imageUrl, 500);
  const imageUrl = imageRaw ? safeImageRef(imageRaw) : null;
  if (imageRaw && !imageUrl) return "Image URL must be https or an uploaded creative.";
  const bookedCents = body.bookedDollars != null
    ? Math.round(Number(body.bookedDollars) * 100)
    : Math.round(Number(body.bookedCents ?? 0));
  if (!Number.isFinite(bookedCents) || bookedCents < 0 || bookedCents > 100_000_000) return "Booked amount looks wrong.";
  const startsAt = cleanText(body.startsAt, 40);
  const start = startsAt ? new Date(startsAt) : new Date();
  if (Number.isNaN(start.getTime())) return "Start date is not valid.";
  const endsRaw = cleanText(body.endsAt, 40);
  const ends = endsRaw ? new Date(endsRaw) : null;
  if (ends && Number.isNaN(ends.getTime())) return "End date is not valid.";
  const zone = cleanText(body.zoneLabel, 40);
  return {
    slotId,
    advertiser,
    headline,
    imageUrl,
    clickUrl,
    discountCode: cleanCode(body.discountCode),
    zoneLabel: zone || null,
    bookedCents,
    startsAt: start.toISOString(),
    endsAt: ends ? ends.toISOString() : null,
    active: body.active !== false && body.active !== "false",
  };
}

export function cleanCode(value: unknown): string | null {
  const text = cleanText(value, 24).toUpperCase();
  if (!text) return null;
  if (!/^[A-Z0-9-]{2,24}$/.test(text)) return null;
  return text;
}
