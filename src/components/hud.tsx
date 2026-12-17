"use client";

import { Check, Copy, LocateFixed, MapPin, Search, Share2, Users } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { tierForIndex, tierLabel, type Tier, type TierFilter } from "@/lib/city";
import { HONEYPOT_FIELD } from "@/lib/form-fields";
import { formProof } from "@/lib/form-client";
import { normalizeHandle } from "@/lib/handles";
import type { CityAccount, ResidentDTO, Thresholds } from "@/lib/types";
import { shareBlurb, xIntentUrl } from "@/lib/utils";

const FILTERS: { id: TierFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "downtown", label: "Downtown" },
  { id: "midtown", label: "Midtown" },
  { id: "suburbs", label: "Suburbs" },
];

const TIER_DOT: Record<Tier, string> = {
  downtown: "bg-cyan-300",
  midtown: "bg-amber-300",
  suburbs: "bg-emerald-300",
};

function formatJoined(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function sourceLabel(source: ResidentDTO["source"]): string {
  if (source === "owner") return "City founder";
  if (source === "x") return "Synced from X";
  if (source === "demo") return "Sample resident";
  return "Claimed this lot";
}

export function Hud({
  residents,
  thresholds,
  total,
  status,
  errorMessage,
  filter,
  selectedHandle,
  me,
  account,
  authMode,
  toast,
  joinOpen,
  onFilter,
  onSelect,
  onLocate,
  absentHandle,
  onRetry,
  onFrameCity,
  onJoinOpen,
  onJoined,
  onSignOut,
  onToast,
  houseExtras,
}: {
  residents: ResidentDTO[];
  thresholds: Thresholds;
  total: number;
  status: "loading" | "ready" | "error";
  errorMessage: string | null;
  filter: TierFilter;
  selectedHandle: string | null;
  me: string | null;
  account: CityAccount | null;
  authMode: "x" | "dev" | "closed";
  toast: string | null;
  joinOpen: boolean;
  onFilter: (filter: TierFilter) => void;
  onSelect: (handle: string | null, fly: boolean) => void;
  onLocate: (resident: ResidentDTO) => void;
  absentHandle: string | null;
  onRetry: () => void;
  onFrameCity: () => void;
  onJoinOpen: (open: boolean) => void;
  onJoined: (resident: ResidentDTO, created: boolean) => void;
  onSignOut: () => void;
  onToast: (message: string) => void;
  houseExtras?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [searchMiss, setSearchMiss] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [trap, setTrap] = useState("");
  const [joinValue, setJoinValue] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [copied, setCopied] = useState(false);
  const population = Math.max(total, residents.length);
  const selected = residents.find((resident) => resident.handle === selectedHandle) ?? null;
  const myHandle = account ? { ok: true as const, handle: account.handle, display: account.display } : me ? normalizeHandle(me) : null;
  const isYou = (handle: string) => Boolean(myHandle?.ok && myHandle.handle === handle);

  const counts = useMemo(() => {
    const next = { all: residents.length, downtown: 0, midtown: 0, suburbs: 0 };
    for (const resident of residents) next[tierForIndex(resident.index, thresholds)] += 1;
    return next;
  }, [residents, thresholds]);

  const results = useMemo(() => {
    const needle = query.trim().replace(/^@/, "").toLowerCase();
    if (!needle) return [];
    return residents.filter((resident) => resident.handle.includes(needle) || resident.display.toLowerCase().includes(needle)).slice(0, 8);
  }, [query, residents]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const preview = normalizeHandle(joinValue);

  async function submitJoin() {
    const parsed = normalizeHandle(joinValue);
    if (!parsed.ok) {
      setJoinError(parsed.error);
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const proof = await formProof();
      const response = await fetch("/api/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...proof, handle: parsed.display, [HONEYPOT_FIELD]: trap }),
      });
      const body = (await response.json()) as { error?: string; resident?: ResidentDTO; created?: boolean };
      if (!response.ok || !body.resident) {
        setJoinError(body.error || "Could not claim that lot.");
        return;
      }
      onJoined(body.resident, Boolean(body.created));
      setJoinValue("");
      onJoinOpen(false);
    } catch {
      setJoinError("The city couldn't be reached. Try again.");
    } finally {
      setJoining(false);
    }
  }

  async function runSearch() {
    const parsed = normalizeHandle(query);
    if (!parsed.ok) {
      onToast("Use an X handle: letters, numbers, and underscores.");
      return;
    }
    const known = residents.find((resident) => resident.handle === parsed.handle);
    if (known) {
      setSearchMiss(null);
      onSelect(known.handle, true);
      setQuery("");
      return;
    }
    if (results.length === 1) {
      setSearchMiss(null);
      onSelect(results[0]!.handle, true);
      setQuery("");
      return;
    }
    setSearching(true);
    try {
      const response = await fetch(`/api/residents/${encodeURIComponent(parsed.display)}`, { cache: "no-store" });
      if (response.ok) {
        const body = (await response.json()) as { resident?: ResidentDTO | null };
        if (body.resident) {
          setSearchMiss(null);
          onLocate(body.resident);
          setQuery("");
          return;
        }
      }
      setSearchMiss(parsed.display);
    } catch {
      setSearchMiss(parsed.display);
    } finally {
      setSearching(false);
    }
  }

  async function share(display: string, mode: "x" | "copy") {
    const { text, url } = shareBlurb(display, window.location.origin);
    if (mode === "x") {
      window.open(xIntentUrl(text, url), "_blank", "noopener,noreferrer");
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      onToast("Couldn't copy the link. Select it from the address bar.");
    }
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-3 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <div className="glass pointer-events-auto flex items-center gap-3 px-3 py-2.5 sm:px-4">
          <svg viewBox="0 0 32 32" className="h-10 w-10 shrink-0" aria-hidden>
            <rect width="32" height="32" rx="9" fill="#102033" />
            <rect x="6" y="14" width="5" height="12" fill="#7ee7ff" />
            <rect x="13" y="6" width="6" height="20" fill="#ff5ad1" />
            <rect x="21" y="16" width="5" height="10" fill="#ffd36e" />
          </svg>
          <div className="min-w-0">
            <h1 className="font-display text-lg leading-none tracking-tight sm:text-xl">Follower City</h1>
            <p className="mt-1 text-xs text-white/60">
              <span className="sm:hidden">{status === "loading" ? "Loading the map" : `${population} houses`}</span>
              <span className="hidden sm:inline">Every follower gets a house</span>
            </p>
          </div>
        </div>

        <div className="pointer-events-auto relative min-w-0 flex-1">
          <div className="glass flex items-center gap-2 px-3 py-2">
            <Search className="size-4 shrink-0 text-white/50" />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearchMiss(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void runSearch();
                }
                if (event.key === "Escape") {
                  setQuery("");
                  setSearchMiss(null);
                }
              }}
              placeholder="Search @handle"
              aria-label="Search houses"
              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/40"
            />
          </div>
          {results.length > 0 && (
            <ul className="glass absolute z-20 mt-2 max-h-72 w-full overflow-auto p-1">
              {results.map((resident) => {
                const tier = tierForIndex(resident.index, thresholds);
                return (
                  <li key={resident.handle}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-white/10"
                      onClick={() => {
                        setSearchMiss(null);
                        onSelect(resident.handle, true);
                        setQuery("");
                      }}
                    >
                      <span>@{resident.display}</span>
                      <span className="text-xs text-white/60">{tierLabel(tier)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {(searchMiss || absentHandle) && (
            <div className="glass mt-2 p-3">
              <p className="text-sm text-white/80">
                @{searchMiss || absentHandle} doesn&apos;t have a house yet.
              </p>
              <div className="mt-3">
                {authMode === "x" ? (
                  <Button size="sm" asChild>
                    <a href="/api/auth/x/start">Sign in with X to claim yours</a>
                  </Button>
                ) : authMode === "dev" ? (
                  <Button size="sm" onClick={() => onJoinOpen(true)}>
                    Sign in with X to claim yours
                  </Button>
                ) : (
                  <Button size="sm" disabled>
                    Sign in with X to claim yours
                  </Button>
                )}
              </div>
              {searching && <p className="mt-2 text-xs text-white/50">Looking up that handle…</p>}
            </div>
          )}
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onFilter(item.id)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  filter === item.id ? "border-cyan-200/70 bg-cyan-200/15 text-cyan-50" : "border-white/10 bg-black/30 text-white/75"
                }`}
              >
                {item.label}
                <span className="ml-1.5 text-white/50">{counts[item.id]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="glass pointer-events-auto hidden items-center justify-between gap-3 px-4 py-3 sm:flex lg:min-w-40">
          <div>
            <div className="text-xs uppercase tracking-[0.16em] text-white/45">Residents</div>
            <div className="font-display text-2xl leading-none">{status === "loading" ? "—" : population}</div>
          </div>
          <Users className="size-5 text-cyan-200" />
        </div>
      </header>

      <div className="flex-1" />

      {status === "loading" && (
        <div className="glass pointer-events-auto mx-auto px-4 py-2 text-sm text-white/80">Raising the skyline…</div>
      )}

      {status === "error" && (
        <div className="glass pointer-events-auto mx-auto max-w-md p-4 text-center">
          <p className="text-sm text-white/80">{errorMessage || "The city couldn't be reached."}</p>
          <Button className="mt-3" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}

      {status === "ready" && population === 0 && (
        <div className="glass pointer-events-none mx-auto max-w-md p-4 text-center">
          <p className="font-display text-xl">The map is clear</p>
          <p className="mt-1 text-sm text-white/70">Claim the first lot and the skyline starts with you.</p>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {account ? (
            <Button variant="outline" onClick={onSignOut}>
              Sign out
            </Button>
          ) : authMode === "x" ? (
            <Button size="lg" asChild>
              <a href="/api/auth/x/start">Sign in with X</a>
            </Button>
          ) : authMode === "dev" ? (
            <Button size="lg" onClick={() => onJoinOpen(true)}>
              Join City
            </Button>
          ) : (
            <Button size="lg" disabled className="h-auto max-w-56 whitespace-normal px-4 py-2 text-center text-sm leading-snug">
              Sign in with X opens soon
            </Button>
          )}
          {myHandle?.ok && residents.some((resident) => resident.handle === myHandle.handle) && (
            <Button variant="outline" onClick={() => onSelect(myHandle.handle, true)}>
              <LocateFixed className="size-4" />
              My house
            </Button>
          )}
          <Button variant="ghost" className="hidden sm:inline-flex" onClick={onFrameCity}>
            Recenter
          </Button>
          <p className="hidden text-xs text-white/45 md:block">Drag to orbit · Scroll to zoom · Click a house</p>
        </div>

        {selected && (
          <aside className="glass pointer-events-auto max-h-[46dvh] w-full overflow-auto p-4 sm:max-h-none sm:w-80">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                {selected.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={selected.avatar} alt="" referrerPolicy="no-referrer" className="size-11 shrink-0 rounded-full bg-white/10" />
                ) : null}
                <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="font-display text-2xl leading-none">@{selected.display}</div>
                  {isYou(selected.handle) && (
                    <span className="rounded-full bg-cyan-200/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-cyan-100">
                      You
                    </span>
                  )}
                </div>
                {selected.name && <p className="mt-1 truncate text-sm text-white/70">{selected.name}</p>}
                <div className="mt-2 flex items-center gap-2 text-sm text-white/75">
                  <span className={`size-2 rounded-full ${TIER_DOT[tierForIndex(selected.index, thresholds)]}`} />
                  {tierLabel(tierForIndex(selected.index, thresholds))}
                  <span className="text-white/35">·</span>
                  Lot {selected.index}
                </div>
                </div>
              </div>
              <button type="button" className="text-xs text-white/50 hover:text-white" onClick={() => onSelect(null, false)}>
                Close
              </button>
            </div>
            <p className="mt-3 text-xs text-white/55">
              {sourceLabel(selected.source)}
              {selected.joinedAt ? ` · ${formatJoined(selected.joinedAt)}` : ""}
            </p>
            {isYou(selected.handle) && <p className="mt-2 text-sm text-cyan-100">This is your house.</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => share(selected.display, "x")}>
                <Share2 className="size-3.5" />
                {isYou(selected.handle) ? "Share my house" : "Share on X"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => share(selected.display, "copy")}>
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copied ? "Copied" : "Copy link"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onSelect(selected.handle, true)}>
                <MapPin className="size-3.5" />
                Fly here
              </Button>
            </div>
            {houseExtras}
          </aside>
        )}
      </div>
      {!selected && (
        <p className="pointer-events-none text-center text-[11px] text-white/40 sm:hidden">Drag to look · Pinch to zoom · Tap a house</p>
      )}

      {toast && (
        <div role="status" className="glass pointer-events-none fixed bottom-6 left-1/2 z-20 -translate-x-1/2 px-4 py-2 text-sm">
          {toast}
        </div>
      )}

      <Dialog
        open={joinOpen}
        onOpenChange={(open) => {
          onJoinOpen(open);
          if (!open) setJoinError(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Join City</DialogTitle>
          <DialogDescription>
            Local testing only. This path does not check the X account. Production asks people to sign in with X, and the house is built from that account.
          </DialogDescription>
          <form
            className="mt-4 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submitJoin();
            }}
          >
            <label className="block text-sm text-white/80" htmlFor="handle">
              X handle
            </label>
            <input
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={trap}
              onChange={(event) => setTrap(event.target.value)}
              className="absolute -left-[9999px] h-0 w-0 opacity-0"
            />
            <Input
              id="handle"
              value={joinValue}
              onChange={(event) => {
                setJoinValue(event.target.value);
                setJoinError(null);
              }}
              placeholder="@yourname"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={32}
              autoFocus
            />
            <p className="text-xs text-white/50">
              {preview.ok ? `Your house will be @${preview.display}.` : "Letters, numbers, or underscores. 15 characters max."}
            </p>
            {joinError && <p className="text-sm text-rose-300">{joinError}</p>}
            <Button type="submit" className="w-full" disabled={joining}>
              {joining ? "Claiming your lot…" : "Claim my lot"}
            </Button>
            <p className="text-xs leading-relaxed text-white/45">
              Dev fallback. A taken name flies you to that house instead of claiming it.
            </p>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
