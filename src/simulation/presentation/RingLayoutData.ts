import {
  hashToDegrees,
  hashToRadians,
  hashToNormalizedPosition,
  ringCoordinates,
} from "../../algorithms/hashSpace.ts";
import type { RingCoordinates } from "../../algorithms/hashSpace.ts";
import { aggregateOwnership } from "../../algorithms/ownership.ts";
import type { ServerOwnership } from "../../algorithms/ownership.ts";
import type {
  DataKey,
  HashValue,
  PhysicalServer,
  RingToken,
  ServerId,
} from "../../algorithms/types.ts";
import type { SimulationSnapshot } from "../SimulationSnapshot.ts";
import { createLookupPath } from "./LookupPathData.ts";
import type { LookupPathData } from "./LookupPathData.ts";
import { createOwnershipSector } from "./OwnershipSectorData.ts";
import type { OwnershipSectorData } from "./OwnershipSectorData.ts";

export interface RingPosition extends RingCoordinates {
  readonly normalizedPosition: number;
  readonly angleRadians: number;
  readonly angleDegrees: number;
}

export interface RingLayoutData {
  readonly snapshotId: string;
  readonly physicalServers: readonly PhysicalServer[];
  readonly tokens: readonly (RingToken & RingPosition)[];
  readonly keys: readonly (DataKey & RingPosition)[];
  readonly lookupPaths: readonly LookupPathData[];
  readonly ownershipIntervals: readonly OwnershipSectorData[];
  readonly serverDistribution: readonly (ServerOwnership & {
    readonly keyCount: number;
  })[];
}

function position(hash: HashValue): RingPosition {
  const angleRadians = hashToRadians(hash);
  return {
    ...ringCoordinates(angleRadians, 1),
    normalizedPosition: hashToNormalizedPosition(hash),
    angleRadians,
    angleDegrees: hashToDegrees(hash),
  };
}

export function createRingLayout(
  snapshot: SimulationSnapshot<"consistent-hashing">,
): RingLayoutData {
  const keyCounts = new Map<ServerId, number>();
  const lookupPaths: LookupPathData[] = [];
  for (const assignment of snapshot.assignments) {
    if (assignment.serverId !== null) {
      keyCounts.set(
        assignment.serverId,
        (keyCounts.get(assignment.serverId) ?? 0) + 1,
      );
    }
    const path = createLookupPath(assignment);
    if (path) lookupPaths.push(path);
  }
  return Object.freeze({
    snapshotId: snapshot.id,
    physicalServers: snapshot.physicalServers,
    tokens: Object.freeze(
      snapshot.ringTokens.map((token) =>
        Object.freeze({ ...token, ...position(token.hash) }),
      ),
    ),
    keys: Object.freeze(
      snapshot.keys.map((key) =>
        Object.freeze({ ...key, ...position(key.hash) }),
      ),
    ),
    lookupPaths: Object.freeze(lookupPaths),
    ownershipIntervals: Object.freeze(
      snapshot.ownershipIntervals.map(createOwnershipSector),
    ),
    serverDistribution: Object.freeze(
      aggregateOwnership(
        snapshot.physicalServers,
        snapshot.ownershipIntervals,
      ).map((ownership) =>
        Object.freeze({
          ...ownership,
          keyCount: keyCounts.get(ownership.serverId) ?? 0,
        }),
      ),
    ),
  });
}
