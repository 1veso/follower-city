import { describe, expect, it } from "vitest";
import { grantsFromBackfill, grantsFromIncremental } from "./x-order";

describe("follower grant order", () => {
  it("reverses a newest-first backfill so earlier follows get earlier lots", () => {
    const known = new Set<string>();
    expect(grantsFromBackfill(["newer", "middle", "@Oldest"], known)).toEqual(["Oldest", "middle", "newer"]);
  });

  it("skips handles already in the city and invalid names", () => {
    const known = new Set(["pixel"]);
    expect(grantsFromBackfill(["pixel", "not a name", "nova", "PIXEL"], known)).toEqual(["nova"]);
  });

  it("stops an incremental sync at the first known follower", () => {
    const known = new Set(["known_fan"]);
    expect(grantsFromIncremental(["brand_new", "slightly_older", "known_fan", "not_reached"], known)).toEqual([
      "slightly_older",
      "brand_new",
    ]);
  });
});
