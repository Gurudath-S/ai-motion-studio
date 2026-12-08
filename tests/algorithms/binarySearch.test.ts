import { expect, it, vi } from "vitest";
import { lowerBound } from "../../src/algorithms/binarySearch.ts";

it("finds the first qualifying element, including exact matches", () => {
  const values = [10, 20, 20, 35];
  const valueOf = (value: number) => value;
  expect(
    [0, 10, 19, 20, 21, 35, 36].map((target) =>
      lowerBound(values, target, valueOf),
    ),
  ).toEqual([0, 0, 1, 1, 3, 3, 4]);
  expect(lowerBound([], 1, valueOf)).toBe(0);
});

it("only reads a logarithmic number of token positions", () => {
  const values = Array.from({ length: 65_536 }, (_, hash) => ({ hash }));
  const hashOf = vi.fn((item: { hash: number }) => item.hash);
  expect(lowerBound(values, 33_108.5, hashOf)).toBe(33_109);
  expect(hashOf.mock.calls.length).toBeLessThanOrEqual(17);
});
