import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { getPreset, presetRoot } from "./export/config.ts";
import { outputName, verifyVideo } from "./export/video.ts";
import {
  inspectDelivery,
  writeProductionReport,
  writeVerification,
} from "./export/delivery.ts";
const { values } = parseArgs({
  options: {
    preset: { type: "string", default: "production" },
    output: { type: "string" },
    video: { type: "string" },
    input: { type: "string" },
    audio: { type: "boolean" },
    delivery: { type: "boolean" },
  },
});
const preset = getPreset(values.preset, values.video);
const root = resolve(values.output ?? presetRoot(preset.name, preset.video));
const file = resolve(
  values.input ?? join(root, outputName("master", preset.video)),
);
const result = await verifyVideo(file, preset, !!values.audio);
await writeVerification(root, result);
console.log(
  `FFprobe verified ${result.width} × ${result.height}, ${result.frames} frames, ${result.fps} FPS, ${result.duration} s, ${result.audio.length} audio streams`,
);
if (values.delivery) {
  await inspectDelivery(root, file, preset);
  await writeProductionReport(root, file, result);
}
