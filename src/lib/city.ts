import type { Thresholds } from "./types";

/** World-unit gap between spiral lots. Buildings are generated to fit inside it. */
export const LOT_SPACING = 16;

export const DEFAULT_THRESHOLDS: Thresholds = {
  downtownMaxIndex: 24,
  midtownMaxIndex: 120,
};

export type Tier = "downtown" | "midtown" | "suburbs";
export type TierFilter = "all" | Tier;

export function tierForIndex(index: number, thresholds: Thresholds): Tier {
  const downtown = Math.max(0, Math.floor(thresholds.downtownMaxIndex));
  const midtown = Math.max(downtown, Math.floor(thresholds.midtownMaxIndex));
  if (index <= downtown) return "downtown";
  if (index <= midtown) return "midtown";
  return "suburbs";
}

export function tierLabel(tier: Tier): string {
  if (tier === "downtown") return "Downtown";
  if (tier === "midtown") return "Midtown";
  return "Suburbs";
}

/**
 * Continuous square spiral. Index 0 is the origin.
 * A completed Chebyshev ring r ends at index (2r+1)^2 - 1, so the city
 * grows outward in full squares and the grid has no fixed edge.
 */
export function spiralCoord(index: number): { x: number; z: number; ring: number } {
  if (!Number.isInteger(index) || index < 0) {
    throw new Error("Lot index must be a non-negative integer");
  }
  if (index === 0) return { x: 0, z: 0, ring: 0 };

  let x = 0;
  let z = 0;
  let dx = 1;
  let dz = 0;
  let leg = 1;
  let cursor = 0;

  while (cursor < index) {
    for (let turn = 0; turn < 2 && cursor < index; turn++) {
      for (let step = 0; step < leg && cursor < index; step++) {
        x += dx;
        z += dz;
        cursor += 1;
      }
      const nextDx = -dz;
      const nextDz = dx;
      dx = nextDx;
      dz = nextDz;
    }
    leg += 1;
  }

  return { x, z, ring: Math.max(Math.abs(x), Math.abs(z)) };
}

export function lotWorldPosition(index: number): { x: number; z: number; ring: number } {
  const coord = spiralCoord(index);
  return {
    x: coord.x * LOT_SPACING,
    z: coord.z * LOT_SPACING,
    ring: coord.ring,
  };
}

/** Last index of a filled square ring. Useful when tuning district thresholds. */
export function squareEndIndex(ring: number): number {
  if (!Number.isInteger(ring) || ring < 0) throw new Error("Ring must be a non-negative integer");
  return (2 * ring + 1) ** 2 - 1;
}
