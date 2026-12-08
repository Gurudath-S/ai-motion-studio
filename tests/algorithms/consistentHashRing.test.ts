import { describe, expect, it } from "vitest";
import {
  ConsistentHashRing,
  createInjectedKey,
  HASH_SPACE_SIZE,
  MAX_HASH,
  ownsHash,
} from "../../src/algorithms/index.ts";
import type { RingToken } from "../../src/algorithms/index.ts";

const a = { id: "A", label: "A" };
const b = { id: "B", label: "B" };
const c = { id: "C", label: "C" };
const a1 = { id: "A1", serverId: "A", hash: 10, isVirtual: false };
const b1 = { id: "B1", serverId: "B", hash: 200, isVirtual: false };
const c1 = { id: "C1", serverId: "C", hash: 500, isVirtual: false };

describe("consistent hashing", () => {
  it("sorts tokens and returns the inclusive clockwise successor", () => {
    const ring = new ConsistentHashRing([b, a, c], [c1, b1, a1]);
    expect(ring.ringTokens.map((token) => token.id)).toEqual([
      "A1",
      "B1",
      "C1",
    ]);
    expect(ring.physicalServers.map((server) => server.id)).toEqual([
      "B",
      "A",
      "C",
    ]);
    expect(
      [0, 10, 11, 199, 200, 201, 500, 501, MAX_HASH].map(
        (hash) => ring.successor(hash)?.id,
      ),
    ).toEqual(["A1", "A1", "B1", "B1", "B1", "C1", "C1", "A1", "A1"]);
  });

  it("treats equal key hashes as distinct records with one destination", () => {
    const ring = new ConsistentHashRing([a, b], [a1, b1]);
    const keys = [
      createInjectedKey("one", "one", 30),
      createInjectedKey("two", "two", 30),
    ];
    expect(ring.routeKeys(keys)).toEqual([
      {
        keyId: "one",
        keyHash: 30,
        serverId: "B",
        tokenId: "B1",
        tokenHash: 200,
      },
      {
        keyId: "two",
        keyHash: 30,
        serverId: "B",
        tokenId: "B1",
        tokenHash: 200,
      },
    ]);
  });

  it("handles empty rings and single-token rings", () => {
    const empty = new ConsistentHashRing([a]);
    expect(empty.successor(22)).toBeNull();
    expect(empty.routeKey(createInjectedKey("k", "k", 22))).toEqual({
      keyId: "k",
      keyHash: 22,
      serverId: null,
    });
    expect(empty.ownershipIntervals()).toEqual([]);
    expect(() => empty.successor(-1)).toThrow(RangeError);
    const ring = empty.addToken(a1);
    expect(
      [0, 9, 10, 11, MAX_HASH].map((hash) => ring.successor(hash)?.id),
    ).toEqual(Array(5).fill("A1"));
    expect(ring.ownershipIntervals()[0]).toMatchObject({
      startHashExclusive: 10,
      endHashInclusive: 10,
      wrapsAround: false,
      coversEntireRing: true,
      hashSpaceSize: HASH_SPACE_SIZE,
      fractionOfRing: 1,
    });
    expect(ownsHash(ring.ownershipIntervals()[0]!, MAX_HASH)).toBe(true);
  });

  it("validates token hashes, IDs and parent server membership", () => {
    expect(() => new ConsistentHashRing([a, a])).toThrow(/duplicate server/i);
    expect(
      () => new ConsistentHashRing([a], [a1, { ...a1, hash: 11 }]),
    ).toThrow(/duplicate token ID/i);
    expect(
      () => new ConsistentHashRing([a, b], [a1, { ...b1, hash: 10 }]),
    ).toThrow(/duplicate token hash/i);
    expect(() => new ConsistentHashRing([a], [b1])).toThrow(/unknown server/i);
    expect(() => new ConsistentHashRing([a], [{ ...a1, id: " " }])).toThrow(
      /nonempty/i,
    );
    expect(() => new ConsistentHashRing([a], [{ ...a1, hash: 10.5 }])).toThrow(
      RangeError,
    );
  });

  it("copies inputs and creates new immutable topology snapshots for updates", () => {
    const token = { ...a1 };
    const server = { ...a };
    const ring = new ConsistentHashRing([server], [token]);
    server.label = "Edited";
    token.hash = 999;
    const before = ring.snapshot();
    const after = ring.addServer(b, [b1]).removeToken("A1").addToken(a1);
    expect(before.physicalServers[0]).toEqual(a);
    expect(before.ringTokens).toEqual([a1]);
    expect(after.snapshot().ringTokens).toEqual([a1, b1]);
    expect(after.removeServer("B").snapshot()).toEqual(before);
    expect(Reflect.set(before.ringTokens[0]!, "hash", 1)).toBe(false);
    expect(Object.isFrozen(before.ringTokens)).toBe(true);
    expect(() => ring.addServer(b, [{ ...b1, serverId: "A" }])).toThrow(
      /belong/,
    );
    expect(() => ring.removeToken("missing")).toThrow(/unknown token/i);
    expect(() => ring.removeServer("missing")).toThrow(/unknown server/i);
  });
});

