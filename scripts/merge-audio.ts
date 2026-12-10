import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { getPreset, presetRoot } from "./export/config.ts";
import { mergeAudio } from "./export/audio.ts";
import { outputName } from "./export/video.ts";
const { values } = parseArgs({
  options: {
    input: { type: "string", default: "assets/audio/voiceover.wav" },
    video: { type: "string" },
    episode: { type: "string" },
    output: { type: "string" },
    alignment: { type: "string" },
    "correct-duration": { type: "boolean" },
    normalize: { type: "boolean" },
    "confirm-sync": { type: "boolean" },
  },
});
const preset = getPreset("production", values.episode);
const root = resolve(values.output ?? presetRoot("production", preset.video));
await mergeAudio({
  input: resolve(values.input),
  video: resolve(
    values.video ?? join(root, outputName("master", preset.video)),
  ),
  root,
  preset,
  alignment: values.alignment,
  correctDuration: !!values["correct-duration"],
  normalize: !!values.normalize,
  confirmSync: !!values["confirm-sync"],
});
