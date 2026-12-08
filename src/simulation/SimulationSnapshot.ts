import type { ConsistentHashRing } from "../algorithms/consistentHashRing.ts";
import { routeModuloKeys } from "../algorithms/moduloRouter.ts";
import type {
  DataKey,
  OwnershipInterval,
  PhysicalServer,
  RingTopology,
  RoutingAssignment,
} from "../algorithms/types.ts";
import { assertId } from "../algorithms/validation.ts";

export type RoutingStrategy = "modulo" | "consistent-hashing";

export interface SimulationSnapshot<
  Strategy extends RoutingStrategy = RoutingStrategy,
> extends RingTopology {
  readonly id: string;
  readonly routingStrategy: Strategy;
  readonly keys: readonly DataKey[];
  readonly assignments: readonly RoutingAssignment[];
  readonly ownershipIntervals: readonly OwnershipInterval[];
}

export const SNAPSHOT_IDS = Object.freeze([
  "MODULO_BEFORE_FAILURE",
  "MODULO_AFTER_FAILURE",
  "RING_INITIAL",
  "RING_AFTER_B_FAILURE",
  "VIRTUAL_RING_INITIAL",
  "VIRTUAL_RING_AFTER_D_JOIN",
] as const);

export type EducationalSnapshotId = (typeof SNAPSHOT_IDS)[number];

function freezeKeys(keys: readonly DataKey[]): readonly DataKey[] {
  return Object.freeze(
    keys.map(({ id, label, hash }) => Object.freeze({ id, label, hash })),
  );
}

export function createModuloSnapshot(
  id: string,
  physicalServers: readonly PhysicalServer[],
  keys: readonly DataKey[],
): SimulationSnapshot<"modulo"> {
  assertId(id, "Snapshot");
  return Object.freeze({
    id,
    routingStrategy: "modulo",
    physicalServers: Object.freeze(
      physicalServers.map(({ id, label }) => Object.freeze({ id, label })),
    ),
    ringTokens: Object.freeze([]),
    keys: freezeKeys(keys),
    assignments: routeModuloKeys(keys, physicalServers),
    ownershipIntervals: Object.freeze([]),
  });
}

export function createRingSnapshot(
  id: string,
  ring: ConsistentHashRing,
  keys: readonly DataKey[],
): SimulationSnapshot<"consistent-hashing"> {
  assertId(id, "Snapshot");
  return Object.freeze({
    id,
    routingStrategy: "consistent-hashing",
    ...ring.snapshot(),
    keys: freezeKeys(keys),
    assignments: ring.routeKeys(keys),
    ownershipIntervals: ring.ownershipIntervals(),
  });
}
