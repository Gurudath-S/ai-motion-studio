import {
  clockwiseHashDistance,
  hashToDegrees,
  hashToRadians,
  ringCoordinates,
} from "../../algorithms/hashSpace.ts";
import type { RingCoordinates } from "../../algorithms/hashSpace.ts";
import type {
  HashValue,
  KeyId,
  RoutingAssignment,
  ServerId,
  TokenId,
} from "../../algorithms/types.ts";

export interface LookupPathData {
  readonly keyId: KeyId;
  readonly startHash: HashValue;
  readonly endHash: HashValue;
  readonly startAngleDegrees: number;
  readonly endAngleDegrees: number;
  readonly clockwiseSweepDegrees: number;
  readonly wrapsAround: boolean;
  readonly destinationTokenId: TokenId;
  readonly destinationServerId: ServerId;
}

export function createLookupPath(
  assignment: RoutingAssignment,
): LookupPathData | null {
  if (assignment.tokenId === undefined) return null;

  const startHash = assignment.keyHash;
  const endHash = assignment.tokenHash;
  const distance = clockwiseHashDistance(startHash, endHash);
  return Object.freeze({
    keyId: assignment.keyId,
    startHash,
    endHash,
    startAngleDegrees: hashToDegrees(startHash),
    endAngleDegrees: hashToDegrees(endHash),
    clockwiseSweepDegrees: hashToDegrees(distance),
    wrapsAround: endHash < startHash,
    destinationTokenId: assignment.tokenId,
    destinationServerId: assignment.serverId,
  });
}

export function sampleClockwiseArc(
  path: LookupPathData,
  progress: number,
  radius: number,
): RingCoordinates {
  if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
    throw new RangeError("Arc progress must be between 0 and 1");
  }
  if (progress === 1)
    return ringCoordinates(hashToRadians(path.endHash), radius);
  const start = hashToRadians(path.startHash);
  const sweep = hashToRadians(
    clockwiseHashDistance(path.startHash, path.endHash),
  );
  return ringCoordinates(start + sweep * progress, radius);
}
