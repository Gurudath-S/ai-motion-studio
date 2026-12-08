import { mkdir, writeFile } from "node:fs/promises";
import {
  PRODUCTION_CUES,
  productionTimeline,
} from "../src/choreography/production.ts";
import type { ProductionSceneId } from "../src/choreography/production.ts";
import { NARRATION, PHRASES } from "../src/choreography/voiceoverCues.ts";

const directories = [
  new URL("../output/production-review/", import.meta.url),
  new URL("../output/quality-review/", import.meta.url),
];
const { fps, totalFrames, durationSeconds } = productionTimeline;
const seconds = (frame: number) => Number((frame / fps).toFixed(3));
const format = (time: number) => time.toFixed(3) + " s";
const scenes = productionTimeline.scenes.map(({ id, startFrame, endFrame }) => {
  const key = id as ProductionSceneId;
  return {
    id,
    fixedWindow: {
      startFrame,
      endFrame,
      startSeconds: seconds(startFrame),
      endSeconds: seconds(endFrame),
    },
    narration: NARRATION[key],
    wordsPerMinuteAcrossScene: Math.round(
      (NARRATION[key].trim().split(/\s+/).length * fps * 60) /
        (endFrame - startFrame),
    ),
    provisionalPhrases: PHRASES[key].map(([startFrame, endFrame, phrase]) => ({
      phrase,
      startFrame,
      endFrame,
      startSeconds: seconds(startFrame),
      endSeconds: seconds(endFrame),
    })),
    approximateCues: Object.entries(PRODUCTION_CUES[key])
      .sort(([, a], [, b]) => a.start - b.start)
      .map(([name, item]) => ({
        id: name,
        label: item.label,
        startFrame: item.start,
        endFrame: item.end,
        startSeconds: seconds(item.start),
        endSeconds: seconds(item.end),
      })),
  };
});
const lanes = scenes.flatMap(
  ({
    id,
    fixedWindow,
    narration,
    approximateCues,
    wordsPerMinuteAcrossScene,
    provisionalPhrases,
  }) => [
    `## ${id
      .split("-")
      .map((word) => word[0]!.toUpperCase() + word.slice(1))
      .join(" ")}`,
    "",
    `Fixed at frames ${fixedWindow.startFrame}–${fixedWindow.endFrame - 1}, ${format(fixedWindow.startSeconds)} to ${format(fixedWindow.endSeconds)}.`,
    "",
    `> ${narration}`,
    "",
    `Estimated pace across the scene window is ${wordsPerMinuteAcrossScene} words per minute.`,
    "",
    "| Provisional phrase | Frames (end exclusive) | Time |",
    "| --- | --- | --- |",
    ...provisionalPhrases.map(
      (phrase) =>
        `| ${phrase.phrase} | ${phrase.startFrame}–${phrase.endFrame} | ${format(phrase.startSeconds)}–${format(phrase.endSeconds)} |`,
    ),
    "",
    "| Approximate cue | Start frame | End frame (exclusive) | Time |",
    "| --- | ---: | ---: | --- |",
    ...approximateCues.map(
      (cue) =>
        `| ${cue.label} | ${cue.startFrame} | ${cue.endFrame} | ${format(cue.startSeconds)}–${format(cue.endSeconds)} |`,
    ),
    "",
  ],
);
for (const directory of directories) {
  await mkdir(directory, { recursive: true });
  await Promise.all([
    writeFile(
      new URL("voiceover-cues.json", directory),
      JSON.stringify(
        {
          fps,
          totalFrames,
          durationSeconds,
          endFrameExclusive: true,
          timing:
            "Provisional estimates based on the script and the visual cut",
          scenes,
        },
        null,
        2,
      ) + "\n",
    ),
    writeFile(
      new URL("voiceover-cues.md", directory),
      [
        "# Consistent Hashing voiceover cues",
        "",
        `The cut is ${durationSeconds} seconds at ${fps} FPS. Scene boundaries are fixed. Internal cues are approximate narration targets. The listed end times mark the start of the next frame interval.`,
        "",
        ...lanes,
      ].join("\n"),
    ),
  ]);
}
