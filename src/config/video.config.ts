import { PALETTE } from "./palette.ts";
import { RENDER_PRESETS } from "./renderPresets.ts";
import type { SceneDefinition } from "../engine/Timeline";

const { width, height } = RENDER_PRESETS.production;
const fps = 60;
const durationSeconds = 53;

export const VIDEO = Object.freeze({
  width,
  height,
  fps,
  durationSeconds,
  totalFrames: fps * durationSeconds,
  aspectRatio: width / height,
  pixelRatio: 1,
  backgroundColor: PALETTE.background,
  seed: 42,
});

export const PRODUCTION_TIMELINE = [
  { id: "hook", startFrame: 0, endFrame: 300 },
  { id: "modulo-routing", startFrame: 300, endFrame: 720 },
  { id: "cache-misses", startFrame: 720, endFrame: 1260 },
  { id: "ring-morph", startFrame: 1260, endFrame: 1620 },
  { id: "clockwise-lookup", startFrame: 1620, endFrame: 2220 },
  { id: "failover", startFrame: 2220, endFrame: 2760 },
  { id: "virtual-nodes", startFrame: 2760, endFrame: 3180 },
] as const satisfies readonly SceneDefinition[];

export const BLOOM = Object.freeze({
  enabled: true,
  threshold: 0.85,
  strength: 0.55,
  radius: 0.35,
});
