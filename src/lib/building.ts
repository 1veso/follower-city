import { tierForIndex, type Tier } from "./city";
import { normalizeHandle } from "./handles";
import type { Thresholds } from "./types";

const DOWNTOWN_WALLS = ["#1b2a4a", "#243656", "#162033", "#2c261c", "#1a2e36", "#2a1f38"];
const DOWNTOWN_WINDOWS = ["#7ee7ff", "#ffd36e", "#ff5ad1", "#d7f7ff", "#fff1c2"];
const MID_WALLS = ["#3d465c", "#4d433a", "#334154", "#3c3a49", "#2f3a36", "#4a3b45"];
const MID_WINDOWS = ["#ffb86b", "#f2e3b3", "#9ad7ff", "#ffd1e8", "#ffe08a"];
const SUB_WALLS = ["#f3eadb", "#e7d3c0", "#f7f3ea", "#dccab4", "#e6f0e4", "#efe2d6"];
const SUB_WINDOWS = ["#ffb15a", "#ffe1a8", "#ffd0a6", "#fff4d2", "#c8f0ff"];
const SUB_ROOFS = ["#8d3b3b", "#314b3d", "#3c4d68", "#6d4524", "#5c3a4a", "#3e4a55"];

export type BuildingSpec = {
  tier: Tier;
  width: number;
  depth: number;
  height: number;
  floors: number;
  columns: number;
  wall: string;
  window: string;
  roof: string;
  roofHeight: number;
  /** Horizontal scale of the roof relative to the footprint. */
  roofScale: number;
  hasAntenna: boolean;
  antennaHeight: number;
  hasTree: boolean;
  hasPool: boolean;
  treeHeight: number;
  yaw: number;
  /** Window-shader threshold. Lower means more lit windows. */
  lit: number;
  seed: number;
  /** Small exact float derived from the seed for the window shader. */
  shaderSeed: number;
};

export function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, values: readonly T[]): T {
  return values[Math.floor(rand() * values.length)]!;
}

/**
 * Value the house is hashed from. Pass `resident.seed`, not the live username.
 * Existing rows keep seed equal to the normalized handle, so they look the same as before.
 * A seed of `x:<id>` is not a valid handle; the hash then uses that string as-is.
 */
export function houseSeed(resident: { handle: string; seed?: string | null }): string {
  const seed = resident.seed?.trim();
  return seed ? seed : resident.handle;
}

/**
 * Deterministic house for a seed inside a district.
 * The same seed always produces the same colors, height, and props.
 * District (spire, block, villa) comes from the lot, which comes from join order.
 */
export function buildingSpec(handle: string, tier: Tier): BuildingSpec {
  const parsed = normalizeHandle(handle);
  const key = parsed.ok ? parsed.handle : handle.trim().toLowerCase();
  const seed = hashString(`${key}:${tier}`);
  const rand = mulberry32(seed);
  const yaw = (Math.floor(rand() * 4) * Math.PI) / 2;
  const shaderSeed = (seed % 997) + 0.17;

  if (tier === "downtown") {
    const width = 3.1 + rand() * 2.1;
    const depth = 3.1 + rand() * 2.1;
    const height = 18 + rand() * 28;
    return {
      tier,
      width,
      depth,
      height,
      floors: Math.max(8, Math.round(height / 2.3)),
      columns: 2 + Math.floor(rand() * 2),
      wall: pick(rand, DOWNTOWN_WALLS),
      window: pick(rand, DOWNTOWN_WINDOWS),
      roof: pick(rand, ["#d5e4ff", "#f4f7ff", "#c9d7ee"]),
      roofHeight: 6 + rand() * 12,
      roofScale: 0.22 + rand() * 0.22,
      hasAntenna: rand() > 0.28,
      antennaHeight: 1.8 + rand() * 2.4,
      hasTree: false,
      hasPool: false,
      treeHeight: 0,
      yaw,
      lit: 0.18 + rand() * 0.28,
      seed,
      shaderSeed,
    };
  }

  if (tier === "midtown") {
    const width = 5.2 + rand() * 2.8;
    const depth = 5.2 + rand() * 2.8;
    const height = 6.5 + rand() * 10.5;
    return {
      tier,
      width,
      depth,
      height,
      floors: Math.max(3, Math.round(height / 2.5)),
      columns: 3 + Math.floor(rand() * 3),
      wall: pick(rand, MID_WALLS),
      window: pick(rand, MID_WINDOWS),
      roof: pick(rand, ["#232733", "#1b1e27", "#2a303c"]),
      roofHeight: 0.7 + rand() * 0.7,
      roofScale: 0.52 + rand() * 0.12,
      hasAntenna: rand() > 0.5,
      antennaHeight: 1.2 + rand() * 1.6,
      hasTree: false,
      hasPool: false,
      treeHeight: 0,
      yaw,
      lit: 0.32 + rand() * 0.3,
      seed,
      shaderSeed,
    };
  }

  const width = 6.8 + rand() * 2.4;
  const depth = 5.8 + rand() * 2.2;
  const height = 2.5 + rand() * 2.2;
  const hasPool = rand() > 0.45;
  return {
    tier: "suburbs",
    width,
    depth,
    height,
    floors: Math.max(2, Math.round(height / 1.5)),
    columns: 3 + Math.floor(rand() * 2),
    wall: pick(rand, SUB_WALLS),
    window: pick(rand, SUB_WINDOWS),
    roof: pick(rand, SUB_ROOFS),
    roofHeight: 1.5 + rand() * 1.3,
    roofScale: 1.08 + rand() * 0.08,
    hasAntenna: false,
    antennaHeight: 0,
    hasTree: !hasPool || rand() > 0.35,
    hasPool,
    treeHeight: 1.8 + rand() * 1.6,
    yaw,
    lit: 0.48 + rand() * 0.28,
    seed,
    shaderSeed,
  };
}

export function buildingForResident(handle: string, index: number, thresholds: Thresholds): BuildingSpec {
  return buildingSpec(handle, tierForIndex(index, thresholds));
}
