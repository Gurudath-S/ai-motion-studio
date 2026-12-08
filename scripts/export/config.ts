import { resolve, join } from "node:path";
import { parseArgs } from "node:util";
import {
  RENDER_PRESETS,
  isRenderPreset,
} from "../../src/config/renderPresets.ts";
import type { RenderPreset } from "../../src/config/renderPresets.ts";
import { VIDEO } from "../../src/config/video.config.ts";

export const PROJECT_ID = "consistent-hashing";
export const SMOKE_FRAMES = [
  0, 179, 180, 195, 299, 450, 719, 720, 989, 1050, 1259, 1425, 1619, 1860, 2099,
  2219, 2220, 2350, 2450, 2639, 2759, 2899, 2940, 3059, 3179,
] as const;
export const BENCHMARK_FRAMES = [
  ...new Set([
    ...SMOKE_FRAMES,
    90,
    390,
    502,
    570,
    810,
    900,
    1140,
    1381,
    1499,
    1895,
    2075,
    2519,
    2640,
    2884,
    2975,
    3084,
  ]),
].sort((a, b) => a - b);
export const COVER_FRAMES = {
  "01-hook": 90,
  "02-hash-ring": 1619,
  "03-clockwise-lookup": 1895,
  "04-failover": 2450,
  "05-virtual-nodes": 3059,
  "06-final-title": 3179,
} as const;

export interface ExportPreset {
  readonly name: RenderPreset;
  readonly width: number;
  readonly height: number;
  readonly bloomScale: number;
  readonly samples: number;
  readonly fps: number;
  readonly timelineFps: number;
  readonly step: number;
  readonly totalFrames: number;
  readonly seconds: number;
}

export function getPreset(name: string): ExportPreset {
  if (!isRenderPreset(name)) throw new Error("Unknown export preset " + name);
  const fps = name === "draft" ? VIDEO.fps / 2 : VIDEO.fps;
  return {
    name,
    ...RENDER_PRESETS[name],
    fps,
    timelineFps: VIDEO.fps,
    step: VIDEO.fps / fps,
    totalFrames: VIDEO.durationSeconds * fps,
    seconds: VIDEO.durationSeconds,
  };
}

function integer(
  value: string | undefined,
  fallback: number,
  label: string,
  min: number,
  max: number,
) {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max)
    throw new RangeError(`--${label} must be an integer from ${min} to ${max}`);
  return Number(value);
}

export function getRenderOptions(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      preset: { type: "string", default: "production" },
      output: { type: "string" },
      frame: { type: "string" },
      "start-frame": { type: "string" },
      "end-frame": { type: "string" },
      resume: { type: "boolean" },
      benchmark: { type: "boolean" },
      workers: { type: "string", default: "1" },
      retries: { type: "string", default: "3" },
      gpu: {
        type: "string",
        default: process.platform === "win32" ? "hardware" : "software",
      },
      quiet: { type: "boolean" },
    },
  });
  const preset = getPreset(values.preset);
  const last = VIDEO.totalFrames - 1;
  if (
    values.frame !== undefined &&
    (values["start-frame"] !== undefined || values["end-frame"] !== undefined)
  )
    throw new Error("--frame cannot be combined with a frame range");
  const start = integer(
    values.frame ?? values["start-frame"],
    0,
    "start-frame",
    0,
    last,
  );
  const end = integer(
    values.frame ?? values["end-frame"],
    last,
    "end-frame",
    0,
    last,
  );
  const first = Math.ceil(start / preset.step),
    final = Math.floor(end / preset.step);
  if (first > final)
    throw new Error("Requested frame range has no samples for this preset");
  if (
    values.benchmark &&
    (values.resume ||
      values.frame !== undefined ||
      values["start-frame"] !== undefined ||
      values["end-frame"] !== undefined)
  )
    throw new Error("--benchmark uses its own frame selection");
  integer(values.workers, 1, "workers", 1, 1);
  const retries = integer(values.retries, 3, "retries", 0, 8);
  const gpu = values.gpu;
  if (gpu !== "hardware" && gpu !== "software")
    throw new Error("--gpu must be hardware or software");
  const root = resolve(values.output ?? join("output", preset.name));
  return {
    preset,
    root,
    first,
    final,
    retries,
    gpu,
    resume: !!values.resume,
    benchmark: !!values.benchmark,
    quiet: !!values.quiet,
  };
}
export type RenderOptions = ReturnType<typeof getRenderOptions>;
export const filename = (index: number) =>
  `frame_${String(index).padStart(6, "0")}.png`;
export const presetRoot = (preset: RenderPreset) => resolve("output", preset);
