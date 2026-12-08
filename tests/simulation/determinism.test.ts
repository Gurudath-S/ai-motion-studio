import { readdirSync, readFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  compareRouting,
  ConsistentHashRing,
  createHashedKey,
  createVirtualTokens,
} from "../../src/algorithms/index.ts";
import { PRODUCTION_TIMELINE, VIDEO } from "../../src/config/video.config";
import {
  createRingSnapshot,
  createSimulation,
  simulateConsistentHashingFailure,
  simulateModuloFailure,
  simulateVirtualNodeScaling,
  SNAPSHOT_IDS,
} from "../../src/simulation/index.ts";

describe("deterministic simulation", () => {
  it("repeats the same logical results and allows independent scenario evaluation in arbitrary order", () => {
    const first = createSimulation();
    expect(createSimulation()).toEqual(first);
    const scaling = simulateVirtualNodeScaling();
    const failover = simulateConsistentHashingFailure();
    const modulo = simulateModuloFailure();
    expect({ modulo, failover, scaling }).toEqual({
      modulo: first.scenarios.moduloFailure,
      failover: first.scenarios.ringFailure,
      scaling: first.scenarios.virtualNodeScaling,
    });
    expect(Object.keys(first.snapshots)).toEqual(SNAPSHOT_IDS);
    expect(
      Object.values(first.snapshots).map((snapshot) => snapshot.id),
    ).toEqual(SNAPSHOT_IDS);
    expect(JSON.stringify(createSimulation())).toBe(JSON.stringify(first));
  });

  it("defensively copies inputs and protects earlier snapshots and adapters against mutation", () => {
    const simulation = createSimulation();
    const before = simulation.snapshots.RING_INITIAL;
    expect(Object.isFrozen(before.keys)).toBe(true);
    expect(Reflect.set(before.keys[0]!, "hash", 9)).toBe(false);
    expect(Reflect.set(before.assignments[0]!, "serverId", "X")).toBe(false);
    expect(Reflect.set(before.ownershipIntervals[0]!, "hashSpaceSize", 0)).toBe(
      false,
    );
    expect(
      Object.isFrozen(
        simulation.sceneRegistry["clockwise-lookup"].layout.tokens[0],
      ),
    ).toBe(true);
    expect(
      Object.isFrozen(
        simulation.scenarios.ringFailure.redistribution.changes[0]!.after,
      ),
    ).toBe(true);
    const input = { ...before.keys[0]! };
    const ring = new ConsistentHashRing(
      before.physicalServers,
      before.ringTokens,
    );
    const snapshot = createRingSnapshot("custom", ring, [input]);
    input.hash = 0;
    expect(snapshot.keys[0]).toEqual(before.keys[0]);
    expect(before).toEqual(createSimulation().snapshots.RING_INITIAL);
  });

  it("registers every Phase 1 scene without changing timeline ownership", () => {
    const { sceneRegistry } = createSimulation();
    expect(Object.keys(sceneRegistry)).toEqual(
      PRODUCTION_TIMELINE.map((scene) => scene.id),
    );
    expect(VIDEO.fps).toBe(60);
    expect(VIDEO.durationSeconds).toBe(53);
    expect(
      PRODUCTION_TIMELINE.map(({ startFrame, endFrame }) => [
        startFrame,
        endFrame,
      ]),
    ).toEqual([
      [0, 300],
      [300, 720],
      [720, 1260],
      [1260, 1620],
      [1620, 2220],
      [2220, 2760],
      [2760, 3180],
    ]);
    expect(sceneRegistry["ring-morph"].hashSpace).toMatchObject({
      size: 2 ** 32,
      direction: "clockwise",
      zeroAngleAt: "12 o'clock",
    });
  });

  it("keeps the algorithm and simulation import graphs independent of rendering", () => {
    expect("window" in globalThis).toBe(false);
    expect("document" in globalThis).toBe(false);
    const roots = ["../../src/algorithms", "../../src/simulation"].map((path) =>
      fileURLToPath(new URL(path, import.meta.url)),
    );
    const isInside = (root: string, path: string) => {
      const local = relative(root, path);
      return !!local && !local.startsWith("..") && !isAbsolute(local);
    };
    for (const root of roots) {
      for (const file of readdirSync(root, {
        recursive: true,
        encoding: "utf8",
      })) {
        if (!file.endsWith(".ts")) continue;
        const source = readFileSync(resolve(root, file), "utf8");
        expect(source, file).not.toMatch(/Math\s*\.\s*random\s*\(/);
        for (const imported of ts.preProcessFile(source, true).importedFiles) {
          expect(imported.fileName, file).toMatch(/^\./);
          const dependency = resolve(root, file, "..", imported.fileName);
          const allowedRoots = root === roots[0] ? [root] : roots;
          expect(
            allowedRoots.some((allowed) => isInside(allowed, dependency)),
            `${file} imports ${imported.fileName}`,
          ).toBe(true);
        }
      }
    }
  });

  it("preserves addition and removal invariants across 10,000 computed keys", () => {
    const keys = Array.from({ length: 10_000 }, (_, index) =>
      createHashedKey(`verification-key-${index}`),
    );
    const servers = ["A", "B", "C"].map((id) => ({ id, label: id }));
    const ring = new ConsistentHashRing(
      servers,
      servers.flatMap((server) => createVirtualTokens(server.id, 24)),
    );
    const original = createRingSnapshot("original", ring, keys);
    const reduced = createRingSnapshot("removed", ring.removeServer("B"), keys);
    const expanded = createRingSnapshot(
      "added",
      ring.addServer({ id: "D", label: "D" }, createVirtualTokens("D", 24)),
      keys,
    );
    const removal = compareRouting(original, reduced);
    const addition = compareRouting(original, expanded);

    expect(removal.summary.reassignedKeys).toBeGreaterThan(0);
    expect(addition.summary.reassignedKeys).toBeGreaterThan(0);
    expect(removal.summary.changedHashPositions).toBe(0);
    expect(addition.summary.changedHashPositions).toBe(0);
    expect(
      removal.changes.every(
        (change) =>
          !change.physicalServerChanged || change.before.serverId === "B",
      ),
    ).toBe(true);
    expect(
      addition.changes.every(
        (change) =>
          !change.physicalServerChanged || change.after.serverId === "D",
      ),
    ).toBe(true);
    expect(
      removal.changes.every(
        (change) => !change.tokenChanged || change.before.serverId === "B",
      ),
    ).toBe(true);
    expect(
      addition.changes.every(
        (change) => !change.tokenChanged || change.after.serverId === "D",
      ),
    ).toBe(true);
    expect(reduced.ringTokens).toEqual(
      original.ringTokens.filter((token) => token.serverId !== "B"),
    );
    expect(
      expanded.ringTokens.filter((token) => token.serverId !== "D"),
    ).toEqual(original.ringTokens);
  });
});
