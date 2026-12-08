import { Color, Quaternion, Vector2, Vector3 } from "three";
import { animationProgress, clamp01 } from "../engine/Timeline";

export const lerp = (from: number, to: number, t: number) =>
  from + (to - from) * t;
export const lerpVector2 = (
  from: Vector2,
  to: Vector2,
  t: number,
  out = new Vector2(),
) => out.lerpVectors(from, to, t);
export const lerpVector3 = (
  from: Vector3,
  to: Vector3,
  t: number,
  out = new Vector3(),
) => out.lerpVectors(from, to, t);
export const lerpColor = (
  from: Color,
  to: Color,
  t: number,
  out = new Color(),
) => out.lerpColors(from, to, t);
export const slerpQuaternion = (
  from: Quaternion,
  to: Quaternion,
  t: number,
  out = new Quaternion(),
) => out.slerpQuaternions(from, to, t);
export const lerpOpacity = (from: number, to: number, t: number) =>
  clamp01(lerp(from, to, t));
export const lerpUniformScale = lerp;
export const lerpNonuniformScale = lerpVector3;

export function quadraticBezier(
  a: Vector3,
  b: Vector3,
  c: Vector3,
  t: number,
  out = new Vector3(),
): Vector3 {
  const u = 1 - t;
  return out
    .set(0, 0, 0)
    .addScaledVector(a, u * u)
    .addScaledVector(b, 2 * t * u)
    .addScaledVector(c, t * t);
}

export function cubicBezier(
  a: Vector3,
  b: Vector3,
  c: Vector3,
  d: Vector3,
  t: number,
  out = new Vector3(),
): Vector3 {
  const u = 1 - t;
  return out
    .set(0, 0, 0)
    .addScaledVector(a, u ** 3)
    .addScaledVector(b, 3 * u * u * t)
    .addScaledVector(c, 3 * u * t * t)
    .addScaledVector(d, t ** 3);
}

export const TAU = 2 * Math.PI;

export function circularPosition(
  center: Vector3,
  radius: number,
  angle: number,
  out = new Vector3(),
): Vector3 {
  return out.set(
    center.x + Math.cos(angle) * radius,
    center.y + Math.sin(angle) * radius,
    center.z,
  );
}

export const oscillate = (
  time: number,
  frequency: number,
  amplitude = 1,
  phase = 0,
) => amplitude * Math.sin(TAU * frequency * time + phase);

export const vibrate = (time: number, amplitude: number, phase = 0) =>
  oscillate(time, 13, amplitude * 0.65, phase) +
  oscillate(time, 23, amplitude * 0.35, phase * 2);

export function stagger(
  frame: number,
  index: number,
  delay: number,
  start: number,
  end: number,
): number {
  const offset = index * delay;
  return animationProgress(frame, start + offset, end + offset);
}

export const pulse = (time: number, frequency: number, phase = 0) =>
  (1 + oscillate(time, frequency, 1, phase)) / 2;

export const fadeIn = animationProgress;
export const fadeOut = (frame: number, start: number, end: number) =>
  1 - animationProgress(frame, start, end);
export const scalePing = (progress: number, amount = 0.1) => {
  const t = clamp01(progress);
  return 1 + amount * 4 * t * (1 - t);
};
