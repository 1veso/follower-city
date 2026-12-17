"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { CityHandle } from "@/components/city-canvas";
import { ConsentBanner } from "@/components/consent-banner";
import { Hud } from "@/components/hud";
import { SponsorCard } from "@/components/sponsor-card";
import { UpgradePanel } from "@/components/upgrade-panel";
import type { LivePlacement } from "@/lib/ads";
import type { UpgradeId } from "@/lib/billing";
import { DEFAULT_THRESHOLDS, tierForIndex, tierLabel, type TierFilter } from "@/lib/city";
import { normalizeHandle } from "@/lib/handles";
import { posesFor, type Pose } from "@/lib/pose";
import type { CityAccount, ResidentDTO, ResidentsResponse, Thresholds } from "@/lib/types";
import { visitorId } from "@/lib/visitor";

const CityCanvas = dynamic(() => import("@/components/city-canvas").then((mod) => mod.CityCanvas), { ssr: false });

const ME_KEY = "follower-city:me";

function samePerson(a: ResidentDTO, b: ResidentDTO): boolean {
  return a.handle === b.handle && a.display === b.display && a.name === b.name && a.avatar === b.avatar && a.seed === b.seed;
}

function mergeResidents(current: ResidentDTO[], incoming: ResidentDTO[]): ResidentDTO[] {
  if (incoming.length === 0) return current;
  const map = new Map(current.map((resident) => [resident.index, resident]));
  let changed = false;
  for (const resident of incoming) {
    const prev = map.get(resident.index);
    if (!prev || !samePerson(prev, resident)) {
      map.set(resident.index, resident);
      changed = true;
    }
  }
  if (!changed) return current;
  return [...map.values()].sort((a, b) => a.index - b.index);
}

