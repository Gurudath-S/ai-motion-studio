import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { getPreset, presetRoot } from "./export/config.ts";
import { inspectPlayback } from "./export/playback.ts";
import { outputName } from "./export/video.ts";
const { values } = parseArgs({
  options: { input: { type: "string" }, output: { type: "string" } },
});
const preset = getPreset("production");
const root = resolve(values.output ?? presetRoot(preset.name));
await inspectPlayback(
  resolve(values.input ?? join(root, outputName("master"))),
  root,
  preset.fps,
);
