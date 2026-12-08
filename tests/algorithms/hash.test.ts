import { describe, expect, it } from "vitest";
import {
  createHashedKey,
  createInjectedKey,
  fnv1a32,
  MAX_HASH,
  routeModuloKey,
} from "../../src/algorithms/index.ts";

describe("FNV-1a 32-bit", () => {
  it.each([
    ["", 0x811c9dc5],
    ["a", 0xe40c292c],
    ["foo", 0xa9f37ed7],
    ["foobar", 0xbf9cf968],
    ["hello", 0x4f9f2cab],
    ["é", 0x1e9de8c1],
    ["☃🍵", 0x77052353],
    ["a\0b", 0x10f3abd2],
  ])("matches the UTF-8 reference value for %j", (value, expected) => {
    expect(fnv1a32(value)).toBe(expected);
  });

  it("is unsigned and independent of order and server membership", () => {
    const ids = ["request-A", "request-B", "request-C", "λ", "🏷"];
    const forward = ids.map(fnv1a32);
    const reverse = [...ids].reverse().map(fnv1a32).reverse();
    expect(reverse).toEqual(forward);
    expect(
      forward.every(
        (hash) => Number.isInteger(hash) && hash >= 0 && hash <= MAX_HASH,
      ),
    ).toBe(true);
    const key = createHashedKey(ids[0]!, "Display label");
    expect(key.hash).toBe(forward[0]);
    expect(routeModuloKey(key, [{ id: "A", label: "A" }]).keyHash).toBe(
      key.hash,
    );
    expect(routeModuloKey(key, []).keyHash).toBe(key.hash);
  });

  it("supports explicit injected hashes and custom hash functions", () => {
    const fromFnv = createHashedKey("A");
    const injected = createInjectedKey("A", "A", 0);
    const custom = createHashedKey("A", "A", { hash: () => MAX_HASH });
    expect(fromFnv.hash).toBe(fnv1a32("A"));
    expect(injected.hash).toBe(0);
    expect(custom.hash).toBe(MAX_HASH);
    expect(() => createInjectedKey("A", "A", -1)).toThrow(RangeError);
    expect(() => createHashedKey("A", "A", { hash: () => NaN })).toThrow(
      RangeError,
    );
  });
});