describe("ownership intervals", () => {
  it("covers both sides of the seam without overlap and uses exclusive starts", () => {
    const ring = new ConsistentHashRing([a, b, c], [a1, b1, c1]);
    const intervals = ring.ownershipIntervals();
    expect(intervals[0]).toMatchObject({
      tokenId: "A1",
      startHashExclusive: 500,
      endHashInclusive: 10,
      wrapsAround: true,
      coversEntireRing: false,
      hashSpaceSize: HASH_SPACE_SIZE - 490,
    });
    expect(intervals[1]).toMatchObject({
      tokenId: "B1",
      startHashExclusive: 10,
      endHashInclusive: 200,
      wrapsAround: false,
      hashSpaceSize: 190,
    });
    expect(
      intervals.reduce((sum, interval) => sum + interval.hashSpaceSize, 0),
    ).toBe(HASH_SPACE_SIZE);
    for (const hash of [0, 9, 10, 11, 199, 200, 201, 499, 500, 501, MAX_HASH]) {
      expect(
        intervals
          .filter((interval) => ownsHash(interval, hash))
          .map((interval) => interval.tokenId),
      ).toEqual([ring.successor(hash)?.id]);
    }
  });

  it("counts one position for adjacent hashes at either end of the seam", () => {
    const ring = new ConsistentHashRing(
      [a, b, c],
      [
        { ...a1, hash: 0 },
        { ...b1, hash: 1 },
        { ...c1, hash: MAX_HASH },
      ],
    );
    const intervals = ring.ownershipIntervals();
    expect(intervals.map((interval) => interval.hashSpaceSize)).toEqual([
      1,
      1,
      HASH_SPACE_SIZE - 2,
    ]);
    expect(
      intervals.filter((interval) => ownsHash(interval, 0))[0]?.tokenId,
    ).toBe("A1");
    expect(
      intervals.filter((interval) => ownsHash(interval, MAX_HASH))[0]?.tokenId,
    ).toBe("C1");
  });

  it("aggregates multiple token intervals by physical server, including tokenless servers", () => {
    const tokens: RingToken[] = [
      { ...a1, hash: 0 },
      { ...b1, hash: HASH_SPACE_SIZE / 4 },
      { ...a1, id: "A2", hash: HASH_SPACE_SIZE / 2, isVirtual: true },
    ];
    const ring = new ConsistentHashRing([a, b, c], tokens);
    expect(ring.serverOwnership()).toEqual([
      {
        serverId: "A",
        tokenCount: 2,
        hashSpaceSize: (3 * HASH_SPACE_SIZE) / 4,
        fractionOfRing: 0.75,
      },
      {
        serverId: "B",
        tokenCount: 1,
        hashSpaceSize: HASH_SPACE_SIZE / 4,
        fractionOfRing: 0.25,
      },
      { serverId: "C", tokenCount: 0, hashSpaceSize: 0, fractionOfRing: 0 },
    ]);
  });
});
