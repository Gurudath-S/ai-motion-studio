import { describe, expect, it } from "vitest";
import {
  active,
  done,
  getActiveCues,
  HOOK,
  LOOKUP,
  productionTimeline,
  progress,
  VIRTUAL,
} from "../../src/choreography/production";
import { REVIEW_FRAMES } from "../../src/choreography/reviewFrames";
import {
  completedModuloMoves,
  confirmedLookups,
  exampleRow,
  failoverRoutes,
  hookMembership,
  modulo,
  virtualScaling,
} from "../../src/scenes/production/model";

describe("production choreography", () => {
  it("assigns all frames to seven non-overlapping scenes with the original cut points", () => {
    const boundaries = [0, 300, 720, 1260, 1620, 2220, 2760, 3180];
    expect(productionTimeline.totalFrames).toBe(3180);
    expect(productionTimeline.fps).toBe(60);
    const ids = productionTimeline.scenes.map((scene) => scene.id);
    expect(new Set(REVIEW_FRAMES).size).toBe(50);
    for (let frame = 0; frame < 3180; frame++) {
      const index = boundaries.findIndex((boundary) => boundary > frame) - 1;
      expect(productionTimeline.sceneAt(frame).id).toBe(ids[index]);
      expect(getActiveCues(frame).length).toBeGreaterThan(0);
    }
  });

  it("uses inclusive starts, exclusive ends and finished arrivals", () => {
    expect(active(179, HOOK.failure)).toBe(false);
    expect(active(180, HOOK.failure)).toBe(true);
    expect(active(210, HOOK.failure)).toBe(false);
    expect(progress(180, HOOK.failure)).toBe(0);
    expect(progress(209, HOOK.failure)).toBe(1);
    expect(done(3178, VIRTUAL.hold)).toBe(false);
    expect(done(3179, VIRTUAL.hold)).toBe(true);
    expect(hookMembership(179).map((server) => server.id)).toEqual([
      "A",
      "B",
      "C",
    ]);
    expect(hookMembership(180).map((server) => server.id)).toEqual(["A", "C"]);
    expect(hookMembership(299).map((server) => server.id)).toEqual([
      "A",
      "B",
      "C",
    ]);
    expect(getActiveCues(2050).find((cue) => cue.id === "k5")?.startFrame).toBe(
      LOOKUP.k5.start,
    );
  });

  it("counts only completed transfers of the Phase 2 fixtures", () => {
    expect(exampleRow).toMatchObject({ remainder: 1, serverId: "B" });
    expect(completedModuloMoves(840)).toHaveLength(0);
    const moves = completedModuloMoves(989);
    expect(moves).toHaveLength(8);
    expect(
      moves
        .slice(0, 2)
        .map(({ change }) => [
          change.before.keyHash,
          change.before.serverId,
          change.after.serverId,
        ]),
    ).toEqual([
      [3, "A", "C"],
      [2, "C", "A"],
    ]);
    expect(modulo.redistribution.summary).toMatchObject({
      unchangedKeys: 4,
      reassignedFromHealthyServers: 4,
    });
    expect(confirmedLookups(1929)).toHaveLength(0);
    expect(confirmedLookups(1930).map((path) => path.keyId)).toEqual(["K1"]);
    expect(
      confirmedLookups(2099).map((path) => path.destinationServerId),
    ).toEqual(["B", "B", "C", "C", "A"]);
    expect(confirmedLookups(2099).at(-1)?.wrapsAround).toBe(true);
  });

  it("extends existing sweeps and derives the virtual join from simulation changes", () => {
    expect(
      failoverRoutes.map(({ oldPath, newPath }) => [
        oldPath.keyId,
        oldPath.destinationServerId,
        newPath.destinationServerId,
        Math.round(newPath.clockwiseSweepDegrees),
      ]),
    ).toEqual([
      ["K1", "B", "C", 205],
      ["K2", "B", "C", 160],
    ]);
    const { redistribution } = virtualScaling;
    expect(redistribution.summary).toMatchObject({
      reassignedKeys: 1,
      unchangedKeys: 4,
      changedHashPositions: 0,
    });
    expect(redistribution.changedExistingTokenPositions).toBe(0);
    expect(
      redistribution.newlyCapturedOwnershipIntervals.map(
        (interval) => interval.tokenId,
      ),
    ).toEqual(["D1", "D2", "D3"]);
  });
});
