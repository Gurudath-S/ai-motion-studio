import {
  assertHash,
  clockwiseHashDistance,
  HASH_SPACE_SIZE,
} from "./hashSpace.ts";
import type {
  HashValue,
  OwnershipInterval,
  PhysicalServer,
  RingToken,
  ServerId,
} from "./types.ts";

/** Input is a validated ring in ascending hash order. */
export function ownershipIntervals(
  sortedTokens: readonly RingToken[],
): readonly OwnershipInterval[] {
  return Object.freeze(
    sortedTokens.map((token, index) => {
      const previous =
        sortedTokens[(index + sortedTokens.length - 1) % sortedTokens.length]!;
      const coversEntireRing = sortedTokens.length === 1;
      const size = coversEntireRing
        ? HASH_SPACE_SIZE
        : clockwiseHashDistance(previous.hash, token.hash);
      return Object.freeze({
        tokenId: token.id,
        serverId: token.serverId,
        startHashExclusive: previous.hash,
        endHashInclusive: token.hash,
        wrapsAround: previous.hash > token.hash,
        coversEntireRing,
        hashSpaceSize: size,
        fractionOfRing: size / HASH_SPACE_SIZE,
      });
    }),
  );
}

export function ownsHash(
  interval: OwnershipInterval,
  hash: HashValue,
): boolean {
  assertHash(hash);
  const afterStart = hash > interval.startHashExclusive;
  const beforeEnd = hash <= interval.endHashInclusive;
  return (
    interval.coversEntireRing ||
    (interval.wrapsAround ? afterStart || beforeEnd : afterStart && beforeEnd)
  );
}

export interface ServerOwnership {
  readonly serverId: ServerId;
  readonly tokenCount: number;
  readonly hashSpaceSize: number;
  readonly fractionOfRing: number;
}

export function aggregateOwnership(
  servers: readonly PhysicalServer[],
  intervals: readonly OwnershipInterval[],
): readonly ServerOwnership[] {
  const totals = new Map(
    servers.map((server) => [server.id, { count: 0, size: 0 }]),
  );
  for (const interval of intervals) {
    const total = totals.get(interval.serverId);
    if (!total)
      throw new Error(
        `Ownership interval references unknown server ${interval.serverId}`,
      );
    total.count++;
    total.size += interval.hashSpaceSize;
  }
  return Object.freeze(
    servers.map((server) => {
      const total = totals.get(server.id)!;
      return Object.freeze({
        serverId: server.id,
        tokenCount: total.count,
        hashSpaceSize: total.size,
        fractionOfRing: total.size / HASH_SPACE_SIZE,
      });
    }),
  );
}
