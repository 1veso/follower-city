import { describe, expect, it } from "vitest";
import { aliasRedirectPath, aliasTarget } from "./aliases";

describe("reserved founder spelling", () => {
  it("sends the old handle to the live one and leaves other paths alone", () => {
    expect(aliasTarget("aeternitaxnex")).toEqual({ handle: "aeternitasnex", display: "AeternitasNex" });
    expect(aliasRedirectPath("/@AeternitaxNex")).toBe("/@AeternitasNex");
    expect(aliasRedirectPath("/house/aeternitaxnex")).toBe("/@AeternitasNex");
    expect(aliasRedirectPath("/@AeternitasNex")).toBeNull();
    expect(aliasRedirectPath("/")).toBeNull();
  });
});
