import { expect, it } from "vitest";
import {
  createInjectedKey,
  MAX_HASH,
  moduloServerIndex,
  routeModuloKey,
  routeModuloKeys,
} from "../../src/algorithms/index.ts";

const key = createInjectedKey("key", "Key", 5);
const servers = [
  { id: "C", label: "C" },
  { id: "A", label: "A" },
  { id: "B", label: "B" },
];

it("routes according to the caller's server order", () => {
  expect(moduloServerIndex(5, 3)).toBe(2);
  expect(moduloServerIndex(MAX_HASH, 4)).toBe(3);
  expect(routeModuloKey(key, servers).serverId).toBe("B");
  expect(routeModuloKey(key, [...servers].reverse()).serverId).toBe("C");
});

it("returns an explicit unassigned result for zero servers", () => {
  expect(moduloServerIndex(5, 0)).toBeNull();
  expect(routeModuloKeys([key], [])).toEqual([
    { keyId: "key", keyHash: 5, serverId: null },
  ]);
  expect(routeModuloKeys([], servers)).toEqual([]);
});

it("rejects invalid inputs and duplicate identities", () => {
  expect(() => moduloServerIndex(5, -1)).toThrow(RangeError);
  expect(() => routeModuloKey({ ...key, hash: NaN }, [])).toThrow(RangeError);
  expect(() => routeModuloKey(key, [servers[0]!, servers[0]!])).toThrow(
    /duplicate server/i,
  );
  expect(() => routeModuloKeys([key, key], servers)).toThrow(/duplicate key/i);
});
