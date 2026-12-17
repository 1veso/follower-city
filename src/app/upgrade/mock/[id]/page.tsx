"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";

export default function MockCheckoutPage() {
  const params = useParams<{ id: string }>();
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pay() {
    setBusy(true);
    setError(null);
    const response = await fetch("/api/upgrades/mock-pay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ purchaseId: params.id }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error || "Payment didn't go through.");
      setBusy(false);
      return;
    }
    setPaid(true);
    setBusy(false);
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-[#070b14] p-6 text-white">
      <div className="glass w-full max-w-md p-6">
        <p className="text-xs uppercase tracking-[0.16em] text-cyan-200">Test mode</p>
        <h1 className="mt-2 font-display text-3xl">Checkout</h1>
        <p className="mt-2 text-sm text-white/65">
          This stand-in runs only in local development. A real key uses Stripe Checkout. Paying puts the upgrade on the signed-in house.
        </p>
        <label className="mt-4 block text-sm text-white/70">
          Card
          <input readOnly value="4242 4242 4242 4242" className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" />
        </label>
        {error && <p className="mt-3 text-sm text-rose-200">{error}</p>}
        {!paid ? (
          <button type="button" className="btn-primary mt-4 h-11 w-full rounded-xl font-semibold" disabled={busy} onClick={() => void pay()}>
            {busy ? "Paying…" : "Pay"}
          </button>
        ) : (
          <div className="mt-4 rounded-xl border border-white/10 p-3 text-sm">
            <p>Paid. The upgrade is on the house.</p>
            <Link className="mt-2 block text-cyan-100 underline" href="/">
              Back to the city
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
