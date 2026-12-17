import { describe, expect, it } from "vitest";
import { noteVisibility, stalled } from "./impressions";

describe("noteVisibility", () => {
  it("does not count a glance shorter than a second", () => {
    const first = noteVisibility(undefined, true, 0);
    expect(first.count).toBe(false);
    const second = noteVisibility(first.next, true, 900);
    expect(second.count).toBe(false);
    expect(second.next.counted).toBe(false);
  });

  it("counts once the view has lasted a second, then stays quiet", () => {
    const started = noteVisibility(undefined, true, 1000);
    const counted = noteVisibility(started.next, true, 2000);
    expect(counted.count).toBe(true);
    const again = noteVisibility(counted.next, true, 5000);
    expect(again.count).toBe(false);
    expect(again.next.counted).toBe(true);
  });

  it("resets the timer when the placement leaves view", () => {
    const started = noteVisibility(undefined, true, 0);
    const away = noteVisibility(started.next, false, 800);
    expect(away.next.since).toBeNull();
    const back = noteVisibility(away.next, true, 900);
    const tooSoon = noteVisibility(back.next, true, 1700);
    expect(tooSoon.count).toBe(false);
    const counted = noteVisibility(back.next, true, 1900);
    expect(counted.count).toBe(true);
  });

  it("treats a long frame gap as a stall", () => {
    expect(stalled(50)).toBe(false);
    expect(stalled(800)).toBe(true);
  });
});
