import { describe, expect, it } from "vitest";
import { HASH_SPACE_SIZE } from "../../src/algorithms/index.ts";
import { simulateConsistentHashingFailure } from "../../src/simulation/index.ts";

describe("the illustrative ring failure", () => {
  const { before, after, beforeLayout, afterLayout, redistribution } =
    simulateConsistentHashingFailure();

  it("assigns all five keys while preserving the survivors and positions after failure", () => {
    expect(before.assignments.map((assignment) => assignment.serverId)).toEqual(
      ["B", "B", "C", "C", "A"],
    );
    expect(after.assignments.map((assignment) => assignment.serverId)).toEqual([
      "C",
      "C",
      "C",
      "C",
      "A",
    ]);
    expect(
      beforeLayout.serverDistribution.map((server) => server.keyCount),
    ).toEqual([1, 2, 2]);
    expect(after.keys).toEqual(before.keys);
    expect(after.ringTokens).toEqual(
      before.ringTokens.filter((token) => token.serverId !== "B"),
    );
    expect(
      afterLayout.ownershipIntervals.reduce(
        (sum, interval) => sum + interval.hashSpaceSize,
        0,
      ),
    ).toBe(HASH_SPACE_SIZE);
    expect(beforeLayout.tokens.map((token) => token.angleDegrees)).toEqual([
      0,
      expect.closeTo(120, 6),
      expect.closeTo(240, 6),
    ]);
  });

  it("identifies dynamically changed keys and the removed token's former interval", () => {
    expect(redistribution.summary).toMatchObject({
      totalKeys: 5,
      reassignedKeys: 2,
      unchangedKeys: 3,
      reassignedFromFailedServers: 2,
      reassignedFromHealthyServers: 0,
      changedHashPositions: 0,
      redistributionPercentage: 40,
    });
    expect(redistribution.affectedKeyIds).toEqual(["K1", "K2"]);
    expect(redistribution.unaffectedKeyIds).toEqual(["K3", "K4", "K5"]);
    expect(redistribution.removedTokens.map((token) => token.id)).toEqual([
      "B",
    ]);
    expect(redistribution.formerOwnershipIntervals).toEqual([
      expect.objectContaining({
        tokenId: "B",
        startAngleDegrees: 0,
        endAngleDegrees: expect.closeTo(120, 6),
      }),
    ]);
    expect(
      redistribution.changes
        .filter((change) => change.physicalServerChanged)
        .every(
          (change) =>
            change.before.serverId === "B" && change.after.serverId === "C",
        ),
    ).toBe(true);
    expect(beforeLayout.lookupPaths.at(-1)).toMatchObject({
      keyId: "K5",
      destinationTokenId: "A",
      wrapsAround: true,
      clockwiseSweepDegrees: expect.closeTo(50, 6),
    });
  });
});
