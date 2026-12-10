import { join } from "node:path";
import {
  BLOOM_FPS,
  BLOOM_SCENES,
  BLOOM_SCRIPT,
  bloomCues,
} from "../src/videos/bloom-filter/story.ts";
import { atomicWrite, writeJson } from "./export/files.ts";

const directory = join("output", "bloom-filter");
const scenes = BLOOM_SCENES.map((scene, index) => ({
  ...scene,
  startSeconds: scene.startFrame / BLOOM_FPS,
  endSeconds: scene.endFrame / BLOOM_FPS,
  narration: BLOOM_SCRIPT[index],
}));
await writeJson(join(directory, "voiceover-cues.json"), {
  fps: BLOOM_FPS,
  scenes,
  cues: bloomCues,
});
await atomicWrite(
  join(directory, "voiceover-cues.md"),
  [
    "# Bloom Filter voiceover cues",
    "",
    "Scene windows are fixed. Phrase timing is provisional until narration is recorded.",
    "",
    ...scenes.flatMap((scene) => [
      `## ${scene.startSeconds}–${scene.endSeconds} seconds`,
      "",
      `> ${scene.narration}`,
      "",
    ]),
  ].join("\n"),
);
