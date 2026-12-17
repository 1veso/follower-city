import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type { UpgradeId } from "./billing";
import { siteUrl } from "./config";
import { getSql } from "./db";
import { HttpError } from "./errors";

export type PurchaseRow = {
  id: string;
  handle: string;
  upgrade: UpgradeId;
  email: string;
  amountCents: number;
  stripeSessionId: string | null;
  claimToken: string;
  status: "pending" | "paid" | "claimed";
};

type Raw = {
  id: string;
  handle: string;
  upgrade: UpgradeId;
  email: string;
  amount_cents: number;
  stripe_session_id: string | null;
  claim_token: string;
  status: "pending" | "paid" | "claimed";
};

function from(row: Raw): PurchaseRow {
  return {
    id: row.id,
    handle: row.handle,
    upgrade: row.upgrade,
    email: row.email,
    amountCents: row.amount_cents,
    stripeSessionId: row.stripe_session_id,
    claimToken: row.claim_token,
    status: row.status,
  };
}

export function claimUrl(token: string): string {
  return `${siteUrl()}/upgrade/claim/${token}`;
}

export async function createPendingPurchase(input: { handle: string; upgrade: UpgradeId; email: string; amountCents: number }): Promise<PurchaseRow> {
  const owned = await getSql()`
    SELECT upgrade FROM house_upgrades WHERE handle = ${input.handle} AND upgrade = ${input.upgrade}
  `;
  if (owned.length > 0) throw new HttpError("That house already has this upgrade.", 409);
  const id = randomUUID();
  const token = randomBytes(24).toString("base64url");
  const rows = await getSql()<Raw[]>`
    INSERT INTO purchases (id, handle, upgrade, email, amount_cents, claim_token)
    VALUES (${id}, ${input.handle}, ${input.upgrade}, ${input.email}, ${input.amountCents}, ${token})
    RETURNING id, handle, upgrade, email, amount_cents, stripe_session_id, claim_token, status
  `;
  return from(rows[0]!);
}

export async function attachStripeSession(id: string, stripeSessionId: string): Promise<void> {
  await getSql()`UPDATE purchases SET stripe_session_id = ${stripeSessionId} WHERE id = ${id}`;
}

export async function deletePurchase(id: string): Promise<void> {
  await getSql()`DELETE FROM purchases WHERE id = ${id} AND status = 'pending'`;
}

/**
 * Mark a checkout paid. A second delivery of the same event is a no-op.
 * The webhook then calls applyOwnedUpgrade, which puts the cosmetic on the
 * house because the checkout was opened by the signed-in owner.
 * claimPurchase remains for a receipt that was marked paid and not yet applied.
 */
export async function markPurchasePaid(input: { purchaseId: string; stripeSessionId: string | null }): Promise<"paid" | "duplicate" | "missing"> {
  const sql = getSql();
  const rows = await sql<{ status: string }[]>`SELECT status FROM purchases WHERE id = ${input.purchaseId}`;
  const current = rows[0];
  if (!current) return "missing";
  if (current.status !== "pending") return "duplicate";
  const updated = await sql`
    UPDATE purchases
    SET status = 'paid', paid_at = now(), stripe_session_id = COALESCE(${input.stripeSessionId}, stripe_session_id)
    WHERE id = ${input.purchaseId} AND status = 'pending'
    RETURNING id
  `;
  return updated.length > 0 ? "paid" : "duplicate";
}

export async function purchaseBySession(stripeSessionId: string): Promise<PurchaseRow | null> {
  const rows = await getSql()<Raw[]>`
    SELECT id, handle, upgrade, email, amount_cents, stripe_session_id, claim_token, status
    FROM purchases WHERE stripe_session_id = ${stripeSessionId}
  `;
  return rows[0] ? from(rows[0]) : null;
}

export async function purchaseById(id: string): Promise<PurchaseRow | null> {
  const rows = await getSql()<Raw[]>`
    SELECT id, handle, upgrade, email, amount_cents, stripe_session_id, claim_token, status
    FROM purchases WHERE id = ${id}
  `;
  return rows[0] ? from(rows[0]) : null;
}

