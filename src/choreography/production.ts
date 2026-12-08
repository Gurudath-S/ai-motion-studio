import { easing } from "../animation/easing.ts";
import type { EasingName } from "../animation/easing.ts";
import { PRODUCTION_TIMELINE, VIDEO } from "../config/video.config.ts";
import { animationProgress, Timeline } from "../engine/Timeline.ts";

export type ProductionSceneId = (typeof PRODUCTION_TIMELINE)[number]["id"];
export const productionTimeline = new Timeline(
  VIDEO.fps,
  VIDEO.durationSeconds,
  PRODUCTION_TIMELINE,
);

export interface Cue {
  readonly start: number;
  readonly end: number;
  readonly label: string;
  readonly ease: EasingName;
}

export function cue(
  start: number,
  end: number,
  label: string,
  ease: EasingName = "linear",
): Cue {
  return Object.freeze({ start, end, label, ease });
}

export const HOOK = {
  intro: cue(0, 60, "Establish three caches", "cubicOut"),
  traffic: cue(60, 180, "Stable request traffic"),
  anticipation: cue(161, 180, "B’s status indicator falters", "cubicOut"),
  failure: cue(180, 210, "Server B fails", "expoOut"),
  question: cue(210, 270, "How much traffic must move?"),
  reset: cue(270, 300, "Reset to before failure", "cubicInOut"),
};
export const MODULO = {
  formula: cue(300, 360, "Introduce the modulo formula"),
  concrete: cue(323, 349, "Show the divisor", "cubicOut"),
  hash: cue(360, 420, "Send the key with hash 4", "cubicInOut"),
  example: cue(420, 510, "Compute the remainder"),
  exampleTravel: cue(439, 492, "Route 4 to Server B", "cubicInOut"),
  destination: cue(492, 546, "Connect index 1 to Server B", "cubicOut"),
  expansion: cue(510, 660, "Route the remaining keys"),
  hold: cue(660, 720, "Hold the initial assignments"),
};
export const MISS = {
  failure: cue(720, 780, "Server B leaves the array", "sineInOut"),
  divisor: cue(780, 840, "Divisor changes from 3 to 2", "cubicInOut"),
  move: cue(840, 990, "Redistribution starts"),
  healthyA: cue(840, 875, "Hash 3 moves from A to C", "quintInOut"),
  healthyC: cue(875, 910, "Hash 2 moves from C to A", "quintInOut"),
  remainingMoves: cue(910, 990, "Move the other six affected keys"),
  pressure: cue(990, 1140, "Cold caches can increase database traffic"),
  databaseIntro: cue(990, 1022, "Reveal backing database", "cubicOut"),
  hold: cue(1140, 1200, "Hold the redistribution result"),
  line: cue(1200, 1260, "Reveal the hash-space line", "cubicInOut"),
};
export const MORPH = {
  line: cue(1260, 1350, "Introduce the 32-bit hash space"),
  bend: cue(1350, 1500, "Bend the number line", "sineInOut"),
  close: cue(1500, 1560, "The maximum hash wraps to zero"),
  establish: cue(1560, 1620, "Establish the clockwise ring", "sineInOut"),
};
export const LOOKUP = {
  servers: cue(1620, 1740, "Place the three server tokens"),
  keys: cue(1740, 1860, "Place the five key hashes"),
  routes: cue(1860, 2100, "Follow the first server clockwise"),
  k1: cue(1860, 1931, "K1 walks clockwise to B"),
  k1Confirm: cue(1930, 1948, "Confirm the first clockwise server"),
  k2: cue(1948, 1981, "K2 walks clockwise to B"),
  k3: cue(1970, 2031, "K3 walks clockwise to C"),
  k4: cue(2020, 2071, "K4 walks clockwise to C"),
  k5: cue(2050, 2100, "K5 wraps to zero"),
  ownership: cue(2100, 2220, "Show ownership and the five assignments"),
  sectors: cue(2100, 2142, "Reveal the three ownership ranges", "sineInOut"),
};
export const FAILOVER = {
  failure: cue(2220, 2310, "Server B fails on the ring"),
  impact: cue(2220, 2255, "Server B breaks into a ghost"),
  affected: cue(2310, 2380, "Highlight B’s former ownership"),
  extension: cue(2380, 2520, "Extend the two clockwise paths"),
  confirm: cue(2520, 2640, "Confirm three unaffected assignments"),
  stability: cue(2640, 2700, "Show zero moved hash positions"),
  takeaway: cue(2700, 2760, "Hold the minimal redistribution result"),
};
export const VIRTUAL = {
  reset: cue(2760, 2820, "Reset to a new illustrative ring", "cubicInOut"),
  reveal: cue(2820, 2900, "Reveal nine virtual nodes"),
  parent: cue(2846, 2910, "Connect Server A to A1, A2, and A3"),
  benefit: cue(2900, 2940, "Show smaller ownership ranges"),
  join: cue(2940, 3000, "Server D joins"),
  capture: cue(3000, 3060, "Show D’s captured ranges and K1’s new owner"),
  transfer: cue(3008, 3039, "K1 reaches D1 clockwise", "sineInOut"),
  title: cue(3060, 3120, "Reveal the final title", "sineInOut"),
  clearShelf: cue(3060, 3078, "Dissolve the physical server row", "sineInOut"),
  benefits: cue(3078, 3114, "Reveal the three benefits", "cubicOut"),
  hold: cue(3120, 3180, "Hold the three benefits"),
};

