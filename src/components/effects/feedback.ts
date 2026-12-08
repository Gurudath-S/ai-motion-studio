import { Vector3 } from "three";
import { clamp01 } from "../../engine/Timeline";
import { easing } from "../../animation/easing";
import type { EasingName } from "../../animation/easing";

export function scalePing(
  progress: number,
  base = 1,
  peak = 1.15,
  curve: EasingName = "sineInOut",
): number {
  const t = clamp01(progress);
  const envelope = 1 - Math.abs(t * 2 - 1);
  return base + (peak - base) * easing[curve](envelope);
}

export function timedProgress(
  frame: number,
  startFrame: number,
  durationFrames: number,
): number {
  if (!Number.isFinite(durationFrames) || durationFrames <= 0)
    throw new RangeError("Effect duration must be positive");
  return clamp01((frame - startFrame) / durationFrames);
}

export function statusPulse(progress: number, amount = 0.2): number {
  const t = clamp01(progress);
  return 1 + amount * 4 * t * (1 - t);
}

export interface ShakeOptions {
  readonly amplitude?: number;
  readonly frequency?: number;
  readonly phase?: number;
  readonly decay?: number;
}

export function deterministicShake(
  seconds: number,
  progress: number,
  options: ShakeOptions = {},
  out = new Vector3(),
): Vector3 {
  const {
    amplitude = 0.066,
    frequency = 4,
    phase = 0.8,
    decay = 1.2,
  } = options;
  const t = clamp01(progress);
  if (t === 1) return out.set(0, 0, 0);
  const gain = amplitude * (1 - t) ** decay;
  const angle = seconds * frequency * Math.PI * 2 + phase;
  return out.set(
    Math.sin(angle) * gain,
    Math.sin(angle * 1.39 + 0.4) * gain * 0.52,
    0,
  );
}
