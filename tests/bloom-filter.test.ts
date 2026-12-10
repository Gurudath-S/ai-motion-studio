import { describe, expect, it } from "vitest";
import { GUESTS, makeBits, lookup } from "../src/videos/bloom-filter/filter";
import {
  bloomTimeline,
  bloomActiveCues,
} from "../src/videos/bloom-filter/story";
import { getRenderOptions } from "../scripts/export/config";

describe("Bloom Filter video", () => {
  it("checks the shared bits in the same order when seeking", () => {
    expect(makeBits([])).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(makeBits([GUESTS[0]])).toEqual([0, 1, 0, 0, 1, 0, 0, 0]);
    const bits = makeBits(GUESTS);
    expect(bits).toEqual([0, 1, 1, 0, 1, 0, 1, 0]);
    for (const guest of GUESTS)
      expect(lookup(bits, guest).maybePresent).toBe(true);
    expect(lookup(bits, "Jordan Lee")).toMatchObject({
      maybePresent: false,
      missing: [3],
    });
    expect(lookup(bits, "Alex Lee")).toMatchObject({
      maybePresent: true,
      missing: [],
    });
    expect(GUESTS).not.toContain("Alex Lee");
  });
  it("exports 58 seconds and keeps the original video as the default", () => {
    expect(bloomTimeline.totalFrames).toBe(3480);
    expect(bloomTimeline.scenes.map((scene) => scene.startFrame)).toEqual([
      0, 420, 840, 1260, 1920, 2640,
    ]);
    for (let frame = 0; frame < 3480; frame++)
      expect(bloomActiveCues(frame).length).toBeGreaterThan(0);
    expect(
      getRenderOptions(["--video", "bloom-filter", "--preset", "draft"]).preset
        .totalFrames,
    ).toBe(1740);
    expect(getRenderOptions([]).preset.totalFrames).toBe(3180);
  });
});
