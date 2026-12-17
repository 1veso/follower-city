"use client";

import { useEffect, useState } from "react";
import { denyConsent, grantConsent, readConsent } from "@/lib/visitor";

export function ConsentBanner({ onChoice }: { onChoice: () => void }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(readConsent() == null);
  }, []);

  if (!open) return null;

  return (
    <div className="glass pointer-events-auto absolute bottom-24 left-3 right-3 z-30 max-w-md p-4 sm:right-auto">
      <p className="text-sm text-white/85">
        Follower City counts anonymous visits. Allow a saved id on this browser if we may tell new visitors from returning ones. Nothing is sold to a third party.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="btn-primary h-9 rounded-xl px-3 text-sm font-semibold"
          onClick={() => {
            grantConsent();
            setOpen(false);
            onChoice();
          }}
        >
          Allow
        </button>
        <button
          type="button"
          className="h-9 rounded-xl px-3 text-sm text-white/70 hover:bg-white/10"
          onClick={() => {
            denyConsent();
            setOpen(false);
            onChoice();
          }}
        >
          Not now
        </button>
      </div>
    </div>
  );
}