/** Put a paid upgrade on the house. Safe to call again. */
export async function applyOwnedUpgrade(purchaseId: string): Promise<"applied" | "missing" | "pending"> {
  const purchase = await purchaseById(purchaseId);
  if (!purchase) return "missing";
  if (purchase.status === "pending") return "pending";
  await getSql()`
    INSERT INTO house_upgrades (handle, upgrade)
    VALUES (${purchase.handle}, ${purchase.upgrade})
    ON CONFLICT DO NOTHING
  `;
  if (purchase.status === "paid") {
    await getSql()`
      UPDATE purchases SET status = 'claimed', claimed_at = now()
      WHERE id = ${purchaseId} AND status = 'paid'
    `;
  }
  return "applied";
}

export async function claimPurchase(token: string, handle: string): Promise<PurchaseRow> {
  const sql = getSql();
  return sql.begin(async (tx) => {
    const rows = await tx<Raw[]>`
      SELECT id, handle, upgrade, email, amount_cents, stripe_session_id, claim_token, status
      FROM purchases WHERE claim_token = ${token} FOR UPDATE
    `;
    const row = rows[0];
    if (!row) throw new HttpError("That confirmation link is not valid.", 404);
    if (row.handle !== handle) throw new HttpError("That handle does not match this receipt.", 400);
    if (row.status === "claimed") throw new HttpError("This upgrade is already on the house.", 409);
    if (row.status !== "paid") throw new HttpError("This receipt is not paid yet.", 409);
    const resident = await tx`SELECT handle FROM residents WHERE handle = ${handle}`;
    if (resident.length === 0) throw new HttpError("That house is not in the city yet.", 404);
    await tx`
      INSERT INTO house_upgrades (handle, upgrade)
      VALUES (${handle}, ${row.upgrade})
      ON CONFLICT DO NOTHING
    `;
    const updated = await tx<Raw[]>`
      UPDATE purchases SET status = 'claimed', claimed_at = now()
      WHERE id = ${row.id}
      RETURNING id, handle, upgrade, email, amount_cents, stripe_session_id, claim_token, status
    `;
    return from(updated[0]!);
  });
}

export async function sendClaimEmail(to: string, handle: string, url: string): Promise<boolean> {
  const key = (process.env.RESEND_API_KEY ?? "").trim();
  const from = (process.env.RESEND_FROM ?? "").trim();
  if (!key || !from) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to,
      subject: `Confirm the upgrade on @${handle}'s house`,
      text: `Someone paid to upgrade @${handle} in Follower City.\n\nOpen this link and type the handle to put it on the house:\n${url}\n\nIf you did not buy this, ignore the email. Paying alone does not change the house.`,
    }),
  });
  return response.ok;
}

export function sessionInbox(email: string): boolean {
  return email.endsWith("@session.follower.city");
}

/** Optional receipt. Skipped for the placeholder inbox used when the buyer leaves email blank. */
export async function sendUpgradeNote(to: string, handle: string): Promise<boolean> {
  if (sessionInbox(to)) return false;
  const key = (process.env.RESEND_API_KEY ?? "").trim();
  const from = (process.env.RESEND_FROM ?? "").trim();
  if (!key || !from) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to,
      subject: `Upgrade on @${handle}'s house`,
      text: `The upgrade on @${handle} in Follower City is on the house. This email is a receipt. Signing in with X was the ownership check.`,
    }),
  });
  return response.ok;
}

export async function listOwnedUpgrades(): Promise<Record<string, string[]>> {
  const rows = await getSql()<{ handle: string; upgrade: string }[]>`SELECT handle, upgrade FROM house_upgrades ORDER BY handle, upgrade`;
  const owned: Record<string, string[]> = {};
  for (const row of rows) {
    const list = owned[row.handle] ?? [];
    list.push(row.upgrade);
    owned[row.handle] = list;
  }
  return owned;
}
