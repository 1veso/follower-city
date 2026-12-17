import "server-only";
import { randomUUID } from "node:crypto";
import { livePlacements, type AdSlot, type Campaign, type SlotTier, type SlotType } from "./ads";
import { getSql } from "./db";

type SlotRow = {
  id: string;
  slot_type: SlotType;
  tier: SlotTier;
  name: string;
  weekly_price_cents: number;
  cpm_cents: number;
  active: boolean;
};

type CampaignRow = {
  id: string;
  slot_id: string;
  advertiser: string;
  headline: string;
  image_url: string | null;
  click_url: string;
  discount_code: string | null;
  zone_label: string | null;
  booked_cents: number;
  starts_at: Date;
  ends_at: Date | null;
  active: boolean;
};

function slotFrom(row: SlotRow): AdSlot {
  return {
    id: row.id,
    type: row.slot_type,
    tier: row.tier,
    name: row.name,
    weeklyPriceCents: row.weekly_price_cents,
    cpmCents: row.cpm_cents,
    active: row.active,
  };
}

function campaignFrom(row: CampaignRow): Campaign {
  return {
    id: row.id,
    slotId: row.slot_id,
    advertiser: row.advertiser,
    headline: row.headline,
    imageUrl: row.image_url,
    clickUrl: row.click_url,
    discountCode: row.discount_code,
    zoneLabel: row.zone_label,
    bookedCents: row.booked_cents,
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at ? row.ends_at.toISOString() : null,
    active: row.active,
  };
}

export async function listSlots(): Promise<AdSlot[]> {
  const rows = await getSql()<SlotRow[]>`SELECT id, slot_type, tier, name, weekly_price_cents, cpm_cents, active FROM ad_slots ORDER BY weekly_price_cents DESC, id`;
  return rows.map(slotFrom);
}

export async function listCampaigns(): Promise<Campaign[]> {
  const rows = await getSql()<CampaignRow[]>`
    SELECT id, slot_id, advertiser, headline, image_url, click_url, discount_code, zone_label, booked_cents, starts_at, ends_at, active
    FROM campaigns
    ORDER BY created_at DESC
  `;
  return rows.map(campaignFrom);
}

export async function liveNow(now = Date.now()) {
  const [slots, campaigns] = await Promise.all([listSlots(), listCampaigns()]);
  return livePlacements(slots, campaigns, now);
}

export async function updateSlot(id: string, patch: { weeklyPriceCents?: number; cpmCents?: number; active?: boolean; name?: string }) {
  const sql = getSql();
  const rows = await sql<SlotRow[]>`
    UPDATE ad_slots SET
      weekly_price_cents = COALESCE(${patch.weeklyPriceCents ?? null}, weekly_price_cents),
      cpm_cents = COALESCE(${patch.cpmCents ?? null}, cpm_cents),
      active = COALESCE(${patch.active ?? null}, active),
      name = COALESCE(${patch.name ?? null}, name)
    WHERE id = ${id}
    RETURNING id, slot_type, tier, name, weekly_price_cents, cpm_cents, active
  `;
  return rows[0] ? slotFrom(rows[0]) : null;
}

