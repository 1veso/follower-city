import { describe, expect, it } from "vitest";
import { normalizeHandle } from "./handles";

describe("handle normalization", () => {
  it("strips a leading @ and preserves display casing", () => {
    expect(normalizeHandle("  @Ada_Lovelace ")).toEqual({
      ok: true,
      handle: "ada_lovelace",
      display: "Ada_Lovelace",
    });
  });

  it("treats casing as the same resident", () => {
    const a = normalizeHandle("Pixel");
    const b = normalizeHandle("@PIXEL");
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.handle).toBe(b.handle);
  });

  it("accepts letters, numbers, and underscores up to 15", () => {
    expect(normalizeHandle("a").ok).toBe(true);
    expect(normalizeHandle("_").ok).toBe(true);
    expect(normalizeHandle("abc_123").ok).toBe(true);
    expect(normalizeHandle("123456789012345").ok).toBe(true);
  });

  it("rejects empty, long, spaced, and punctuated handles", () => {
    for (const bad of ["", "   ", "@", "@@ada", "has space", "ada.lov", "ada-lov", "hello!", "1234567890123456", "üser", "<script>", "ada\nlov"]) {
      const result = normalizeHandle(bad);
      expect(result.ok).toBe(false);
    }
  });

  it("rejects non-strings", () => {
    expect(normalizeHandle(null).ok).toBe(false);
    expect(normalizeHandle(12).ok).toBe(false);
    expect(normalizeHandle({ handle: "ada" }).ok).toBe(false);
  });
});
