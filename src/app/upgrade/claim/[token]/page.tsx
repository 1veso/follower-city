"use client";

import { useState, type FormEvent } from "react";
import { useParams } from "next/navigation";

export default function ClaimPage() {
  const params = useParams<{ token: string }>();
  const [handle, setHandle] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const response = await fetch("/api/upgrades/claim", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: params.token, handle }),
    });
    const body = (await response.json()) as { error?: string; handle?: string };
    if (!response.ok || !body.handle) {
      setError(body.error || "Couldn't apply that.");
      return;
    }
    setDone(body.handle);
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-[#070b14] p-6 text-white">
      <form onSubmit={(event) => void submit(event)} className="glass w-full max-w-md p-6">
        <h1 className="font-display text-3xl">Confirm the house</h1>
        <p className="mt-2 text-sm text-white/65">Type the handle on the receipt. If it does not match, nothing changes.</p>
        {done ? (
          <a className="mt-4 inline-block text-cyan-100" href={`/@${done}`}>
            See @{done}
          </a>
        ) : (
          <>
            <input value={handle} onChange={(event) => setHandle(event.target.value)} placeholder="@handle" className="mt-4 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" />
            {error && <p className="mt-2 text-sm text-rose-200">{error}</p>}
            <button className="btn-primary mt-4 h-11 w-full rounded-xl font-semibold" type="submit">
              Apply upgrade
            </button>
          </>
        )}
      </form>
    </main>
  );
}
