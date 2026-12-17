import { describe, expect, it } from "vitest";
import { buildingSpec } from "./building";

describe("deterministic houses", () => {
  it("renders the same handle identically, including @ and case", () => {
    expect(buildingSpec("@Ada", "downtown")).toEqual(buildingSpec("ada", "downtown"));
    expect(buildingSpec("ADA", "midtown")).toEqual(buildingSpec("ada", "midtown"));
  });

  it("gives different handles different buildings", () => {
    expect(buildingSpec("ada", "downtown")).not.toEqual(buildingSpec("bob", "downtown"));
    expect(buildingSpec("x:42", "downtown")).toEqual(buildingSpec("x:42", "downtown"));
    expect(buildingSpec("x:42", "downtown")).not.toEqual(buildingSpec("42", "downtown"));
  });

  it("builds spires downtown, blocks midtown, and low villas in the suburbs", () => {
    const downtown = buildingSpec("maple", "downtown");
    const midtown = buildingSpec("maple", "midtown");
    const suburbs = buildingSpec("maple", "suburbs");

    expect(downtown.height).toBeGreaterThan(16);
    expect(downtown.roofHeight).toBeGreaterThan(5);
    expect(downtown.roofScale).toBeLessThan(0.6);
    expect(downtown.hasTree).toBe(false);

    expect(midtown.height).toBeGreaterThan(6);
    expect(midtown.height).toBeLessThan(downtown.height);
    expect(midtown.roofHeight).toBeLessThan(2);

    expect(suburbs.height).toBeLessThan(5.2);
    expect(suburbs.roofScale).toBeGreaterThan(1);
    expect(suburbs.hasTree || suburbs.hasPool).toBe(true);
    expect(suburbs.hasAntenna).toBe(false);
  });

  it("stays inside a lot", () => {
    for (const handle of ["a", "pixel", "juniper_9", "zzzzzzzzzzzzzzz"]) {
      for (const tier of ["downtown", "midtown", "suburbs"] as const) {
        const spec = buildingSpec(handle, tier);
        expect(spec.width).toBeLessThan(12);
        expect(spec.depth).toBeLessThan(12);
        expect(spec.columns).toBeGreaterThan(0);
        expect(spec.floors).toBeGreaterThan(1);
        expect(spec.wall.startsWith("#")).toBe(true);
        expect(spec.window.startsWith("#")).toBe(true);
      }
    }
  });
});
