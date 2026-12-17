import { describe, expect, it } from "vitest";
import Stripe from "stripe";
import { billingMode, paidNoticeFromEvent, type CheckoutObject } from "./billing";

const secret = "whsec_test_secret";

function signed(payload: unknown) {
  const stripe = new Stripe("sk_test_123");
  const body = JSON.stringify(payload);
  const header = stripe.webhooks.generateTestHeaderString({ payload: body, secret });
  return stripe.webhooks.constructEvent(body, header, secret);
}

describe("paidNoticeFromEvent", () => {
  const session: CheckoutObject = {
    id: "cs_test_1",
    object: "checkout.session",
    payment_status: "paid",
    customer_email: "Fan@Example.com",
    amount_total: 800,
    metadata: { purchase_id: "pur_1", handle: "Ada", upgrade: "helipad" },
  };

  it("reads a paid checkout and normalizes the handle and email", () => {
    const notice = paidNoticeFromEvent({ type: "checkout.session.completed", data: { object: session } });
    expect(notice).toEqual({
      purchaseId: "pur_1",
      stripeSessionId: "cs_test_1",
      handle: "ada",
      upgrade: "helipad",
      email: "fan@example.com",
      amountCents: 800,
    });
  });

  it("ignores unpaid, unknown, and incomplete events", () => {
    expect(paidNoticeFromEvent({ type: "charge.succeeded", data: { object: session } })).toBeNull();
    expect(
      paidNoticeFromEvent({
        type: "checkout.session.completed",
        data: { object: { ...session, payment_status: "unpaid" } },
      }),
    ).toBeNull();
    expect(
      paidNoticeFromEvent({
        type: "checkout.session.completed",
        data: { object: { ...session, metadata: { purchase_id: "pur_1", handle: "ada", upgrade: "throne" } } },
      }),
    ).toBeNull();
  });

  it("verifies a Stripe signature and rejects a forged one", () => {
    const event = signed({
      id: "evt_1",
      object: "event",
      type: "checkout.session.completed",
      data: { object: session },
    });
    expect(paidNoticeFromEvent(event)?.purchaseId).toBe("pur_1");

    const stripe = new Stripe("sk_test_123");
    const body = JSON.stringify({ id: "evt_2", object: "event", type: "checkout.session.completed", data: { object: session } });
    expect(() => stripe.webhooks.constructEvent(body, "t=1,v1=deadbeef", secret)).toThrow();
  });
});

describe("billingMode", () => {
  it("stays off unless a key or an explicit dev mock is set", () => {
    expect(billingMode({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe("off");
    expect(billingMode({ NODE_ENV: "production", STRIPE_MOCK: "true" } as NodeJS.ProcessEnv)).toBe("off");
    expect(billingMode({ NODE_ENV: "development", STRIPE_MOCK: "true" } as NodeJS.ProcessEnv)).toBe("mock");
    expect(billingMode({ NODE_ENV: "production", STRIPE_SECRET_KEY: "sk_test_x" } as NodeJS.ProcessEnv)).toBe("stripe");
  });
});
