"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-[#070b14] p-6 text-white">
      <div className="glass max-w-md p-6">
        <h1 className="font-display text-2xl">The city hit a snag</h1>
        <p className="mt-2 text-sm text-white/70">Reload this block. Lots that were already claimed are still saved.</p>
        <Button className="mt-4" onClick={reset}>
          Try again
        </Button>
      </div>
    </div>
  );
}
