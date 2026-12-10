import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { filename, PROJECT_ID } from "./config.ts";
import type { ExportPreset } from "./config.ts";
import { validatePng } from "./png.ts";
import { exists } from "./files.ts";

export interface FrameRecord {
  bytes: number;
  sha256: string;
}
export interface CaptureEnvironment {
  browser: string;
  renderer: string;
  vendor: string;
  webgl: string;
  maxSamples: number;
}
export interface Manifest {
  schema: 1;
  jobId: string;
  preset: ExportPreset;
  fingerprint: string;
  environment: CaptureEnvironment;
  firstFrame: number;
  lastFrame: number;
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
  state: "rendering" | "partial" | "interrupted" | "failed" | "complete";
  validation: "pending" | "passed";
  completed: Record<string, FrameRecord>;
  failures: { frame: number; scene: string; message: string }[];
  recoveredFrames: number;
  retriedCaptures: number;
  activeRenderSeconds: number;
}
export function newManifest(
  preset: ExportPreset,
  fingerprint: string,
  environment: CaptureEnvironment,
): Manifest {
  const date = new Date().toISOString();
  return {
    schema: 1,
    jobId: (preset.video ?? PROJECT_ID) + "-" + preset.name,
    preset,
    fingerprint,
    environment,
    firstFrame: 0,
    lastFrame: preset.totalFrames - 1,
    startedAt: date,
    updatedAt: date,
    state: "rendering",
    validation: "pending",
    completed: {},
    failures: [],
    recoveredFrames: 0,
    retriedCaptures: 0,
    activeRenderSeconds: 0,
  };
}

export async function readManifest(
  file: string,
): Promise<Manifest | undefined> {
  let json: string;
  try {
    json = await readFile(file, "utf8");
  } catch (error) {
    if (exists(error)) return;
    throw error;
  }
  const manifest = JSON.parse(json) as Manifest;
  if (
    !manifest ||
    manifest.schema !== 1 ||
    !manifest.preset ||
    !manifest.fingerprint ||
    !manifest.environment ||
    !manifest.completed ||
    !Array.isArray(manifest.failures)
  )
    throw new Error("Invalid render manifest");
  return manifest;
}

export function assertCompatible(
  manifest: Manifest,
  preset: ExportPreset,
  fingerprint: string,
) {
  if (
    manifest.fingerprint !== fingerprint ||
    JSON.stringify(manifest.preset) !== JSON.stringify(preset)
  )
    throw new Error(
      "Render fingerprint or preset differs. Use a new --output directory and keep the existing render.",
    );
}

export async function scanFrames(directory: string, manifest: Manifest) {
  const { preset, fingerprint } = manifest;
  const files = await readdir(directory).catch((error) => {
    if (exists(error)) return [];
    throw error;
  });
  const unexpected = files.filter(
    (name) =>
      /\.png$/i.test(name) &&
      (!/^frame_\d{6}\.png$/.test(name) ||
        Number(name.slice(6, 12)) >= preset.totalFrames),
  );
  const valid: Record<string, FrameRecord> = {};
  const missing: number[] = [],
    invalid: { frame: number; error: string }[] = [];
  let bytes = 0;
  const present = new Set(files);
  for (let index = 0; index < preset.totalFrames; index++) {
    const name = filename(index);
    if (!present.has(name)) {
      missing.push(index);
      continue;
    }
    try {
      const record = validatePng(
        await readFile(join(directory, name)),
        preset.width,
        preset.height,
        fingerprint + ":" + index,
      );
      const prior = manifest.completed[index];
      if (prior && prior.sha256 !== record.sha256)
        throw new Error("PNG does not match its saved digest");
      valid[index] = record;
      bytes += record.bytes;
    } catch (error) {
      invalid.push({ frame: index, error: String(error) });
    }
  }
  return { valid, missing, invalid, unexpected, bytes };
}
