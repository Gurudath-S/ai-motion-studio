import { describe, expect, it } from "vitest";
import {
  clockwiseHashDistance,
  degreesToHash,
  FULL_TURN_RADIANS,
  HASH_SPACE_SIZE,
  hashToDegrees,
  hashToNormalizedPosition,
  hashToRadians,
  MAX_HASH,
  normalizeDegrees,
  normalizeRadians,
  ringCoordinates,
} from "../../src/algorithms/index.ts";

describe("unsigned 32-bit hash space", () => {
  it("maps the cardinal points and keeps the maximum strictly below a full turn", () => {
    expect(HASH_SPACE_SIZE).toBe(4_294_967_296);
    expect(MAX_HASH).toBe(4_294_967_295);
    for (const [fraction, degrees] of [
      [0, 0],
      [0.25, 90],
      [0.5, 180],
      [0.75, 270],
    ] as const) {
      const hash = HASH_SPACE_SIZE * fraction;
      expect(hashToNormalizedPosition(hash)).toBe(fraction);
      expect(hashToDegrees(hash)).toBe(degrees);
      expect(hashToRadians(hash)).toBeCloseTo(FULL_TURN_RADIANS * fraction, 14);
      expect(degreesToHash(degrees)).toBe(hash);
    }
    expect(hashToDegrees(MAX_HASH)).toBeLessThan(360);
    expect(hashToDegrees(MAX_HASH)).toBeCloseTo(360, 6);
    expect(hashToRadians(MAX_HASH)).toBeLessThan(FULL_TURN_RADIANS);
  });

  it("normalizes negative and multi-turn angles and floors the quantized positions", () => {
    expect(normalizeDegrees(-90)).toBe(270);
    expect(normalizeDegrees(1080 + 5)).toBe(5);
    expect(normalizeDegrees(-360)).toBe(0);
    expect(normalizeRadians(-Math.PI / 2)).toBeCloseTo((3 * Math.PI) / 2, 14);
    expect(normalizeRadians(4 * Math.PI)).toBe(0);
    expect(degreesToHash(-50)).toBe(degreesToHash(310));
    expect(degreesToHash(720)).toBe(0);
    for (const degrees of [5, 35, 80, 120, 160, 210, 240, 310, 359.99]) {
      const quantized = hashToDegrees(degreesToHash(degrees));
      expect(quantized).toBeLessThanOrEqual(degrees);
      expect(degrees - quantized).toBeLessThan(360 / HASH_SPACE_SIZE + 1e-12);
    }
    expect(degreesToHash(hashToDegrees(MAX_HASH))).toBe(MAX_HASH);
  });

  it("uses clockwise modular distance even when the other direction is shorter", () => {
    expect(clockwiseHashDistance(MAX_HASH, 0)).toBe(1);
    expect(clockwiseHashDistance(0, MAX_HASH)).toBe(MAX_HASH);
    expect(clockwiseHashDistance(123, 123)).toBe(0);
    expect(
      hashToDegrees(
        clockwiseHashDistance(degreesToHash(35), degreesToHash(240)),
      ),
    ).toBeCloseTo(205, 6);
    expect(
      hashToDegrees(clockwiseHashDistance(degreesToHash(310), 0)),
    ).toBeCloseTo(50, 6);
  });

  it.each([-1, MAX_HASH + 1, 1.1, NaN, Infinity, -Infinity])(
    "rejects invalid hash %s",
    (hash) => {
      expect(() => hashToDegrees(hash)).toThrow(RangeError);
      expect(() => clockwiseHashDistance(0, hash)).toThrow(RangeError);
      expect(() => clockwiseHashDistance(hash, 0)).toThrow(RangeError);
    },
  );

  it("rejects nonfinite angles and invalid radii", () => {
    expect(() => degreesToHash(NaN)).toThrow(RangeError);
    expect(() => normalizeRadians(Infinity)).toThrow(RangeError);
    expect(() => ringCoordinates(0, -1)).toThrow(RangeError);
    expect(() => ringCoordinates(0, Infinity)).toThrow(RangeError);
  });
});
