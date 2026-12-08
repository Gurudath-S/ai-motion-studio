import {
  FULL_TURN_RADIANS,
  HASH_SPACE_SIZE,
  MAX_HASH,
} from "../algorithms/hashSpace.ts";
import type {
  EducationalSnapshotId,
  SimulationSnapshot,
} from "./SimulationSnapshot.ts";
import { createRedistributionData } from "./presentation/RedistributionData.ts";
import { simulateModuloFailure } from "./scenarios/moduloFailure.ts";
import { simulateConsistentHashingFailure } from "./scenarios/consistentHashingFailure.ts";
import { simulateVirtualNodeScaling } from "./scenarios/virtualNodeScaling.ts";

export function createSimulation() {
  const moduloFailure = simulateModuloFailure();
  const ringFailure = simulateConsistentHashingFailure();
  const virtualNodeScaling = simulateVirtualNodeScaling();
  const virtualNodeReset = createRedistributionData(
    ringFailure.after,
    virtualNodeScaling.before,
    "topology-reset",
  );

  const snapshots = Object.freeze({
    MODULO_BEFORE_FAILURE: moduloFailure.before,
    MODULO_AFTER_FAILURE: moduloFailure.after,
    RING_INITIAL: ringFailure.before,
    RING_AFTER_B_FAILURE: ringFailure.after,
    VIRTUAL_RING_INITIAL: virtualNodeScaling.before,
    VIRTUAL_RING_AFTER_D_JOIN: virtualNodeScaling.after,
  } satisfies Record<EducationalSnapshotId, SimulationSnapshot>);

  const hashSpace = Object.freeze({
    size: HASH_SPACE_SIZE,
    maxHash: MAX_HASH,
    fullTurnDegrees: 360,
    fullTurnRadians: FULL_TURN_RADIANS,
    zeroAngleAt: "12 o'clock",
    direction: "clockwise",
  } as const);

  const sceneRegistry = Object.freeze({
    hook: Object.freeze({
      initialTopology: ringFailure.before,
      failure: ringFailure.redistribution,
    }),
    "modulo-routing": Object.freeze({
      snapshot: moduloFailure.before,
      layout: moduloFailure.beforeLayout,
    }),
    "cache-misses": moduloFailure,
    "ring-morph": Object.freeze({
      hashSpace,
      initialLayout: ringFailure.beforeLayout,
    }),
    "clockwise-lookup": Object.freeze({
      snapshot: ringFailure.before,
      layout: ringFailure.beforeLayout,
    }),
    failover: ringFailure,
    "virtual-nodes": Object.freeze({
      ...virtualNodeScaling,
      reset: Object.freeze({
        fromSnapshotId: ringFailure.after.id,
        toSnapshotId: virtualNodeScaling.before.id,
        redistribution: virtualNodeReset,
      }),
    }),
  });

  return Object.freeze({
    snapshots,
    scenarios: Object.freeze({
      moduloFailure,
      ringFailure,
      virtualNodeScaling,
      virtualNodeReset,
    }),
    sceneRegistry,
  });
}

export type EducationalSimulation = ReturnType<typeof createSimulation>;
export type SimulationSceneId = keyof EducationalSimulation["sceneRegistry"];
