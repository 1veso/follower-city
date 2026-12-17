import { describe, expect, it } from "vitest";
import { displayAvatar, safeAvatar } from "./x-profile";

describe("safeAvatar", () => {
  it("keeps X image hosts and drops everything else", () => {
    expect(safeAvatar("https://pbs.twimg.com/profile_images/1/a_normal.jpg")).toBe("https://pbs.twimg.com/profile_images/1/a_normal.jpg");
    expect(safeAvatar("http://pbs.twimg.com/profile_images/1/a.jpg")).toBeNull();
    expect(safeAvatar("https://evil.example/a.jpg")).toBeNull();
    expect(displayAvatar("https://pbs.twimg.com/profile_images/1/a_normal.jpg")).toBe(
      "https://pbs.twimg.com/profile_images/1/a_400x400.jpg",
    );
  });
});