export type CampaignInput = {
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

export async function createCampaign(input: CampaignInput): Promise<Campaign> {
  const id = randomUUID();
  const rows = await getSql()<CampaignRow[]>`
    INSERT INTO campaigns (id, slot_id, advertiser, headline, image_url, click_url, discount_code, zone_label, booked_cents, starts_at, ends_at, active)
    VALUES (
      ${id}, ${input.slotId}, ${input.advertiser}, ${input.headline}, ${input.imageUrl}, ${input.clickUrl},
      ${input.discountCode}, ${input.zoneLabel}, ${input.bookedCents}, ${input.startsAt}, ${input.endsAt}, ${input.active}
    )
    RETURNING id, slot_id, advertiser, headline, image_url, click_url, discount_code, zone_label, booked_cents, starts_at, ends_at, active
  `;
  return campaignFrom(rows[0]!);
}

export async function updateCampaign(id: string, input: CampaignInput): Promise<Campaign | null> {
  const rows = await getSql()<CampaignRow[]>`
    UPDATE campaigns SET
      slot_id = ${input.slotId},
      advertiser = ${input.advertiser},
      headline = ${input.headline},
      image_url = ${input.imageUrl},
      click_url = ${input.clickUrl},
      discount_code = ${input.discountCode},
      zone_label = ${input.zoneLabel},
      booked_cents = ${input.bookedCents},
      starts_at = ${input.startsAt},
      ends_at = ${input.endsAt},
      active = ${input.active}
    WHERE id = ${id}
    RETURNING id, slot_id, advertiser, headline, image_url, click_url, discount_code, zone_label, booked_cents, starts_at, ends_at, active
  `;
  return rows[0] ? campaignFrom(rows[0]) : null;
}

export async function deleteCampaign(id: string): Promise<boolean> {
  const rows = await getSql()`DELETE FROM campaigns WHERE id = ${id} RETURNING id`;
  return rows.length > 0;
}

export async function saveCreative(contentType: string, bytes: Buffer): Promise<string> {
  const id = randomUUID();
  await getSql()`INSERT INTO creatives (id, content_type, bytes) VALUES (${id}, ${contentType}, ${bytes})`;
  return id;
}

export async function readCreative(id: string): Promise<{ contentType: string; bytes: Buffer } | null> {
  const rows = await getSql()<{ content_type: string; bytes: Buffer }[]>`SELECT content_type, bytes FROM creatives WHERE id = ${id}`;
  const row = rows[0];
  if (!row) return null;
  return { contentType: row.content_type, bytes: Buffer.from(row.bytes) };
}

/** Dev-only sample buy, so a local city can show a branded rooftop without a paid account. */
export async function seedDemoCampaign(): Promise<void> {
  if (process.env.SEED_DEMO_CAMPAIGN !== "true") return;
  const sql = getSql();
  const existing = await sql`SELECT id FROM campaigns WHERE id LIKE 'demo-%' LIMIT 1`;
  if (existing.length > 0) return;
  const start = new Date().toISOString();
  const rows: CampaignInput[] = [
    {
      slotId: "roof-downtown",
      advertiser: "Northline",
      headline: "Night routes, lit from the roof.",
      imageUrl: "/sponsors/northline.png",
      clickUrl: "/advertise",
      discountCode: "NORTHLINE",
      zoneLabel: null,
      bookedCents: 450000,
      startsAt: start,
      endsAt: null,
      active: true,
    },
    {
      slotId: "district-zero",
      advertiser: "Northline",
      headline: "District Zero, presented by Northline.",
      imageUrl: "/sponsors/northline.png",
      clickUrl: "/advertise",
      discountCode: "NORTHLINE",
      zoneLabel: null,
      bookedCents: 1200000,
      startsAt: start,
      endsAt: null,
      active: true,
    },
    {
      slotId: "zone-downtown",
      advertiser: "Northline",
      headline: "Downtown wears a new name after dark.",
      imageUrl: null,
      clickUrl: "/advertise",
      discountCode: null,
      zoneLabel: "Northline Quarter",
      bookedCents: 800000,
      startsAt: start,
      endsAt: null,
      active: true,
    },
    {
      slotId: "modal-city",
      advertiser: "Northline",
      headline: "A seat on the skyline for the night shift.",
      imageUrl: "/sponsors/northline.png",
      clickUrl: "/advertise",
      discountCode: "NORTHLINE",
      zoneLabel: null,
      bookedCents: 200000,
      startsAt: start,
      endsAt: null,
      active: true,
    },
  ];
  for (const [index, input] of rows.entries()) {
    await sql`
      INSERT INTO campaigns (id, slot_id, advertiser, headline, image_url, click_url, discount_code, zone_label, booked_cents, starts_at, ends_at, active)
      VALUES (
        ${`demo-northline-${index}`}, ${input.slotId}, ${input.advertiser}, ${input.headline}, ${input.imageUrl}, ${input.clickUrl},
        ${input.discountCode}, ${input.zoneLabel}, ${input.bookedCents}, ${input.startsAt}, ${input.endsAt}, ${input.active}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }
}
