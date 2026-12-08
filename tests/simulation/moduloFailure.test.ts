import { describe, expect, it } from "vitest";
import {
  createModuloLayout,
  createModuloSnapshot,
  modelPotentialCacheMisses,
  simulateModuloFailure,
} from "../../src/simulation/index.ts";

describe("the modulo failure fixture", () => {
  const scenario = simulateModuloFailure();
  const {
    before,
    after,
    beforeLayout,
    afterLayout,
    redistribution,
    cacheImpact,
  } = scenario;

  it("routes all fixture keys using the ordered topology before and after B fails", () => {
    expect(beforeLayout.orderedServerIds).toEqual(["A", "B", "C"]);
    expect(afterLayout.orderedServerIds).toEqual(["A", "C"]);
    expect(beforeLayout.buckets.map((bucket) => bucket.keyIds.length)).toEqual([
      4, 4, 4,
    ]);
    expect(before.assignments.map((assignment) => assignment.serverId)).toEqual(
      ["A", "B", "C", "A", "B", "C", "A", "B", "C", "A", "B", "C"],
    );
    expect(after.assignments.map((assignment) => assignment.serverId)).toEqual([
      "A",
      "C",
      "A",
      "C",
      "A",
      "C",
      "A",
      "C",
      "A",
      "C",
      "A",
      "C",
    ]);
    expect(after.keys).toEqual(before.keys);
    expect(before.keys.map((key) => key.label)).toEqual(
      Array.from({ length: 12 }, (_, index) => String(index)),
    );
    expect(afterLayout.rows[7]).toMatchObject({
      id: "M7",
      hash: 7,
      remainder: 1,
      expression: "7 % 2 = 1",
      serverId: "C",
    });
    expect(afterLayout.buckets[1]?.keyIds).toEqual([
      "M1",
      "M3",
      "M5",
      "M7",
      "M9",
      "M11",
    ]);
    expect(
      afterLayout.serverIndexMapping.map((row) => [row.index, row.serverId]),
    ).toEqual([
      [0, "A"],
      [1, "C"],
    ]);
  });

  it("computes who moved and distinguishes failed and surviving previous owners", () => {
    expect(redistribution.summary).toMatchObject({
      totalKeys: 12,
      reassignedKeys: 8,
      unchangedKeys: 4,
      reassignedFromFailedServers: 4,
      reassignedFromHealthyServers: 4,
      changedHashPositions: 0,
      changedTokenAssignments: 0,
    });
    expect(redistribution.summary.redistributionPercentage).toBeCloseTo(
      66.6666667,
      6,
    );
    expect(redistribution.removedServers.map((server) => server.id)).toEqual([
      "B",
    ]);
    expect(redistribution.affectedKeyIds).toEqual([
      "M1",
      "M2",
      "M3",
      "M4",
      "M7",
      "M8",
      "M9",
      "M10",
    ]);
    expect(redistribution.unaffectedKeyIds).toEqual(["M0", "M5", "M6", "M11"]);
  });

  it("models only potential cold-cache misses with previous and new destinations", () => {
    expect(cacheImpact.assumptions).toEqual({
      previousCacheContainsValue: true,
      destinationCacheContainsValue: false,
      cacheMissMayFetchFromDatabase: true,
    });
    expect(cacheImpact.keys.map((key) => key.keyId)).toEqual(
      redistribution.affectedKeyIds,
    );
    expect(
      cacheImpact.keys.filter((key) => key.previousServerRemoved),
    ).toHaveLength(4);
    expect(
      cacheImpact.keys.filter((key) => key.previousServerHealthy),
    ).toHaveLength(4);
    expect(cacheImpact.keys[0]).toMatchObject({
      keyId: "M1",
      previousCacheServerId: "B",
      newCacheServerId: "C",
      potentialDatabaseRequest: true,
    });
    expect(
      modelPotentialCacheMisses({
        ...redistribution,
        changes: redistribution.changes.filter(
          (change) => !change.physicalServerChanged,
        ),
      }).keys,
    ).toEqual([]);
  });

  it("exposes an unassigned presentation state when there are no servers", () => {
    const layout = createModuloLayout(
      createModuloSnapshot("empty topology", [], [before.keys[0]!]),
    );
    expect(layout.divisor).toBe(0);
    expect(layout.buckets).toEqual([]);
    expect(layout.rows[0]).toMatchObject({
      remainder: null,
      serverId: null,
      expression: "Unassigned",
    });
  });
});
