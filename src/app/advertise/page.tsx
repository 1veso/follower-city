"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

type Slot = {
  id: string;
  name: string;
  tier: string;
  type: string;
  weeklyPriceCents: number;
  cpmCents: number;
  booked: boolean;
};

type Audience = {
  residents: number;
  sessions: number;
  avgSessionMs: number;
  returning: number;
  shares: number;
  downtown: number;
  midtown: number;
  suburbs: number;
};

function money(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
}

const TYPE_COPY: Record<string, string> = {
  rooftop_billboard: "A board on a real roof, rotating with other live campaigns.",
  facade: "A panel on the face of a tower, seen as people orbit the block.",
  district_zero: "The centerpiece at the plaza. One sponsor brands District Zero.",
  zone_naming: "The district label in the sky carries the brand name.",
  modal_card: "A quiet sponsored card in the corner. Not a popup.",
};

export default function AdvertisePage() {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [audience, setAudience] = useState<Audience | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [nonce, setNonce] = useState("");

  useEffect(() => {
    fetch("/api/advertise", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("down");
        const body = (await response.json()) as { slots: Slot[]; audience: Audience; email: string | null };
        setSlots(body.slots);
        setAudience(body.audience);
        setEmail(body.email);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
    void fetch("/api/form-nonce", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { nonce?: string } | null) => {
        if (body?.nonce) setNonce(body.nonce);
      })
      .catch(() => undefined);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/advertise", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: form.get("name"),
        email: form.get("email"),
        company: form.get("company"),
        budget: form.get("budget"),
        message: form.get("message"),
        nonce,
        fax_number: form.get("fax_number") ?? "",
      }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setFormError(body.error || "Couldn't send that.");
      return;
    }
    setSent(true);
  }

  const avg = audience ? Math.round((audience.avgSessionMs || 0) / 1000) : 0;

  return (
    <main className="min-h-dvh bg-[#070b14] text-white">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-6">
        <Link href="/" className="font-display text-xl">
          Follower City
        </Link>
        <Link href="/" className="text-sm text-white/60">
          Enter the city
        </Link>
      </header>
      <div className="mx-auto max-w-5xl px-4 pb-20">
        <p className="text-xs uppercase tracking-[0.18em] text-cyan-200">Media kit</p>
        <h1 className="mt-3 max-w-3xl font-display text-5xl leading-none sm:text-6xl">Put the brand where the audience already looks up.</h1>
        <p className="mt-4 max-w-2xl text-lg text-white/70">
          Follower City is a shared 3D map. Every resident has a house. Sponsorships sit on roofs, facades, and the plaza landmark. They are part of the skyline, not a popup.
        </p>

        {status === "error" && <p className="mt-8 text-rose-200">The live numbers did not load. Refresh in a moment.</p>}
        {status === "loading" && <p className="mt-8 text-white/50">Counting the city…</p>}
        {audience && (
          <section className="mt-8 grid gap-3 sm:grid-cols-4">
            {[
              ["Residents", audience.residents.toLocaleString()],
              ["Sessions", audience.sessions.toLocaleString()],
              ["Avg session", avg > 0 ? `${avg}s` : "—"],
              ["Share visits", audience.shares.toLocaleString()],
            ].map(([label, value]) => (
              <div key={label} className="glass p-4">
                <div className="text-xs uppercase tracking-[0.14em] text-white/45">{label}</div>
                <div className="mt-2 font-display text-3xl">{value}</div>
              </div>
            ))}
          </section>
        )}
        {audience && (
          <p className="mt-3 text-sm text-white/55">
            Downtown {audience.downtown} · Midtown {audience.midtown} · Suburbs {audience.suburbs}
            {audience.returning > 0 ? ` · ${audience.returning} return visits` : ""}
          </p>
        )}

        <section className="mt-12">
          <h2 className="font-display text-3xl">Placements</h2>
          <div className="mt-4 grid gap-3">
            {status === "loading" && <p className="text-sm text-white/50">Loading the rate card…</p>}
            {status === "ready" && slots.length === 0 && <p className="text-sm text-white/50">No placements are on sale yet.</p>}
            {slots.map((slot) => (
              <article key={slot.id} className="glass flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-display text-xl">{slot.name}</h3>
                  <p className="mt-1 max-w-xl text-sm text-white/65">{TYPE_COPY[slot.type] ?? "A placement in the city."}</p>
                </div>
                <div className="text-sm sm:text-right">
                  <div className="font-semibold">{money(slot.weeklyPriceCents)} / week</div>
                  <div className="text-white/50">CPM {money(slot.cpmCents)}</div>
                  <div className={slot.booked ? "text-amber-200" : "text-emerald-200"}>{slot.booked ? "Currently booked" : "Available"}</div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-12 grid gap-8 lg:grid-cols-2">
          <div>
            <h2 className="font-display text-3xl">Book a week</h2>
            <p className="mt-2 text-sm text-white/65">
              Tell us the district and the dates. We send a rate confirmation. Creative can be a URL or a file we host.
              {email ? ` Or write ${email}.` : ""}
            </p>
          </div>
          {sent ? (
            <p className="glass p-6">Got it. We will reply from the desk.</p>
          ) : (
            <form onSubmit={(event) => void submit(event)} className="glass space-y-3 p-4">
              <input name="name" required placeholder="Name" className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" />
              <input name="email" type="email" required placeholder="Email" className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" />
              <input name="company" placeholder="Brand or agency" className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" />
              <input name="budget" placeholder="Budget" className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" />
              <textarea name="message" required placeholder="What should the city carry?" className="h-28 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2" />
              <input name="fax_number" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
              {formError && <p className="text-sm text-rose-200">{formError}</p>}
              <button className="btn-primary h-11 rounded-xl px-4 font-semibold" type="submit">
                Send the brief
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
