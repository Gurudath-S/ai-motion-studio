import { describe, expect, it } from "vitest";
import { PRODUCTION_TIMELINE, VIDEO } from "../src/config/video.config";
import { animationProgress, Timeline } from "../src/engine/Timeline";

describe("production timeline", () => {
  const timeline = new Timeline(
    VIDEO.fps,
    VIDEO.durationSeconds,
    PRODUCTION_TIMELINE,
  );

  it("contains exactly 53 seconds and every frame belongs to one interval", () => {
    expect(timeline.fps).toBe(60);
    expect(timeline.durationSeconds).toBe(53);
    expect(timeline.totalFrames).toBe(3180);
    expect(timeline.scenes).toHaveLength(7);
    for (const [index, scene] of timeline.scenes.entries()) {
      expect(scene.startFrame).toBe(timeline.scenes[index - 1]?.endFrame ?? 0);
      expect(timeline.sceneAt(scene.startFrame).id).toBe(scene.id);
      expect(timeline.sceneAt(scene.endFrame - 1).id).toBe(scene.id);
      const last = timeline.context(scene.endFrame - 1);
      expect(last.localFrame).toBe(scene.endFrame - scene.startFrame - 1);
      expect(last.sceneProgress).toBe(1);
      expect(last.elapsedProgress).toBeLessThan(1);
    }
    expect(timeline.scenes.at(-1)?.endFrame).toBe(3180);
    expect(timeline.frameToTime(3179)).toBe(3179 / 60);
  });

  it("round-trips exact frame timestamps and floors in-between timestamps", () => {
    for (let frame = 0; frame < timeline.totalFrames; frame++) {
      expect(timeline.timeToFrame(timeline.frameToTime(frame))).toBe(frame);
    }
    expect(timeline.timeToFrame(1.02)).toBe(61);
    expect(() => timeline.timeToFrame(53)).toThrow(RangeError);
  });

  it.each([-1, 3180, 1.3, Infinity, NaN])(
    "rejects invalid frame %s",
    (frame) => {
      expect(() => timeline.sceneAt(frame)).toThrow(RangeError);
    },
  );

  it("detects gaps, overlaps, invalid boundaries, duplicates and incorrect duration", () => {
    const a = { id: "a", startFrame: 0, endFrame: 30 };
    const b = { id: "b", startFrame: 30, endFrame: 60 };
    expect(() => new Timeline(60, 1, [a, { ...b, startFrame: 29 }])).toThrow(
      /Overlapping/,
    );
    expect(() => new Timeline(60, 1, [a, { ...b, startFrame: 31 }])).toThrow(
      /Missing/,
    );
    expect(() => new Timeline(60, 1, [a, { ...b, startFrame: 30.1 }])).toThrow(
      /boundaries/,
    );
    expect(() => new Timeline(60, 1, [{ ...a, startFrame: -1 }])).toThrow(
      /boundaries/,
    );
    expect(() => new Timeline(60, 1, [a, { ...b, endFrame: 22 }])).toThrow(
      /boundaries/,
    );
    expect(() => new Timeline(60, 1, [a, { ...b, id: "a" }])).toThrow(
      /duplicate/,
    );
    expect(() => new Timeline(60, 1, [a])).toThrow(/expected 60/);
    expect(() => new Timeline(60, -1, [a])).toThrow(/positive/);
  });

  it("defines a single included frame as already at its final value", () => {
    expect(animationProgress(8, 9, 10)).toBe(0);
    expect(animationProgress(9, 9, 10)).toBe(1);
    expect(animationProgress(10, 9, 10)).toBe(1);
    expect(() => animationProgress(9, 9, 9)).toThrow(RangeError);
  });
});
