import { expect, it } from "vitest";
import {
  ConsistentHashRing,
  createVirtualTokens,
  fnv1a32,
  MAX_HASH,
} from "../../src/algorithms/index.ts";

it("uses stable, configurable hash inputs for virtual nodes", () => {
  const tokens = createVirtualTokens("East", 3);
  expect(tokens).toEqual(
    ["East#0", "East#1", "East#2"].map((id) => ({
      id,
      serverId: "East",
      hash: fnv1a32(id),
      isVirtual: true,
    })),
  );
  expect(createVirtualTokens("East", 4).slice(0, 3)).toEqual(tokens);
  expect(
    createVirtualTokens("West", 2, { hash: (id) => Number(id.slice(-1)) }).map(
      (token) => token.hash,
    ),
  ).toEqual([0, 1]);
});

it("checks counts and hashes, and rejects collisions when constructing the ring", () => {
  expect(() => createVirtualTokens("", 2)).toThrow(/nonempty/);
  for (const count of [0, -1, 1.5, NaN, Infinity, 2 ** 32]) {
    expect(() => createVirtualTokens("A", count)).toThrow(RangeError);
  }
  expect(() =>
    createVirtualTokens("A", 1, { hash: () => MAX_HASH + 1 }),
  ).toThrow(RangeError);
  const server = { id: "A", label: "Server A" };
  expect(
    () =>
      new ConsistentHashRing(
        [server],
        createVirtualTokens("A", 2, { hash: () => 42 }),
      ),
  ).toThrow(/duplicate token hash/i);
});
