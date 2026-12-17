import { assignBuildings, type LivePlacement } from "./ads";
import { buildingSpec, houseSeed } from "./building";
import { LOT_SPACING, lotWorldPosition, spiralCoord, tierForIndex, type Tier } from "./city";
import type { ResidentDTO, Thresholds } from "./types";

export type Pose = {
  slotId: string;
  campaignId: string;
  kind: "rooftop" | "facade" | "landmark" | "zone" | "card";
  tier: LivePlacement["slot"]["tier"];
  advertiser: string;
  headline: string;
  imageUrl: string | null;
  clickUrl: string;
  discountCode: string | null;
  zoneLabel: string | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  height: number;
};

/** Turn live campaigns into world poses. No campaign means an empty list, so the city is unchanged. */
export function posesFor(placements: LivePlacement[], residents: ResidentDTO[], thresholds: Thresholds): Pose[] {
  const houses = assignBuildings(placements, residents, thresholds);
  const poses: Pose[] = [];
  for (const item of placements) {
    const base = {
      slotId: item.slot.id,
      campaignId: item.campaign.id,
      tier: item.slot.tier,
      advertiser: item.campaign.advertiser,
      headline: item.campaign.headline,
      imageUrl: item.campaign.imageUrl,
      clickUrl: item.campaign.clickUrl,
      discountCode: item.campaign.discountCode,
      zoneLabel: item.campaign.zoneLabel,
    };
    if (item.slot.type === "modal_card") {
      poses.push({ ...base, kind: "card", x: 0, y: 0, z: 0, yaw: 0, width: 0, height: 0 });
      continue;
    }
    if (item.slot.type === "district_zero") {
      poses.push({ ...base, kind: "landmark", x: 11, y: 16, z: -11, yaw: Math.PI * 0.25, width: 8.4, height: 11 });
      continue;
    }
    if (item.slot.type === "zone_naming") {
      const tier = item.slot.tier === "city" ? "downtown" : item.slot.tier;
      const edge = tier === "downtown" ? thresholds.downtownMaxIndex : tier === "midtown" ? thresholds.midtownMaxIndex : thresholds.midtownMaxIndex + 80;
      const ring = spiralCoord(Math.max(0, edge)).ring;
      poses.push({
        ...base,
        kind: "zone",
        x: (ring + 0.45) * LOT_SPACING,
        y: 7,
        z: tier === "suburbs" ? 8 : 0,
        yaw: 0,
        width: 0,
        height: 0,
      });
      continue;
    }
    const resident = houses.get(item.slot.id);
    if (!resident || item.slot.tier === "city") continue;
    const tier = tierForIndex(resident.index, thresholds);
    const spec = buildingSpec(houseSeed(resident), tier as Tier);
    const lot = lotWorldPosition(resident.index);
    const top = 0.16 + spec.height + spec.roofHeight;
    if (item.slot.type === "rooftop_billboard") {
      const height = 3.6;
      const mast = spec.hasAntenna ? spec.antennaHeight + 0.6 : 1.1;
      poses.push({
        ...base,
        kind: "rooftop",
        x: lot.x,
        y: top + mast + height * 0.5,
        z: lot.z,
        yaw: Math.PI / 4,
        width: Math.max(7.2, Math.min(spec.width * 1.7, 10)),
        height,
      });
      continue;
    }
    const outward = spec.depth * 0.5 + 0.12;
    poses.push({
      ...base,
      kind: "facade",
      x: lot.x + Math.sin(spec.yaw) * outward,
      y: 0.16 + spec.height * 0.58,
      z: lot.z + Math.cos(spec.yaw) * outward,
      yaw: spec.yaw,
      width: Math.max(2.4, spec.width * 0.7),
      height: Math.max(1.6, Math.min(4.2, spec.height * 0.22)),
    });
  }
  return poses;
}