export const PRODUCTION_CUES = {
  hook: HOOK,
  "modulo-routing": MODULO,
  "cache-misses": MISS,
  "ring-morph": MORPH,
  "clockwise-lookup": LOOKUP,
  failover: FAILOVER,
  "virtual-nodes": VIRTUAL,
} satisfies Record<ProductionSceneId, Readonly<Record<string, Cue>>>;

export function validateProductionCues(): void {
  for (const { id, startFrame, endFrame } of PRODUCTION_TIMELINE) {
    for (const [name, item] of Object.entries(PRODUCTION_CUES[id])) {
      if (
        !Number.isInteger(item.start) ||
        !Number.isInteger(item.end) ||
        item.start < startFrame ||
        item.end > endFrame ||
        item.start >= item.end
      ) {
        throw new RangeError(
          `Cue ${id}.${name} falls outside its production scene`,
        );
      }
    }
  }
}
validateProductionCues();

export const progress = (frame: number, item: Cue): number =>
  easing[item.ease](animationProgress(frame, item.start, item.end));
export const started = (frame: number, item: Cue): boolean =>
  frame >= item.start;
export const done = (frame: number, item: Cue): boolean =>
  frame >= item.end - 1;
export const active = (frame: number, item: Cue): boolean =>
  frame >= item.start && frame < item.end;

/** Fit evenly staggered events inside the parent beat, including its last frame. */
export function staggered(
  item: Cue,
  index: number,
  count: number,
  length: number,
  ease: EasingName = item.ease,
): Cue {
  const duration = Math.min(item.end - item.start, length);
  const offset =
    count <= 1
      ? 0
      : Math.round(((item.end - item.start - duration) * index) / (count - 1));
  return cue(
    item.start + offset,
    item.start + offset + duration,
    item.label,
    ease,
  );
}

export function getActiveCues(frame: number) {
  const sceneId = productionTimeline.sceneAt(frame).id as ProductionSceneId;
  return Object.entries(PRODUCTION_CUES[sceneId])
    .filter(([, item]) => active(frame, item))
    .map(([id, item]) => ({
      id,
      sceneId,
      label: item.label,
      startFrame: item.start,
      endFrame: item.end,
      startSeconds: item.start / VIDEO.fps,
      progress: progress(frame, item),
    }));
}
