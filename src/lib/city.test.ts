import { describe, expect, it } from "vitest";
import {
  DEFAULT_THRESHOLDS,
  lotWorldPosition,
  spiralCoord,
  squareEndIndex,
  tierForIndex,
  LOT_SPACING,
} from "./city";

describe("spiral lot allocation", () => {
  it("puts the first resident at the origin", () => {
    expect(spiralCoord(0)).toEqual({ x: 0, z: 0, ring: 0 });
    expect(lotWorldPosition(0)).toEqual({ x: 0, z: 0, ring: 0 });
  });

  it("walks to a neighboring lot on every join", () => {
    for (let index = 1; index < 400; index++) {
      const previous = spiralCoord(index - 1);
      const current = spiralCoord(index);
      const steps = Math.abs(current.x - previous.x) + Math.abs(current.z - previous.z);
      expect(steps).toBe(1);
    }
  });

  it("never gives two residents the same coordinate", () => {
    const seen = new Set<string>();
    for (let index = 0; index < 800; index++) {
      const coord = spiralCoord(index);
      const key = `${coord.x},${coord.z}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it("fills each square ring before starting the next", () => {
    for (const ring of [1, 2, 3, 4, 5, 8, 12]) {
      const start = squareEndIndex(ring - 1) + 1;
      const end = squareEndIndex(ring);
      expect(spiralCoord(start).ring).toBe(ring);
      expect(spiralCoord(end).ring).toBe(ring);
      expect(spiralCoord(end + 1).ring).toBe(ring + 1);
      for (let index = start; index <= end; index += Math.max(1, Math.floor((end - start) / 6))) {
        expect(spiralCoord(index).ring).toBe(ring);
      }
    }
  });

  it("scales world position by the lot spacing", () => {
    const coord = spiralCoord(1);
    const world = lotWorldPosition(1);
    expect(world.x).toBe(coord.x * LOT_SPACING);
    expect(world.z).toBe(coord.z * LOT_SPACING);
  });
});

describe("district thresholds", () => {
  it("uses a small downtown and a larger midtown by default", () => {
    expect(DEFAULT_THRESHOLDS).toEqual({ downtownMaxIndex: 24, midtownMaxIndex: 120 });
    expect(tierForIndex(0, DEFAULT_THRESHOLDS)).toBe("downtown");
    expect(tierForIndex(24, DEFAULT_THRESHOLDS)).toBe("downtown");
    expect(tierForIndex(25, DEFAULT_THRESHOLDS)).toBe("midtown");
    expect(tierForIndex(120, DEFAULT_THRESHOLDS)).toBe("midtown");
    expect(tierForIndex(121, DEFAULT_THRESHOLDS)).toBe("suburbs");
    expect(spiralCoord(24).ring).toBe(2);
    expect(spiralCoord(25).ring).toBe(3);
    expect(spiralCoord(120).ring).toBe(5);
    expect(spiralCoord(121).ring).toBe(6);
  });

  it("keeps midtown from ending before downtown", () => {
    const thresholds = { downtownMaxIndex: 10, midtownMaxIndex: 3 };
    expect(tierForIndex(10, thresholds)).toBe("downtown");
    expect(tierForIndex(11, thresholds)).toBe("suburbs");
  });

  it("honors custom thresholds", () => {
    const thresholds = { downtownMaxIndex: 8, midtownMaxIndex: 48 };
    expect(tierForIndex(8, thresholds)).toBe("downtown");
    expect(tierForIndex(9, thresholds)).toBe("midtown");
    expect(tierForIndex(48, thresholds)).toBe("midtown");
    expect(tierForIndex(49, thresholds)).toBe("suburbs");
  });
});
