import type { RoutingComparison } from "../algorithms/routingDiff.ts";
import type { KeyId, ServerId } from "../algorithms/types.ts";

export const COLD_CACHE_ASSUMPTIONS = Object.freeze({
  previousCacheContainsValue: true,
  destinationCacheContainsValue: false,
  cacheMissMayFetchFromDatabase: true,
} as const);

export interface PotentialCacheMiss {
  readonly keyId: KeyId;
  readonly previousCacheServerId: ServerId;
  readonly newCacheServerId: ServerId;
  readonly potentialDatabaseRequest: true;
  readonly previousServerRemoved: boolean;
  readonly previousServerHealthy: boolean;
}

export function modelPotentialCacheMisses(comparison: RoutingComparison) {
  const keys: PotentialCacheMiss[] = [];
  for (const change of comparison.changes) {
    if (
      change.physicalServerChanged &&
      change.before.serverId !== null &&
      change.after.serverId !== null
    ) {
      const previousServerHealthy = change.previousServerAvailable === true;
      keys.push(
        Object.freeze({
          keyId: change.keyId,
          previousCacheServerId: change.before.serverId,
          newCacheServerId: change.after.serverId,
          potentialDatabaseRequest: true,
          previousServerRemoved: !previousServerHealthy,
          previousServerHealthy,
        }),
      );
    }
  }
  return Object.freeze({
    assumptions: COLD_CACHE_ASSUMPTIONS,
    keys: Object.freeze(keys),
  });
}
