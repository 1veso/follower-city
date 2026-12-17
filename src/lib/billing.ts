export const UPGRADES = [
  { id: "neon", name: "Neon palette", detail: "Hot windows and a darker shell.", priceCents: 500 },
  { id: "helipad", name: "Helipad", detail: "A lit pad on the roof.", priceCents: 800 },
  { id: "garden", name: "Rooftop garden", detail: "Planters and a small tree up top.", priceCents: 700 },
  { id: "solar", name: "Solar roof", detail: "A dark panel array.", priceCents: 700 },
  { id: "particles", name: "Fireflies", detail: "A slow drift of light around the lot.", priceCents: 600 },
  { id: "gold", name: "Gold accents", detail: "A gold roof and a ring at the curb.", priceCents: 1200 },
] as const;

export type UpgradeId = (typeof UPGRADES)[number]["id"];

const IDS = new Set<string>(UPGRADES.map((item) => item.id));

export function isUpgradeId(value: string): value is UpgradeId {
  return IDS.has(value);
}

export function upgradeOffer(id: string) {
  return UPGRADES.find((item) => item.id === id) ?? null;
}

export function cosmeticColors(
  spec: { wall: string; window: string; roof: string; lit: number },
  owned: Set<string> | undefined,
): { wall: string; window: string; roof: string; lit: number } {
  let wall = spec.wall;
  let windowColor = spec.window;
  let roof = spec.roof;
  let lit = spec.lit;
  if (owned?.has("neon")) {
    wall = "#140818";
    windowColor = "#ff4fd8";
    lit = Math.min(lit, 0.15);
  }
  if (owned?.has("gold")) roof = "#f3d48a";
  return { wall, window: windowColor, roof, lit };
}

export type BillingMode = "stripe" | "mock" | "off";

/** Real Checkout when a secret key is set. A local test checkout only in development. */
export function billingMode(env: NodeJS.ProcessEnv = process.env): BillingMode {
  if ((env.STRIPE_SECRET_KEY ?? "").trim()) return "stripe";
  if (env.STRIPE_MOCK === "true" && env.NODE_ENV !== "production") return "mock";
  return "off";
}

export type CheckoutObject = {
  id?: string;
  object?: string;
  payment_status?: string;
  customer_email?: string | null;
  customer_details?: { email?: string | null } | null;
  amount_total?: number | null;
  metadata?: Record<string, string> | null;
};

export type PaidNotice = {
  purchaseId: string;
  stripeSessionId: string;
  handle: string;
  upgrade: UpgradeId;
  email: string;
  amountCents: number;
};

/**
 * Pull a paid Checkout session into the fields we store.
 * Anything unpaid, off-type, or missing metadata is ignored.
 */
export function paidNoticeFromEvent(event: { type?: string; data?: { object?: CheckoutObject } }): PaidNotice | null {
  if (event.type !== "checkout.session.completed") return null;
  const session = event.data?.object;
  if (!session || session.object !== "checkout.session") return null;
  if (session.payment_status !== "paid") return null;
  const purchaseId = session.metadata?.purchase_id?.trim() ?? "";
  const handle = session.metadata?.handle?.trim().toLowerCase() ?? "";
  const upgrade = session.metadata?.upgrade?.trim() ?? "";
  const stripeSessionId = session.id?.trim() ?? "";
  const email = (session.customer_email || session.customer_details?.email || "").trim().toLowerCase();
  if (!purchaseId || !handle || !stripeSessionId || !email) return null;
  if (!isUpgradeId(upgrade)) return null;
  const amount = session.amount_total;
  return {
    purchaseId,
    stripeSessionId,
    handle,
    upgrade,
    email,
    amountCents: typeof amount === "number" && amount >= 0 ? amount : 0,
  };
}
