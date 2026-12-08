import { describe, expect, it } from "vitest";
import {
  ConsistentHashRing,
  HASH_SPACE_SIZE,
} from "../../src/algorithms/index.ts";
import {
  createSimulation,
  simulateVirtualNodeScaling,
} from "../../src/simulation/index.ts";

describe("the illustrative virtual-node scaling", () => {
  const { before, after, beforeLayout, afterLayout, redistribution } =
    simulateVirtualNodeScaling();

  it("establishes nine illustrative tokens with correct parent servers and initial assignments", () => {
    expect(before.physicalServers).toHaveLength(3);
    expect(before.ringTokens).toHaveLength(9);
    expect(
      beforeLayout.tokens.map((token) => [
        token.id,
        token.serverId,
        token.isVirtual,
      ]),
    ).toEqual([
      ["A1", "A", true],
      ["B1", "B", true],
      ["C1", "C", true],
      ["A2", "A", true],
      ["B2", "B", true],
      ["C2", "C", true],
      ["A3", "A", true],
      ["B3", "B", true],
      ["C3", "C", true],
    ]);
    expect(
      before.assignments.map((assignment) => [
        assignment.tokenId,
        assignment.serverId,
      ]),
    ).toEqual([
      ["B1", "B"],
      ["C1", "C"],
      ["B2", "B"],
      ["A3", "A"],
      ["C3", "C"],
    ]);
    expect(
      beforeLayout.serverDistribution.map((server) => server.keyCount),
    ).toEqual([1, 2, 2]);
    for (const server of beforeLayout.serverDistribution) {
      expect(server.tokenCount).toBe(3);
      expect(server.fractionOfRing).toBeCloseTo(1 / 3, 8);
    }
  });

  it("adds D's tokens without moving any old token or key and only reassigns K1", () => {
    expect(after.physicalServers.map((server) => server.id)).toEqual([
      "A",
      "B",
      "C",
      "D",
    ]);
    expect(after.ringTokens).toHaveLength(12);
    expect(after.ringTokens.filter((token) => token.serverId !== "D")).toEqual(
      before.ringTokens,
    );
    expect(after.keys).toEqual(before.keys);
    expect(
      after.assignments.map((assignment) => [
        assignment.tokenId,
        assignment.serverId,
      ]),
    ).toEqual([
      ["D1", "D"],
      ["C1", "C"],
      ["B2", "B"],
      ["A3", "A"],
      ["C3", "C"],
    ]);
    expect(redistribution.affectedKeyIds).toEqual(["K1"]);
    expect(redistribution.unaffectedKeyIds).toEqual(["K2", "K3", "K4", "K5"]);
    expect(redistribution.summary).toMatchObject({
      totalKeys: 5,
      reassignedKeys: 1,
      unchangedKeys: 4,
      changedHashPositions: 0,
      changedTokenAssignments: 1,
      redistributionPercentage: 20,
    });
    expect(redistribution.changedExistingTokenPositions).toBe(0);
    expect(redistribution.unchangedTokens).toEqual(before.ringTokens);
    expect(
      afterLayout.serverDistribution.reduce(
        (sum, server) => sum + server.hashSpaceSize,
        0,
      ),
    ).toBe(HASH_SPACE_SIZE);
  });

  it("derives all newly captured intervals from D's clockwise predecessor relationships", () => {
    expect(redistribution.addedServers.map((server) => server.id)).toEqual([
      "D",
    ]);
    expect(redistribution.addedTokens.map((token) => token.id)).toEqual([
      "D1",
      "D2",
      "D3",
    ]);
    expect(redistribution.newlyCapturedOwnershipIntervals).toEqual([
      expect.objectContaining({
        tokenId: "D1",
        startAngleDegrees: expect.closeTo(5, 6),
        endAngleDegrees: expect.closeTo(40, 6),
      }),
      expect.objectContaining({
        tokenId: "D2",
        startAngleDegrees: expect.closeTo(125, 6),
        endAngleDegrees: expect.closeTo(150, 6),
      }),
      expect.objectContaining({
        tokenId: "D3",
        startAngleDegrees: expect.closeTo(285, 6),
        endAngleDegrees: expect.closeTo(300, 6),
      }),
    ]);
  });

  it("drops every token belonging to a removed physical server", () => {
    const reduced = new ConsistentHashRing(
      after.physicalServers,
      after.ringTokens,
    ).removeServer("D");
    expect(reduced.ringTokens).toEqual(before.ringTokens);
    expect(reduced.routeKeys(after.keys)).toEqual(before.assignments);
  });

  it("marks the restoration and replacement of the previous topology as a reset", () => {
    const scene = createSimulation().sceneRegistry["virtual-nodes"];
    expect(scene.reset.fromSnapshotId).toBe("RING_AFTER_B_FAILURE");
    expect(scene.reset.toSnapshotId).toBe("VIRTUAL_RING_INITIAL");
    expect(scene.reset.redistribution.kind).toBe("topology-reset");
    expect(
      scene.reset.redistribution.addedServers.map((server) => server.id),
    ).toEqual(["B"]);
    expect(scene.reset.redistribution.addedTokens).toHaveLength(9);
    expect(
      scene.reset.redistribution.removedTokens.map((token) => token.id),
    ).toEqual(["A", "C"]);
  });
});
