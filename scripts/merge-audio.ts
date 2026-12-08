import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { getPreset, presetRoot } from "./export/config.ts";
import { mergeAudio } from "./export/audio.ts";
import { outputName } from "./export/video.ts";
const { values } = parseArgs({
  options: {
    input: { type: "string", default: "assets/audio/voiceover.wav" },
    video: { type: "string" },
    output: { type: "string" },
    alignment: { type: "string" },
    "correct-duration": { type: "boolean" },
    normalize: { type: "boolean" },
    "confirm-sync": { type: "boolean" },
  },
});
const root = resolve(values.output ?? presetRoot("production"));
await mergeAudio({
  input: resolve(values.input),
  video: resolve(values.video ?? join(root, outputName("master"))),
  root,
  preset: getPreset("production"),
  alignment: values.alignment,
  correctDuration: !!values["correct-duration"],
  normalize: !!values.normalize,
  confirmSync: !!values["confirm-sync"],
});
