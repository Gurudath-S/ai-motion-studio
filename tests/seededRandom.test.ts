import { describe, expect, it } from "vitest";
import { deriveSeed, SeededRandom } from "../src/animation/seededRandom";

describe("seeded randomness", () => {
  const sequence = (seed: number) =>
    new SeededRandom(seed).array(100, (source) => source.float());
  it("reproduces the same sequence and differs for different seeds", () => {
    expect(sequence(42)).toEqual(sequence(42));
    expect(sequence(42)).not.toEqual(sequence(43));
    expect(sequence(42)[0]).toBe(0.6011037519201636);
  });

  it("keeps generated scalars and vectors in their requested ranges", () => {
    const source = new SeededRandom(42);
    expect(
      source
        .array(500, (rng) => rng.range(-3, 7))
        .every((v) => v >= -3 && v < 7),
    ).toBe(true);
    const integers = source.array(500, (rng) => rng.int(3, 5));
    expect(new Set(integers)).toEqual(new Set([3, 4, 5]));
    expect(
      source
        .vector2(0.2, 0.4)
        .toArray()
        .every((v) => v >= 0.2 && v < 0.4),
    ).toBe(true);
    expect(
      source
        .vector3(0.2, 0.4)
        .toArray()
        .every((v) => v >= 0.2 && v < 0.4),
    ).toBe(true);
    expect(() => source.range(3, 2)).toThrow(RangeError);
    expect(() => source.int(0.1, 1)).toThrow(RangeError);
  });

  it("derives stable object seeds independent of evaluation order", () => {
    expect(deriveSeed(42, "particle", 0)).toBe(deriveSeed(42, "particle", 0));
    expect(deriveSeed(42, "particle", 0)).not.toBe(
      deriveSeed(42, "particle", "0"),
    );
    const sample = (index: number) =>
      sequence(deriveSeed(42, "particle", index));
    const ascending = [0, 1, 2].map(sample);
    expect([2, 1, 0].map(sample).reverse()).toEqual(ascending);
  });
});
