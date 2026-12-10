import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { exportVideo, getPreset, presetRoot } from "./export/config.ts";
import { inspectPlayback } from "./export/playback.ts";
import { outputName } from "./export/video.ts";
const { values } = parseArgs({
  options: {
    input: { type: "string" },
    output: { type: "string" },
    video: { type: "string" },
    preset: { type: "string", default: "production" },
  },
});
const preset = getPreset(values.preset, values.video);
const root = resolve(values.output ?? presetRoot(preset.name, preset.video));
await inspectPlayback(
  resolve(values.input ?? join(root, outputName("master", preset.video))),
  root,
  preset.fps,
  preset.seconds,
  preset.video
    ? [
        ...new Set(
          exportVideo(preset.video).frames.map((frame) =>
            Math.floor(frame / preset.step),
          ),
        ),
      ]
    : undefined,
);
