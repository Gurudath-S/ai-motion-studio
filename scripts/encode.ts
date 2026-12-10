import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { getPreset, presetRoot } from "./export/config.ts";
import { encodeSequence, getProfile } from "./export/video.ts";
const { values } = parseArgs({
  options: {
    preset: { type: "string" },
    profile: { type: "string", default: "master" },
    output: { type: "string" },
    video: { type: "string" },
  },
});
const profile = getProfile(values.profile);
const preset = getPreset(
  values.preset ?? (profile === "review" ? "preview" : "production"),
  values.video,
);
if (profile === "review" && preset.name !== "preview")
  throw new Error("The compact review profile uses preview frames");
await encodeSequence(
  resolve(values.output ?? presetRoot(preset.name, preset.video)),
  preset,
  profile,
);
