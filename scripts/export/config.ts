import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  RENDER_PRESETS,
  isRenderPreset,
} from "../../src/config/renderPresets.ts";
import type { RenderPreset } from "../../src/config/renderPresets.ts";
import { VIDEO } from "../../src/config/video.config.ts";

import {
  BLOOM_FILTER_ID,
  BLOOM_REVIEW_FRAMES,
  bloomTimeline,
} from "../../src/videos/bloom-filter/story.ts";
import { productionTimeline } from "../../src/choreography/production.ts";
import {
  OUTBOX_COVERS,
  OUTBOX_ID,
  OUTBOX_REVIEW_FRAMES,
  outboxTimeline,
} from "../../src/videos/transactional-outbox/story.ts";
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

export function exportVideo(id = PROJECT_ID) {
  if (id === OUTBOX_ID)
    return {
      id,
      title: "Transactional Outbox",
      timeline: outboxTimeline,
      frames: OUTBOX_REVIEW_FRAMES,
      smoke: OUTBOX_REVIEW_FRAMES,
      repeats: [1880, 3210, 3839],
      covers: OUTBOX_COVERS,
    };
  if (id === BLOOM_FILTER_ID)
    return {
      id,
      title: "Bloom Filter",
      timeline: bloomTimeline,
      frames: BLOOM_REVIEW_FRAMES,
      smoke: BLOOM_REVIEW_FRAMES,
      repeats: [1100, 1800, 3479],
      covers: {
        "01-checklist": 800,
        "02-false-positive": 1800,
        "03-lookup": 2840,
        "04-final-title": 3479,
      },
    };
  if (id !== PROJECT_ID) throw new Error("Unknown video " + id);
  return {
    id,
    title: "Consistent Hashing",
    timeline: productionTimeline,
    frames: BENCHMARK_FRAMES,
    smoke: SMOKE_FRAMES,
    repeats: [180, 2450, 3179],
    covers: COVER_FRAMES,
  };
}

export interface ExportPreset {
  readonly video?: string;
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

export function getPreset(name: string, video?: string): ExportPreset {
  const project = exportVideo(video);
  if (!isRenderPreset(name)) throw new Error("Unknown export preset " + name);
  const fps = name === "draft" ? VIDEO.fps / 2 : VIDEO.fps;
  return {
    name,
    ...(project.id !== PROJECT_ID ? { video: project.id } : {}),
    ...RENDER_PRESETS[name],
    fps,
    timelineFps: VIDEO.fps,
    step: VIDEO.fps / fps,
    totalFrames: project.timeline.durationSeconds * fps,
    seconds: project.timeline.durationSeconds,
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
      video: { type: "string" },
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
  const preset = getPreset(values.preset, values.video);
  const last = exportVideo(preset.video).timeline.totalFrames - 1;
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
  const root = resolve(values.output ?? presetRoot(preset.name, preset.video));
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
export const presetRoot = (preset: RenderPreset, video?: string) =>
  video ? resolve("output", video, preset) : resolve("output", preset);
