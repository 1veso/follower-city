import { describe, expect, it } from "vitest";
import { assignBuildings, eligibleCampaigns, livePlacements, rotateCampaign, type AdSlot, type Campaign } from "./ads";
import type { ResidentDTO } from "./types";

function campaign(partial: Partial<Campaign> & Pick<Campaign, "id" | "slotId">): Campaign {
  return {
    advertiser: "Northline",
    headline: "Night routes",
    imageUrl: "https://cdn.example/n.png",
    clickUrl: "https://example.com",
    discountCode: null,
    zoneLabel: null,
    bookedCents: 10000,
    startsAt: "2026-01-01T00:00:00.000Z",
    endsAt: null,
    active: true,
    ...partial,
  };
}

const roof: AdSlot = {
  id: "roof-downtown",
  type: "rooftop_billboard",
  tier: "downtown",
  name: "Downtown rooftop",
  weeklyPriceCents: 450000,
  cpmCents: 1800,
  active: true,
};

function resident(handle: string, index: number): ResidentDTO {
  return { handle, display: handle, index, joinedAt: "2026-01-01T00:00:00.000Z", source: "self", name: null, avatar: null, seed: handle };
}

describe("rotateCampaign", () => {
  const now = Date.parse("2026-06-01T12:00:00.000Z");
  const campaigns = [
    campaign({ id: "b", slotId: "roof-downtown" }),
    campaign({ id: "a", slotId: "roof-downtown" }),
    campaign({ id: "old", slotId: "roof-downtown", endsAt: "2026-05-01T00:00:00.000Z" }),
    campaign({ id: "off", slotId: "roof-downtown", active: false }),
    campaign({ id: "other", slotId: "facade-downtown" }),
  ];

  it("ignores inactive, expired, and other slots, and sorts the rest", () => {
    expect(eligibleCampaigns(campaigns, "roof-downtown", now).map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("rotates in a stable window and wraps", () => {
    const t0 = Date.parse("2026-06-01T00:00:00.000Z");
    expect(rotateCampaign(campaigns, "roof-downtown", t0, 1000)?.id).toBe("a");
    expect(rotateCampaign(campaigns, "roof-downtown", t0 + 1000, 1000)?.id).toBe("b");
    expect(rotateCampaign(campaigns, "roof-downtown", t0 + 2000, 1000)?.id).toBe("a");
  });

  it("returns nothing when the slot has no live campaign", () => {
    expect(rotateCampaign(campaigns, "missing", now)).toBeNull();
    expect(livePlacements([{ ...roof, active: false }], campaigns, now)).toEqual([]);
    expect(livePlacements([roof], [], now)).toEqual([]);
  });
});

describe("assignBuildings", () => {
  const residents = [resident("ada", 0), resident("grace", 1), resident("alan", 40)];
  const thresholds = { downtownMaxIndex: 24, midtownMaxIndex: 120 };
  const downtown = livePlacements(
    [roof, { ...roof, id: "facade-downtown", type: "facade", name: "Facade" }],
    [campaign({ id: "one", slotId: "roof-downtown" }), campaign({ id: "two", slotId: "facade-downtown" })],
    Date.parse("2026-06-01T00:00:00.000Z"),
  );

  it("keeps a slot on the same downtown house and does not double-book a roof", () => {
    const first = assignBuildings(downtown, residents, thresholds);
    const second = assignBuildings(downtown, residents, thresholds);
    expect(first.get("roof-downtown")?.handle).toBe(second.get("roof-downtown")?.handle);
    expect(first.get("facade-downtown")?.handle).toBe(second.get("facade-downtown")?.handle);
    expect(first.get("roof-downtown")?.handle).not.toBe(first.get("facade-downtown")?.handle);
    expect(first.get("roof-downtown")?.index).toBeLessThanOrEqual(24);
  });

  it("skips a district that has no houses yet", () => {
    const mid = livePlacements(
      [{ ...roof, id: "roof-midtown", tier: "midtown" }],
      [campaign({ id: "mid", slotId: "roof-midtown" })],
      Date.parse("2026-06-01T00:00:00.000Z"),
    );
    expect(assignBuildings(mid, [resident("ada", 0)], thresholds).size).toBe(0);
  });
});
