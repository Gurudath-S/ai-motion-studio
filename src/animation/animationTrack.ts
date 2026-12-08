import { easing } from "./easing";
import type { EasingName } from "./easing";
import { lerp } from "./interpolation";

export interface Keyframe<T> {
  readonly frame: number;
  readonly value: T;
  /** Curve of the segment arriving at this keyframe. */
  readonly easing?: EasingName;
}

export interface AnimationTrack<T> {
  evaluate(frame: number): T;
}

export function createTrack<T>(
  keyframes: readonly [Keyframe<T>, ...Keyframe<T>[]],
  interpolate: (from: T, to: T, t: number) => T,
): AnimationTrack<T> {
  const [first, ...rest] = keyframes.map((key) => ({
    ...key,
    value: interpolate(key.value, key.value, 0),
  }));
  if (!first) throw new RangeError("A track requires a keyframe");
  let previousFrame = -1;
  for (const key of [first, ...rest]) {
    if (!Number.isSafeInteger(key.frame) || key.frame <= previousFrame) {
      throw new RangeError(
        "Keyframe indices must be nonnegative, unique and increasing",
      );
    }
    previousFrame = key.frame;
  }
  return {
    evaluate(frame) {
      if (!Number.isFinite(frame))
        throw new RangeError("Track frame must be finite");
      let previous = first;
      for (const next of rest) {
        if (frame <= previous.frame) break;
        if (frame < next.frame) {
          const amount =
            (frame - previous.frame) / (next.frame - previous.frame);
          return interpolate(
            previous.value,
            next.value,
            easing[next.easing ?? "linear"](amount),
          );
        }
        previous = next;
      }
      return interpolate(previous.value, previous.value, 0);
    },
  };
}

export function createNumberTrack(
  keyframes: readonly [Keyframe<number>, ...Keyframe<number>[]],
): AnimationTrack<number> {
  return createTrack(keyframes, lerp);
}
