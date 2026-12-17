import "server-only";
import { getSql } from "./db";
import { thresholdsFromConfig } from "./config";

const VISITOR = /^[a-zA-Z0-9-]{8,80}$/;

export function cleanVisitorId(value: unknown): string | null {
  if (typeof value !== "string" || !VISITOR.test(value)) return null;
  return value;
}

export async function recordAdEvent(input: {
  slotId: string;
  campaignId: string | null;
  type: "impression" | "click" | "dwell";
  dwellMs?: number | null;
  visitorId?: string | null;
}): Promise<"stored" | "duplicate"> {
  const visitorId = input.visitorId ?? null;
  if (input.type === "impression" && visitorId) {
    const existing = await getSql()`
      SELECT id FROM ad_events
      WHERE event_type = 'impression'
        AND slot_id = ${input.slotId}
        AND campaign_id IS NOT DISTINCT FROM ${input.campaignId}
        AND visitor_id = ${visitorId}
        AND created_at > now() - interval '12 hours'
      LIMIT 1
    `;
    if (existing.length > 0) return "duplicate";
  }
  const dwell = input.type === "dwell" ? Math.max(0, Math.min(30 * 60 * 1000, Math.round(input.dwellMs ?? 0))) : null;
  await getSql()`
    INSERT INTO ad_events (slot_id, campaign_id, event_type, dwell_ms, visitor_id)
    VALUES (${input.slotId}, ${input.campaignId}, ${input.type}, ${dwell}, ${visitorId})
  `;
  return "stored";
}

export async function recordVisit(input: { visitorId: string | null; share: boolean; durationMs?: number | null }): Promise<void> {
  const sql = getSql();
  let returning = false;
  if (input.visitorId) {
    const prior = await sql`SELECT id FROM visits WHERE visitor_id = ${input.visitorId} LIMIT 1`;
    returning = prior.length > 0;
  }
  const duration = input.durationMs == null ? null : Math.max(0, Math.min(4 * 60 * 60 * 1000, Math.round(input.durationMs)));
  if (duration != null && input.visitorId) {
    const open = await sql<{ id: string }[]>`
      SELECT id FROM visits
      WHERE visitor_id = ${input.visitorId} AND duration_ms IS NULL
      ORDER BY created_at DESC
      LIMIT 1
    `;
    if (open[0]) {
      await sql`UPDATE visits SET duration_ms = ${duration} WHERE id = ${open[0].id}`;
      return;
    }
  }
  await sql`
    INSERT INTO visits (visitor_id, share, is_returning, duration_ms)
    VALUES (${input.visitorId}, ${input.share}, ${returning}, ${duration})
  `;
}

export async function audienceStats() {
  const thresholds = thresholdsFromConfig();
  const sql = getSql();
  const [people, visits, events] = await Promise.all([
    sql<{ downtown: number; midtown: number; suburbs: number; total: number }[]>`
      SELECT
        count(*) FILTER (WHERE join_index <= ${thresholds.downtownMaxIndex})::int AS downtown,
        count(*) FILTER (WHERE join_index > ${thresholds.downtownMaxIndex} AND join_index <= ${thresholds.midtownMaxIndex})::int AS midtown,
        count(*) FILTER (WHERE join_index > ${thresholds.midtownMaxIndex})::int AS suburbs,
        count(*)::int AS total
      FROM residents
    `,
    sql<{ sessions: number; avg_ms: number | null; returning: number; shares: number }[]>`
      SELECT
        count(*)::int AS sessions,
        avg(duration_ms)::float AS avg_ms,
        count(*) FILTER (WHERE is_returning)::int AS returning,
        count(*) FILTER (WHERE share)::int AS shares
      FROM visits
    `,
    sql<{ impressions: number; clicks: number }[]>`
      SELECT
        count(*) FILTER (WHERE event_type = 'impression')::int AS impressions,
        count(*) FILTER (WHERE event_type = 'click')::int AS clicks
      FROM ad_events
    `,
  ]);
  const visit = visits[0];
  const crowd = people[0];
  return {
    residents: crowd?.total ?? 0,
    downtown: crowd?.downtown ?? 0,
    midtown: crowd?.midtown ?? 0,
    suburbs: crowd?.suburbs ?? 0,
    sessions: visit?.sessions ?? 0,
    avgSessionMs: visit?.avg_ms ?? 0,
    returning: visit?.returning ?? 0,
    shares: visit?.shares ?? 0,
    impressions: events[0]?.impressions ?? 0,
    clicks: events[0]?.clicks ?? 0,
  };
}

export async function campaignStats() {
  const rows = await getSql()<
    { campaign_id: string | null; impressions: number; clicks: number; dwell_ms: number | null }[]
  >`
    SELECT
      campaign_id,
      count(*) FILTER (WHERE event_type = 'impression')::int AS impressions,
      count(*) FILTER (WHERE event_type = 'click')::int AS clicks,
      avg(dwell_ms) FILTER (WHERE event_type = 'dwell')::float AS dwell_ms
    FROM ad_events
    GROUP BY campaign_id
  `;
  return rows.map((row) => ({
    campaignId: row.campaign_id,
    impressions: row.impressions,
    clicks: row.clicks,
    dwellMs: row.dwell_ms ?? 0,
    ctr: row.impressions > 0 ? row.clicks / row.impressions : 0,
  }));
}

export async function revenueSummary() {
  const sql = getSql();
  const [sales, booked] = await Promise.all([
    sql<{ cents: number; count: number }[]>`
      SELECT COALESCE(sum(amount_cents), 0)::int AS cents, count(*)::int AS count
      FROM purchases WHERE status IN ('paid', 'claimed')
    `,
    sql<{ cents: number }[]>`
      SELECT COALESCE(sum(booked_cents), 0)::int AS cents FROM campaigns WHERE active = true
    `,
  ]);
  const recent = await sql<{ handle: string; upgrade: string; amount_cents: number; status: string; created_at: Date }[]>`
    SELECT handle, upgrade, amount_cents, status, created_at
    FROM purchases
    WHERE status IN ('paid', 'claimed')
    ORDER BY created_at DESC
    LIMIT 20
  `;
  return {
    upgradeCents: sales[0]?.cents ?? 0,
    upgradeCount: sales[0]?.count ?? 0,
    bookedCents: booked[0]?.cents ?? 0,
    recent: recent.map((row) => ({
      handle: row.handle,
      upgrade: row.upgrade,
      amountCents: row.amount_cents,
      status: row.status,
      createdAt: row.created_at.toISOString(),
    })),
  };
}
