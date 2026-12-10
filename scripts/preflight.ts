import { mkdir, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { exportVideo, getPreset, presetRoot } from "./export/config.ts";
import { openCapture, startBuiltSite, grab } from "./export/browser.ts";
import { atomicWrite, diskFree, writeJson } from "./export/files.ts";
import { toolPreflight } from "./export/tools.ts";

const { values } = parseArgs({
  options: {
    output: { type: "string" },
    video: { type: "string" },
    gpu: {
      type: "string",
      default: process.platform === "win32" ? "hardware" : "software",
    },
  },
});
const gpu = values.gpu;
if (gpu !== "hardware" && gpu !== "software")
  throw new Error("--gpu must be hardware or software");
const root = resolve(values.output ?? presetRoot("production", values.video));
await mkdir(root, { recursive: true });
if (Number(process.versions.node.split(".")[0]) < 22)
  throw new Error("Use Node 22.13+, Node 24, or newer");
const tools = await toolPreflight();
for (const font of ["Inter.ttf", "JetBrainsMono-Regular.ttf"]) {
  if (!(await readFile(join("assets", "fonts", font))).length)
    throw new Error("Required font is empty: " + font);
}
const freeBytes = await diskFree(root);
const probe = join(root, ".preflight-write-check");
await atomicWrite(probe, "write probe");
await rm(probe, { force: true });
if (freeBytes < 512 * 1024 ** 2)
  throw new Error(
    "Less than 512 MiB is free. Clear space before benchmarking.",
  );
const site = await startBuiltSite();
try {
  const preset = getPreset("production", values.video);
  const capture = await openCapture(
    preset.video ? site.url + "?video=" + preset.video : site.url,
    preset,
    gpu,
  );
  try {
    const frame = await grab(
      capture,
      0,
      preset,
      exportVideo(preset.video).timeline.sceneAt(0).id,
    );
    await writeJson(join(root, "reports", "preflight.json"), {
      node: process.version,
      tools,
      freeBytes,
      preset,
      environment: capture.environment,
      buildDigest: site.buildDigest,
      verifiedPngBytes: frame.record.bytes,
    });
    console.log(
      "Preflight passed · " +
        capture.environment.renderer +
        " · " +
        tools.ffprobe.version,
    );
  } finally {
    await capture.browser.close();
  }
} finally {
  await site.close();
}