export function CityApp({ initialHandle }: { initialHandle?: string }) {
  const cityRef = useRef<CityHandle>(null);
  const [residents, setResidents] = useState<ResidentDTO[]>([]);
  const [thresholds, setThresholds] = useState<Thresholds>(DEFAULT_THRESHOLDS);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<TierFilter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [absentHandle, setAbsentHandle] = useState<string | null>(null);
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  const [account, setAccount] = useState<CityAccount | null>(null);
  const [authMode, setAuthMode] = useState<"x" | "dev" | "closed">("closed");
  const [toast, setToast] = useState<string | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);
  const [loadId, setLoadId] = useState(0);
  const [live, setLive] = useState<LivePlacement[]>([]);
  const [owned, setOwned] = useState<Record<string, string[]>>({});
  const [catalog, setCatalog] = useState<{ id: UpgradeId; name: string; detail: string; priceCents: number }[]>([]);
  const [billingOn, setBillingOn] = useState(false);
  const [sponsor, setSponsor] = useState<Pose | null>(null);
  const [consentTick, setConsentTick] = useState(0);
  const didInitial = useRef(false);
  const trackedClick = useRef<string | null>(null);

  useEffect(() => {
    try {
      setMe(localStorage.getItem(ME_KEY));
    } catch {
      /* private mode */
    }
    const params = new URLSearchParams(window.location.search);
    const auth = params.get("auth");
    const messages: Record<string, string> = {
      soon: "Sign in with X opens soon.",
      denied: "X sign-in was cancelled.",
      state: "That sign-in expired. Try again.",
      taken: "That handle is already someone else's house.",
      rate: "Too many sign-in attempts from here. Wait a little and try again.",
      x: "X didn't confirm the account. Try again.",
    };
    if (auth && messages[auth]) {
      setToast(messages[auth]);
      params.delete("auth");
      const next = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${next ? `?${next}` : ""}`);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { configured?: boolean; devJoin?: boolean; user?: CityAccount | null } | null) => {
        if (cancelled || !body) return;
        setAuthMode(body.configured ? "x" : body.devJoin ? "dev" : "closed");
        setAccount(body.user ?? null);
        if (body.user) setMe(body.user.display);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [loadId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    cityRef.current?.setData(residents, thresholds);
  }, [residents, thresholds, sceneReady]);

  useEffect(() => {
    cityRef.current?.setFilter(filter);
  }, [filter, sceneReady]);

  useEffect(() => {
    if (!sceneReady) return;
    cityRef.current?.setHome(account?.handle ?? null);
  }, [account, sceneReady, residents]);

  useEffect(() => {
    if (!sceneReady || !pendingFocus) return;
    const ok = cityRef.current?.focus(pendingFocus) ?? false;
    if (ok) {
      setPendingFocus(null);
      setSelected(pendingFocus);
    }
  }, [sceneReady, pendingFocus, residents]);

  useEffect(() => {
    let cancelled = false;
    async function loadCommerce() {
      try {
        const [sponsorRes, upgradeRes, billingRes] = await Promise.all([
          fetch("/api/sponsors", { cache: "no-store" }),
          fetch("/api/upgrades", { cache: "no-store" }),
          fetch("/api/billing", { cache: "no-store" }),
        ]);
        if (cancelled) return;
        if (sponsorRes.ok) {
          const body = (await sponsorRes.json()) as { placements: Array<Record<string, string | null>> };
          setLive(
            (body.placements ?? []).map((row) => ({
              slot: {
                id: String(row.slotId),
                type: row.type as LivePlacement["slot"]["type"],
                tier: row.tier as LivePlacement["slot"]["tier"],
                name: String(row.slotId),
                weeklyPriceCents: 0,
                cpmCents: 0,
                active: true,
              },
              campaign: {
                id: String(row.campaignId),
                slotId: String(row.slotId),
                advertiser: String(row.advertiser),
                headline: String(row.headline),
                imageUrl: row.imageUrl,
                clickUrl: String(row.clickUrl),
                discountCode: row.discountCode,
                zoneLabel: row.zoneLabel,
                bookedCents: 0,
                startsAt: new Date(0).toISOString(),
                endsAt: null,
                active: true,
              },
            })),
          );
        }
        if (upgradeRes.ok) {
          const body = (await upgradeRes.json()) as { owned?: Record<string, string[]> };
          setOwned(body.owned ?? {});
        }
        if (billingRes.ok) {
          const body = (await billingRes.json()) as { enabled?: boolean; catalog?: { id: UpgradeId; name: string; detail: string; priceCents: number }[] };
          setBillingOn(body.enabled === true);
          setCatalog(body.catalog ?? []);
        }
      } catch {
        /* ads and billing are optional */
      }
    }
    void loadCommerce();
    const timer = window.setInterval(() => void loadCommerce(), 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loadId]);

  useEffect(() => {
    if (!sceneReady) return;
    const poses = posesFor(live, residents, thresholds);
    cityRef.current?.setCommerce({
      poses,
      upgrades: owned,
      onSponsor: (pose) => {
        setSelected(null);
        cityRef.current?.highlight(null);
        setSponsor(pose);
        if (pose.kind !== "card") cityRef.current?.focusSlot(pose.slotId);
        if (trackedClick.current !== pose.slotId) {
          trackedClick.current = pose.slotId;
          void fetch("/api/analytics/event", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ type: "click", slotId: pose.slotId, campaignId: pose.campaignId, visitorId: visitorId() }),
          });
        }
      },
      onImpression: (slotId, campaignId) => {
        void fetch("/api/analytics/event", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "impression", slotId, campaignId, visitorId: visitorId() }),
        });
      },
    });
  }, [sceneReady, live, residents, thresholds, owned]);

  useEffect(() => {
    const share = Boolean(initialHandle);
    const started = performance.now();
    const send = (durationMs?: number) => {
      const body = JSON.stringify({ visitorId: visitorId(), share, durationMs });
      if (durationMs != null && navigator.sendBeacon) {
        navigator.sendBeacon("/api/analytics/session", new Blob([body], { type: "application/json" }));
        return;
      }
      void fetch("/api/analytics/session", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true });
    };
    send();
    const onHide = () => {
      if (document.visibilityState === "hidden") send(performance.now() - started);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [initialHandle, consentTick]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let ticks = 0;
    const residentsRef = { current: [] as ResidentDTO[] };

    async function fetchPage(after: number): Promise<ResidentsResponse> {
      const response = await fetch(`/api/residents?after=${after}`, { cache: "no-store" });
      if (!response.ok) throw new Error("The city couldn't be reached.");
      return (await response.json()) as ResidentsResponse;
    }

    async function loadAll() {
      let after = -1;
      let acc: ResidentDTO[] = [];
      let page = 0;
      let last: ResidentsResponse | null = null;
      while (page < 100) {
        const data = await fetchPage(after);
        last = data;
        acc = mergeResidents(acc, data.residents);
        if (data.residents.length < data.limit) break;
        after = data.residents[data.residents.length - 1]?.index ?? after;
        page += 1;
      }
      if (cancelled || !last) return;
      residentsRef.current = acc;
      setResidents(acc);
      setThresholds(last.thresholds);
      setTotal(last.total);
      setStatus("ready");
      setErrorMessage(null);
    }

    async function poll() {
      try {
        ticks += 1;
        if (ticks % 15 === 0) {
          await loadAll();
          return;
        }
        const after = residentsRef.current.reduce((max, resident) => Math.max(max, resident.index), -1);
        const data = await fetchPage(after);
        if (cancelled) return;
        setThresholds(data.thresholds);
        setTotal(data.total);
        if (data.residents.length > 0) {
          setResidents((current) => {
            const next = mergeResidents(current, data.residents);
            residentsRef.current = next;
            return next;
          });
        }
      } catch {
        if (!cancelled) {
          setStatus((current) => (current === "loading" ? "error" : current));
          setErrorMessage((current) => current ?? "The city couldn't be reached.");
        }
      } finally {
        if (!cancelled) schedule();
      }
    }

    function schedule() {
      timer = window.setTimeout(() => {
        if (document.visibilityState === "hidden") {
          schedule();
          return;
        }
        void poll();
      }, 4000);
    }

    loadAll()
      .then(() => {
        if (!cancelled) schedule();
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
          setErrorMessage("The city couldn't be reached.");
        }
      });

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [loadId]);

  useEffect(() => {
    if (!sceneReady || status !== "ready" || !initialHandle || didInitial.current) return;
    const parsed = normalizeHandle(initialHandle);
    if (!parsed.ok) {
      didInitial.current = true;
      setToast("That house link doesn't look right.");
      return;
    }
    const found = residents.find((resident) => resident.handle === parsed.handle);
    if (!found) {
      didInitial.current = true;
      setAbsentHandle(parsed.display);
      return;
    }
    const ok = cityRef.current?.focus(found.handle) ?? false;
    if (!ok) return;
    didInitial.current = true;
    setAbsentHandle(null);
    setSelected(found.handle);
  }, [sceneReady, status, initialHandle, residents]);

  function remember(display: string) {
    setMe(display);
    try {
      localStorage.setItem(ME_KEY, display);
    } catch {
      /* ignore */
    }
  }

  function publish(handle: string | null) {
    const resident = residents.find((item) => item.handle === handle);
    const path = resident ? `/@${resident.display}` : "/";
    if (`${window.location.pathname}${window.location.search}` !== path) {
      window.history.replaceState(null, "", path);
    }
  }

  function locate(resident: ResidentDTO) {
    setAbsentHandle(null);
    setResidents((current) => {
      const next = mergeResidents(current, [resident]);
      return next;
    });
    setFilter("all");
    setSelected(resident.handle);
    setPendingFocus(resident.handle);
    window.history.replaceState(null, "", `/@${resident.display}`);
  }

  function select(handle: string | null, fly: boolean) {
    setAbsentHandle(null);
    if (!handle) {
      setSelected(null);
      cityRef.current?.highlight(null);
      publish(null);
      return;
    }
    const resident = residents.find((item) => item.handle === handle);
    if (!resident) return;
    const tier = tierForIndex(resident.index, thresholds);
    if (filter !== "all" && filter !== tier) {
      setFilter("all");
      cityRef.current?.setFilter("all");
    }
    setSelected(handle);
    if (fly) cityRef.current?.focus(handle);
    else cityRef.current?.highlight(handle);
    const path = `/@${resident.display}`;
    if (`${window.location.pathname}${window.location.search}` !== path) {
      window.history.replaceState(null, "", path);
    }
  }

  const upgradeHandle = billingOn && account && selected && account.handle === selected ? selected : null;

  async function signOut() {
    await fetch("/api/auth/signout", { method: "POST" });
    setAccount(null);
    setMe(null);
    try {
      localStorage.removeItem(ME_KEY);
    } catch {
      /* ignore */
    }
    window.location.href = "/";
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#070b14] text-white">
      <CityCanvas
        ref={cityRef}
        onReady={() => setSceneReady(true)}
        onError={(message) => setToast(message)}
        onSelect={(handle) => {
          setSponsor(null);
          select(handle, false);
        }}
      />
      {sponsor && (
        <SponsorCard
          pose={sponsor}
          viewer={account ? { name: account.name, avatar: account.avatar, display: account.display } : null}
          onClose={() => setSponsor(null)}
          onDwell={(ms) => {
            if (ms < 400) return;
            void fetch("/api/analytics/event", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ type: "dwell", slotId: sponsor.slotId, campaignId: sponsor.campaignId, dwellMs: ms, visitorId: visitorId() }),
            });
          }}
        />
      )}
      {live
        .filter((item) => item.slot.type === "modal_card")
        .slice(0, 1)
        .map((item) => (
            <button
            key={item.campaign.id}
            type="button"
            className="glass pointer-events-auto absolute top-36 right-3 z-20 hidden max-w-56 px-3 py-2 text-left sm:block"
            onClick={() => {
              const pose = posesFor([item], residents, thresholds)[0];
              if (!pose) return;
              setSelected(null);
              cityRef.current?.highlight(null);
              setSponsor(pose);
            }}
          >
            <span className="block text-[10px] uppercase tracking-[0.16em] text-cyan-200">Sponsored</span>
            <span className="mt-1 block text-sm">{item.campaign.advertiser}</span>
          </button>
        ))}
      <ConsentBanner onChoice={() => setConsentTick((value) => value + 1)} />
      <Hud
        residents={residents}
        thresholds={thresholds}
        total={total}
        status={status}
        errorMessage={errorMessage}
        filter={filter}
        selectedHandle={selected}
        me={account ? null : me}
        account={account}
        authMode={authMode}
        toast={toast}
        joinOpen={joinOpen}
        onFilter={setFilter}
        onSelect={select}
        onLocate={locate}
        absentHandle={absentHandle}
        onRetry={() => {
          setStatus("loading");
          setErrorMessage(null);
          setLoadId((value) => value + 1);
        }}
        onFrameCity={() => cityRef.current?.frameCity()}
        onJoinOpen={setJoinOpen}
        onToast={setToast}
        onSignOut={() => void signOut()}
        onJoined={(resident, created) => {
          remember(resident.display);
          setResidents((current) => mergeResidents(current, [resident]));
          setTotal((current) => Math.max(current, resident.index + 1));
          setSelected(resident.handle);
          const tier = tierLabel(tierForIndex(resident.index, thresholds));
          setToast(created ? `Lot ${resident.index} is yours, in ${tier}.` : `Welcome back, @${resident.display}. Flying you home.`);
          window.history.replaceState(null, "", `/@${resident.display}`);
          window.requestAnimationFrame(() => cityRef.current?.focus(resident.handle));
        }}
        houseExtras={
          upgradeHandle ? (
            <UpgradePanel
              handle={upgradeHandle}
              display={account?.display ?? upgradeHandle}
              name={account?.name ?? null}
              avatar={account?.avatar ?? null}
              catalog={catalog}
              owned={owned[upgradeHandle] ?? []}
              onToast={setToast}
            />
          ) : null
        }
      />
    </main>
  );
}
