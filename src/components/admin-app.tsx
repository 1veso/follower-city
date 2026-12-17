"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { AdSlot, Campaign } from "@/lib/ads";

type Overview = {
  slots: AdSlot[];
  campaigns: Campaign[];
  stats: { campaignId: string | null; impressions: number; clicks: number; dwellMs: number; ctr: number }[];
  revenue: { upgradeCents: number; upgradeCount: number; bookedCents: number };
  audience: { residents: number; sessions: number; avgSessionMs: number; returning: number; shares: number };
  leads: { id: string; name: string; email: string; company: string | null; message: string; createdAt: string }[];
  sync?: {
    enabled: boolean;
    flag: boolean;
    bearerSet: boolean;
    lastRunAt: string | null;
    lastError: string | null;
    lastAdded: number;
    lastUsersRead: number;
    stoppedReason: string | null;
    usersReadToday: number;
    usersReadMonth: number;
    dailyCap: number;
    perRunCap: number;
    bootstrapped: boolean;
  };
};

function when(iso: string | null | undefined): string {
  if (!iso) return "No run yet";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "No run yet";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

function money(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
}

const emptyForm = {
  id: "",
  slotId: "roof-downtown",
  advertiser: "",
  headline: "",
  imageUrl: "",
  clickUrl: "https://",
  discountCode: "",
  zoneLabel: "",
  bookedDollars: "0",
  startsAt: "",
  endsAt: "",
  active: true,
};

export function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [trap, setTrap] = useState("");
  const [nonce, setNonce] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Overview | null>(null);
  const [form, setForm] = useState(emptyForm);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/overview", { cache: "no-store" });
    if (response.status === 401) {
      setAuthed(false);
      return;
    }
    if (!response.ok) {
      setError("The desk couldn't load.");
      return;
    }
    setAuthed(true);
    setData((await response.json()) as Overview);
  }, []);

  useEffect(() => {
    void load();
    void fetch("/api/form-nonce", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { nonce?: string } | null) => {
        if (body?.nonce) setNonce(body.nonce);
      })
      .catch(() => undefined);
  }, [load]);

  async function login(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const response = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password, nonce, fax_number: trap }),
    });
    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setError(body.error || "Sign-in failed.");
      return;
    }
    setPassword("");
    await load();
  }

  async function saveCampaign(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const response = await fetch("/api/admin/campaigns", {
      method: form.id ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error || "Couldn't save that campaign.");
      return;
    }
    setForm(emptyForm);
    await load();
  }

  async function upload(file: File) {
    const payload = new FormData();
    payload.set("file", file);
    const response = await fetch("/api/admin/creatives", { method: "POST", body: payload });
    const body = (await response.json()) as { url?: string; error?: string };
    if (!response.ok || !body.url) {
      setError(body.error || "Upload failed.");
      return;
    }
    setForm((current) => ({ ...current, imageUrl: body.url ?? "" }));
  }

  if (authed == null) {
    return <main className="min-h-dvh bg-[#070b14] p-8 text-white">Opening the desk…</main>;
  }

  if (!authed) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[#070b14] p-6 text-white">
        <form onSubmit={(event) => void login(event)} className="glass w-full max-w-sm p-6">
          <h1 className="font-display text-3xl">City desk</h1>
          <p className="mt-2 text-sm text-white/65">Campaigns, prices, and the numbers you show an agency.</p>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-4 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3"
            placeholder="Password"
            autoFocus
          />
          <input
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            value={trap}
            onChange={(event) => setTrap(event.target.value)}
            className="absolute -left-[9999px] h-0 w-0 opacity-0"
          />
          {error && <p className="mt-2 text-sm text-rose-200">{error}</p>}
          <button className="btn-primary mt-4 h-11 w-full rounded-xl font-semibold" type="submit">
            Sign in
          </button>
        </form>
      </main>
    );
  }

  const stats = new Map((data?.stats ?? []).map((row) => [row.campaignId, row]));

  return (
    <main className="min-h-dvh bg-[#070b14] px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-cyan-200">Follower City</p>
            <h1 className="font-display text-4xl">City desk</h1>
          </div>
          <a className="text-sm text-cyan-100 underline" href="/api/admin/export">
            Download CSV
          </a>
        </div>
        {error && <p className="mt-4 text-sm text-rose-200">{error}</p>}
        <section className="mt-6 grid gap-3 sm:grid-cols-4">
          {[
            ["Residents", data?.audience.residents ?? 0],
            ["Sessions", data?.audience.sessions ?? 0],
            ["Upgrade sales", money(data?.revenue.upgradeCents ?? 0)],
            ["Booked sponsorships", money(data?.revenue.bookedCents ?? 0)],
          ].map(([label, value]) => (
            <div key={label} className="glass p-4">
              <div className="text-xs uppercase tracking-[0.14em] text-white/45">{label}</div>
              <div className="mt-2 font-display text-2xl">{value}</div>
            </div>
          ))}
        </section>

        <section className="glass mt-6 p-4">
          <h2 className="font-display text-2xl">Follower sync</h2>
          <p className="mt-2 text-sm text-white/70">
            {data?.sync?.enabled ? "On" : "Off"}
            {data?.sync?.flag && !data.sync.bearerSet ? " · bearer token is not set" : ""}
            {data?.sync?.enabled ? "" : " · stays idle until X_SYNC_ENABLED and X_BEARER_TOKEN are both set"}
          </p>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-white/45">Last run</dt>
              <dd>{when(data?.sync?.lastRunAt)}</dd>
            </div>
            <div>
              <dt className="text-white/45">Last result</dt>
              <dd>
                {data?.sync?.lastError
                  ? data.sync.lastError
                  : data?.sync?.lastRunAt
                    ? `${data.sync.lastUsersRead} read, ${data.sync.lastAdded} new houses${data.sync.stoppedReason ? ` · ${data.sync.stoppedReason}` : ""}`
                    : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-white/45">Users read today</dt>
              <dd>
                {data?.sync?.usersReadToday ?? 0} / {data?.sync?.dailyCap ?? 1000}
              </dd>
            </div>
            <div>
              <dt className="text-white/45">Users read this month</dt>
              <dd>{data?.sync?.usersReadMonth ?? 0}</dd>
            </div>
          </dl>
        </section>

        <section className="mt-8">
          <h2 className="font-display text-2xl">Campaigns</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-white/45">
                <tr>
                  <th className="py-2">Advertiser</th>
                  <th>Slot</th>
                  <th>Impressions</th>
                  <th>CTR</th>
                  <th>Dwell</th>
                  <th>Booked</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(data?.campaigns ?? []).map((campaign) => {
                  const stat = stats.get(campaign.id);
                  return (
                    <tr key={campaign.id} className="border-t border-white/10">
                      <td className="py-2">
                        {campaign.advertiser}
                        {!campaign.active && <span className="ml-2 text-xs text-white/40">paused</span>}
                      </td>
                      <td>{campaign.slotId}</td>
                      <td>{stat?.impressions ?? 0}</td>
                      <td>{stat ? `${(stat.ctr * 100).toFixed(1)}%` : "0%"}</td>
                      <td>{stat ? `${Math.round(stat.dwellMs / 1000)}s` : "—"}</td>
                      <td>{money(campaign.bookedCents)}</td>
                      <td className="space-x-3 text-right">
                        <button
                          type="button"
                          className="text-cyan-100"
                          onClick={() =>
                            setForm({
                              id: campaign.id,
                              slotId: campaign.slotId,
                              advertiser: campaign.advertiser,
                              headline: campaign.headline,
                              imageUrl: campaign.imageUrl ?? "",
                              clickUrl: campaign.clickUrl,
                              discountCode: campaign.discountCode ?? "",
                              zoneLabel: campaign.zoneLabel ?? "",
                              bookedDollars: String(campaign.bookedCents / 100),
                              startsAt: campaign.startsAt.slice(0, 16),
                              endsAt: campaign.endsAt ? campaign.endsAt.slice(0, 16) : "",
                              active: campaign.active,
                            })
                          }
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="text-white/50"
                          onClick={() => {
                            void fetch("/api/admin/campaigns", {
                              method: "DELETE",
                              headers: { "content-type": "application/json" },
                              body: JSON.stringify({ id: campaign.id }),
                            }).then(() => load());
                          }}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <form onSubmit={(event) => void saveCampaign(event)} className="glass mt-6 grid gap-3 p-4 sm:grid-cols-2">
          <h2 className="font-display text-xl sm:col-span-2">{form.id ? "Edit campaign" : "New campaign"}</h2>
          <label className="text-sm">
            Slot
            <select className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#10182a] px-3" value={form.slotId} onChange={(event) => setForm({ ...form, slotId: event.target.value })}>
              {(data?.slots ?? []).map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {slot.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Advertiser
            <input className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" value={form.advertiser} onChange={(event) => setForm({ ...form, advertiser: event.target.value })} required />
          </label>
          <label className="text-sm sm:col-span-2">
            Headline
            <input className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" value={form.headline} onChange={(event) => setForm({ ...form, headline: event.target.value })} required />
          </label>
          <label className="text-sm">
            Click-through URL
            <input className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" value={form.clickUrl} onChange={(event) => setForm({ ...form, clickUrl: event.target.value })} required />
          </label>
          <label className="text-sm">
            Booked amount (USD)
            <input className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" value={form.bookedDollars} onChange={(event) => setForm({ ...form, bookedDollars: event.target.value })} />
          </label>
          <label className="text-sm">
            Discount code
            <input className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" value={form.discountCode} onChange={(event) => setForm({ ...form, discountCode: event.target.value })} />
          </label>
          <label className="text-sm">
            Zone name
            <input className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" value={form.zoneLabel} onChange={(event) => setForm({ ...form, zoneLabel: event.target.value })} />
          </label>
          <label className="text-sm sm:col-span-2">
            Creative URL
            <input className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3" value={form.imageUrl} onChange={(event) => setForm({ ...form, imageUrl: event.target.value })} placeholder="https:// or upload" />
          </label>
          <label className="text-sm">
            Upload PNG, JPEG, or WebP
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="mt-1 block text-xs"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
            Active
          </label>
          <div className="sm:col-span-2">
            <button className="btn-primary h-11 rounded-xl px-4 font-semibold" type="submit">
              Save campaign
            </button>
          </div>
        </form>

        <section className="mt-8">
          <h2 className="font-display text-2xl">Rate card</h2>
          <ul className="mt-3 divide-y divide-white/10">
            {(data?.slots ?? []).map((slot) => (
              <li key={slot.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span>
                  {slot.name}
                  <span className="ml-2 text-white/40">{slot.active ? "for sale" : "hidden"}</span>
                </span>
                <span>
                  {money(slot.weeklyPriceCents)} / week · CPM {money(slot.cpmCents)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-8 pb-12">
          <h2 className="font-display text-2xl">Inbound</h2>
          <ul className="mt-3 space-y-3">
            {(data?.leads ?? []).map((lead) => (
              <li key={lead.id} className="glass p-4 text-sm">
                <div className="font-semibold">
                  {lead.name} · {lead.email}
                  {lead.company ? ` · ${lead.company}` : ""}
                </div>
                <p className="mt-1 text-white/70">{lead.message}</p>
              </li>
            ))}
            {(data?.leads.length ?? 0) === 0 && <li className="text-sm text-white/50">No briefs yet.</li>}
          </ul>
        </section>
      </div>
    </main>
  );
}
