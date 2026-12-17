"use client";

import { useEffect, useState } from "react";
import type { UpgradeId } from "@/lib/billing";
import { formProof } from "@/lib/form-client";

type Offer = { id: UpgradeId; name: string; detail: string; priceCents: number };

export function UpgradePanel({
  handle,
  display,
  name,
  avatar,
  catalog,
  owned,
  onToast,
}: {
  handle: string;
  display: string;
  name: string | null;
  avatar: string | null;
  catalog: Offer[];
  owned: string[];
  onToast: (message: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [proof, setProof] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    if (!open || proof) return;
    void formProof()
      .then(setProof)
      .catch(() => onToast("Checkout couldn't be prepared. Reload and try again."));
  }, [open, proof, onToast]);

  async function buy(upgrade: UpgradeId) {
    setBusy(upgrade);
    try {
      const fields = proof ?? (await formProof());
      const response = await fetch("/api/upgrades/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle, upgrade, email, ...fields }),
      });
      const body = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !body.url) {
        onToast(body.error || "Checkout didn't start.");
        return;
      }
      window.location.href = body.url;
    } catch {
      onToast("Checkout didn't start.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <button type="button" className="text-sm text-cyan-100" onClick={() => setOpen((value) => !value)}>
        {open ? "Hide upgrades" : "Upgrade this house"}
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <div className="flex items-center gap-2">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" referrerPolicy="no-referrer" className="size-8 rounded-full bg-white/10" />
            ) : null}
            <p className="text-sm text-white/80">
              {name || display}
              <span className="block text-xs text-white/50">@{display}</span>
            </p>
          </div>
          <p className="text-xs text-white/55">
            Cosmetics show for every visitor. Signing in with X is the ownership check, so the upgrade appears when payment clears.
          </p>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email for a receipt (optional)"
            className="h-10 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm outline-none"
          />
          <ul className="space-y-2">
            {catalog.map((offer) => {
              const has = owned.includes(offer.id);
              return (
                <li key={offer.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    <span className="block">{offer.name}</span>
                    <span className="text-xs text-white/50">{offer.detail}</span>
                  </span>
                  {has ? (
                    <span className="text-xs text-cyan-100">On the house</span>
                  ) : (
                    <button type="button" className="btn-primary h-8 shrink-0 rounded-lg px-2 text-xs" disabled={busy !== null} onClick={() => void buy(offer.id)}>
                      {busy === offer.id ? "…" : `$${(offer.priceCents / 100).toFixed(0)}`}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
