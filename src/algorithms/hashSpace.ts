import type { HashValue } from "./types.ts";

export const HASH_SPACE_SIZE = 2 ** 32;
export const MAX_HASH = HASH_SPACE_SIZE - 1;
export const FULL_TURN_RADIANS = 2 * Math.PI;

export function assertHash(hash: HashValue): void {
  if (!Number.isInteger(hash) || hash < 0 || hash > MAX_HASH) {
    throw new RangeError(
      `Expected an unsigned 32-bit integer hash, received ${hash}`,
    );
  }
}

export function hashToNormalizedPosition(hash: HashValue): number {
  assertHash(hash);
  return hash / HASH_SPACE_SIZE;
}

export function hashToRadians(hash: HashValue): number {
  return hashToNormalizedPosition(hash) * FULL_TURN_RADIANS;
}

export function hashToDegrees(hash: HashValue): number {
  return hashToNormalizedPosition(hash) * 360;
}

function normalizeAngle(angle: number, period: number): number {
  if (!Number.isFinite(angle)) throw new RangeError("Angle must be finite");
  const remainder = angle % period;
  // Repeat the remainder after wrapping in case an extremely small negative value rounds to the period.
  return remainder < 0 ? (remainder + period) % period : remainder || 0;
}

export const normalizeDegrees = (degrees: number) =>
  normalizeAngle(degrees, 360);
export const normalizeRadians = (radians: number) =>
  normalizeAngle(radians, FULL_TURN_RADIANS);

/** Quantize a normalized angle down to the preceding integer hash. */
export function degreesToHash(degrees: number): HashValue {
  return Math.floor((normalizeDegrees(degrees) / 360) * HASH_SPACE_SIZE);
}

export function clockwiseHashDistance(
  fromHash: HashValue,
  toHash: HashValue,
): number {
  assertHash(fromHash);
  assertHash(toHash);
  return (toHash - fromHash + HASH_SPACE_SIZE) % HASH_SPACE_SIZE;
}

export interface RingCoordinates {
  readonly x: number;
  readonly y: number;
}

/** Math coordinates with zero at twelve o'clock, positive y up and angles clockwise. */
export function ringCoordinates(
  angleRadians: number,
  radius: number,
): RingCoordinates {
  if (!Number.isFinite(radius) || radius < 0)
    throw new RangeError("Radius must be finite and nonnegative");
  const angle = normalizeRadians(angleRadians);
  return { x: radius * Math.sin(angle), y: radius * Math.cos(angle) };
}
