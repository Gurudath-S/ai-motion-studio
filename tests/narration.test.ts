import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import {
  align,
  checkPlan,
  excerpt,
  sourceAt,
  validateWords,
} from "../src/narration/sync.ts";
import { retimeFilter, withTimes } from "../scripts/narration/production.ts";
import { targetsFor } from "../scripts/narration/targets.ts";
import { exportVideo } from "../scripts/export/config.ts";
import { mediaTool } from "../scripts/export/tools.ts";

const words = ["save", "order", "send", "ticket", "send", "ticket"].map(
  (word, i) => ({
    word,
    start: i / 4,
    end: (i + 1) / 4,
  }),
);
const targets = ["save order", "send ticket", "send ticket"].map(
  (phrase, i) => ({
    source: [0, 6, 9][i]!,
    scene: String(i),
    label: phrase,
    phrase,
  }),
);
const example = () => align("demo", 8, 16, 2, targets, words, "local speech");

describe("narration timing", () => {
  it("matches repeated words in order and preserves the exact frame at each cut", () => {
    const plan = example();
    expect(plan.cues.map((cue) => cue.at)).toEqual([0, 4, 8]);
    expect([0.5, 1, 0, 0.5].map((time) => sourceAt(plan, time))).toEqual([
      6, 9, 0, 6,
    ]);
    expect(excerpt(plan, 1)).toBe("send ticket");
    expect(sourceAt(plan, 2)).toBeLessThan(16);
  });

  it("interpolates a missing phrase, flags it, and respects manual corrections", () => {
    const plan = align(
      "demo",
      8,
      16,
      2,
      targets,
      words.filter((_, i) => i < 2 || i > 3),
      "supplied timestamps",
    );
    expect(plan.cues[1]).toMatchObject({ status: "estimated", at: 5 });
    const edited = withTimes(plan, [0, 3, 8]);
    expect(edited.cues[1]!.status).toBe("manual");
    expect(sourceAt(edited, 3 / 8)).toBe(6);
    expect(plan.cues[1]!.at).toBe(5);
    for (const invalid of [
      [1, 3, 8],
      [0, 8, 8],
      [0, 8, 16],
      [0, 0.2, 8],
      [0, 2],
    ])
      expect(() => withTimes(plan, invalid)).toThrow();
  });

  it("flags unexpected spoken directions even when the cue starts match", () => {
    const aside = "slow down and emphasize the next phrase"
      .split(" ")
      .map((word, index) => ({
        word,
        start: 0.3 + index * 0.02,
        end: 0.31 + index * 0.02,
      }));
    const plan = align(
      "demo",
      8,
      16,
      2,
      targets,
      [...words.slice(0, 2), ...aside, ...words.slice(2)],
      "local speech",
    );
    expect(plan.cues[0]).toMatchObject({ status: "review", extraSpeech: true });
    expect(plan.cues[1]!.at).toBe(4);
  });
  it("rejects silent, mismatched and unordered transcripts", () => {
    expect(() => validateWords([], 4)).toThrow();
    expect(() => validateWords([...words].reverse(), 4)).toThrow();
    expect(() => validateWords(words, 0.1)).toThrow();
    expect(() =>
      align(
        "demo",
        8,
        16,
        2,
        targets,
        words.map((word) => ({ ...word, word: "unrelated" })),
        "local speech",
      ),
    ).toThrow();
  });

  it.each(["consistent-hashing", "bloom-filter", "transactional-outbox"])(
    "covers every scene and preserves the authored timing for %s",
    (episode) => {
      const { timeline } = exportVideo(episode);
      const landmarks = targetsFor(episode);
      for (const scene of timeline.scenes)
        expect(landmarks.some((item) => item.source === scene.startFrame)).toBe(
          true,
        );
      const transcript = landmarks.flatMap((item, index) =>
        item.phrase.split(/\s+/).map((word, position) => ({
          word,
          start: index + position / 100,
          end: index + (position + 1) / 100,
        })),
      );
      const plan = align(
        episode,
        timeline.fps,
        timeline.totalFrames,
        landmarks.length,
        landmarks,
        transcript,
        "supplied timestamps",
      );
      checkPlan(plan);
      for (const [index, cue] of plan.cues.entries()) {
        expect(cue.status).toBe("matched");
        expect(sourceAt(plan, index)).toBe(cue.source);
      }
    },
  );

  it.skipIf(process.env.RUN_MEDIA_TESTS !== "1")(
    "maps every decoded frame exactly like the preview during speedups and slowdowns",
    () => {
      const plan = example();
      const decoded = execFileSync(mediaTool("ffmpeg").command, [
        "-nostdin",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "nullsrc=s=16x16:r=8:d=2,format=gray,geq=lum=N",
        "-vf",
        retimeFilter(plan),
        "-f",
        "rawvideo",
        "-pix_fmt",
        "gray",
        "pipe:1",
      ]);
      expect(decoded.length).toBe(plan.frames * 256);
      for (let frame = 0; frame < plan.frames; frame++)
        expect(decoded[frame * 256]).toBe(sourceAt(plan, frame / plan.fps));
    },
  );
});
