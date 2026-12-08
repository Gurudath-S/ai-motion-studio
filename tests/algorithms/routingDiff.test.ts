import { describe, expect, it } from "vitest";
import {
  compareRouting,
  ConsistentHashRing,
  createInjectedKey,
} from "../../src/algorithms/index.ts";
import type { RoutingState } from "../../src/algorithms/index.ts";
import {
  createModuloSnapshot,
  createRingSnapshot,
  simulateModuloFailure,
} from "../../src/simulation/index.ts";

const a = { id: "A", label: "A" };
const key = createInjectedKey("k", "k", 10);

describe("routing comparison", () => {
  it("joins by key ID even when snapshots are shuffled", () => {
    const { before, after } = simulateModuloFailure();
    const shuffled = {
      ...after,
      keys: [...after.keys].reverse(),
      assignments: [...after.assignments].reverse(),
    };
    expect(compareRouting(before, shuffled)).toEqual(
      compareRouting(before, after),
    );
  });

  it("separates token changes, changed hash positions and physical routing changes", () => {
    const first = new ConsistentHashRing(
      [a],
      [{ id: "A1", serverId: a.id, hash: 100, isVirtual: true }],
    );
    const next = first.addToken({
      id: "A2",
      serverId: a.id,
      hash: 50,
      isVirtual: true,
    });
    const before = createRingSnapshot("first", first, [key]);
    const after = createRingSnapshot("next", next, [key]);
    const comparison = compareRouting(before, after);
    expect(comparison.changes[0]).toMatchObject({
      physicalServerChanged: false,
      tokenChanged: true,
      hashPositionChanged: false,
    });
    expect(comparison.summary).toMatchObject({
      reassignedKeys: 0,
      unchangedKeys: 1,
      changedTokenAssignments: 1,
    });
    const changedHash = createRingSnapshot("edited key", first, [
      { ...key, hash: 11 },
    ]);
    expect(compareRouting(before, changedHash).summary).toMatchObject({
      reassignedKeys: 0,
      changedHashPositions: 1,
      changedTokenAssignments: 0,
    });
  });

  it("reports transitions to and from unassigned without inventing a prior server", () => {
    const assigned = createModuloSnapshot("assigned", [a], [key]);
    const unassigned = createModuloSnapshot("unassigned", [], [key]);
    expect(compareRouting(unassigned, assigned).summary).toMatchObject({
      reassignedKeys: 1,
      reassignedFromUnassigned: 1,
      reassignedFromFailedServers: 0,
      reassignedFromHealthyServers: 0,
    });
    expect(compareRouting(assigned, unassigned).summary).toMatchObject({
      reassignedKeys: 1,
      reassignedFromFailedServers: 1,
    });
    expect(compareRouting(unassigned, unassigned).summary).toMatchObject({
      reassignedKeys: 0,
      unchangedKeys: 1,
    });
    const noKeys = createModuloSnapshot("empty", [], []);
    expect(compareRouting(noKeys, noKeys).summary).toMatchObject({
      totalKeys: 0,
      redistributionFraction: 0,
      redistributionPercentage: 0,
    });
  });

  it("rejects missing, duplicate or mismatched assignments and different populations", () => {
    const before = createModuloSnapshot("before", [a], [key]);
    const assignment = before.assignments[0]!;
    const check = (after: RoutingState) => compareRouting(before, after);
    expect(() => check({ ...before, assignments: [] })).toThrow(
      /missing assignment/i,
    );
    expect(() =>
      check({ ...before, assignments: [assignment, assignment] }),
    ).toThrow(/duplicate assignment/i);
    expect(() => check({ ...before, keys: [key, key] })).toThrow(
      /duplicate key/i,
    );
    expect(() =>
      check({ ...before, assignments: [{ ...assignment, keyHash: 80 }] }),
    ).toThrow(/hash does not match/i);
    expect(() =>
      check({ ...before, assignments: [{ ...assignment, keyId: "new" }] }),
    ).toThrow(/unknown key/i);
    expect(() =>
      check({
        ...before,
        assignments: [{ ...assignment, serverId: "missing" }],
      }),
    ).toThrow(/unknown server/i);
    expect(() =>
      check(
        createModuloSnapshot(
          "different ID",
          [a],
          [{ ...key, id: "different" }],
        ),
      ),
    ).toThrow(/identical key populations/i);
    expect(() => check(createModuloSnapshot("removed key", [a], []))).toThrow(
      /identical key populations/i,
    );
    expect(() =>
      check(
        createModuloSnapshot("added key", [a], [key, { ...key, id: "new" }]),
      ),
    ).toThrow(/identical key populations/i);
  });

  it("rejects token references inconsistent with the supplied topology", () => {
    const ring = new ConsistentHashRing(
      [a],
      [{ id: "A1", serverId: a.id, hash: 100, isVirtual: true }],
    );
    const state = createRingSnapshot("ring", ring, [key]);
    const assignment = state.assignments[0]!;
    expect(() =>
      compareRouting(state, {
        ...state,
        assignments: [
          { ...assignment, serverId: a.id, tokenId: "missing", tokenHash: 100 },
        ],
      }),
    ).toThrow(/does not match topology/i);
    expect(() =>
      compareRouting(state, {
        ...state,
        assignments: [{ keyId: key.id, keyHash: key.hash, serverId: null }],
      }),
    ).toThrow(/missing token assignment/i);
  });
});
