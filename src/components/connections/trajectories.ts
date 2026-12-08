import { Vector3 } from "three";
import type { Vector3Like } from "three";
import { cubicBezier, quadraticBezier } from "../../animation/interpolation";
import { clamp01 } from "../../engine/Timeline";
import { sampleClockwiseArc } from "../../simulation/presentation/LookupPathData";
import type { LookupPathData } from "../../simulation/presentation/LookupPathData";

export interface Trajectory {
  sample(progress: number, out?: Vector3): Vector3;
}

const vector = ({ x, y, z }: Vector3Like) => new Vector3(x, y, z);

export function straightTrajectory(
  start: Vector3Like,
  end: Vector3Like,
): Trajectory {
  const a = vector(start),
    b = vector(end);
  return {
    sample: (progress, out = new Vector3()) =>
      out.lerpVectors(a, b, clamp01(progress)),
  };
}

export function quadraticTrajectory(
  start: Vector3Like,
  control: Vector3Like,
  end: Vector3Like,
): Trajectory {
  const a = vector(start),
    b = vector(control),
    c = vector(end);
  return {
    sample: (progress, out = new Vector3()) =>
      quadraticBezier(a, b, c, clamp01(progress), out),
  };
}

export function cubicTrajectory(
  start: Vector3Like,
  control1: Vector3Like,
  control2: Vector3Like,
  end: Vector3Like,
): Trajectory {
  const a = vector(start),
    b = vector(control1),
    c = vector(control2),
    d = vector(end);
  return {
    sample: (progress, out = new Vector3()) =>
      cubicBezier(a, b, c, d, clamp01(progress), out),
  };
}

export function clockwiseTrajectory(
  path: LookupPathData,
  radius: number,
  origin: Vector3Like = { x: 0, y: 0, z: 0 },
): Trajectory {
  const { x, y, z } = origin;
  return {
    sample(progress, out = new Vector3()) {
      const point = sampleClockwiseArc(path, clamp01(progress), radius);
      return out.set(x + point.x, y + point.y, z);
    },
  };
}

export function piecewiseTrajectory(parts: readonly Trajectory[]): Trajectory {
  if (!parts.length)
    throw new RangeError("A trajectory needs at least one segment");
  const segments = [...parts];
  return {
    sample(progress, out = new Vector3()) {
      const t = clamp01(progress) * segments.length;
      const index = Math.min(Math.floor(t), segments.length - 1);
      return segments[index]!.sample(t - index, out);
    },
  };
}
