import { compareRouting } from "../../algorithms/routingDiff.ts";
import type { RoutingComparison } from "../../algorithms/routingDiff.ts";
import type { PhysicalServer, RingToken } from "../../algorithms/types.ts";
import type { SimulationSnapshot } from "../SimulationSnapshot.ts";
import { createOwnershipSector } from "./OwnershipSectorData.ts";
import type { OwnershipSectorData } from "./OwnershipSectorData.ts";

export type TopologyChangeKind =
  "server-removal" | "server-addition" | "topology-reset";

export interface TokenChange {
  readonly before: RingToken;
  readonly after: RingToken;
}

export interface RedistributionData extends RoutingComparison {
  readonly kind: TopologyChangeKind;
  readonly addedServers: readonly PhysicalServer[];
  readonly removedServers: readonly PhysicalServer[];
  readonly addedTokens: readonly RingToken[];
  readonly removedTokens: readonly RingToken[];
  readonly unchangedTokens: readonly RingToken[];
  readonly modifiedTokens: readonly TokenChange[];
  readonly changedExistingTokenPositions: number;
  readonly formerOwnershipIntervals: readonly OwnershipSectorData[];
  readonly newlyCapturedOwnershipIntervals: readonly OwnershipSectorData[];
}

export function createRedistributionData(
  before: SimulationSnapshot,
  after: SimulationSnapshot,
  kind: TopologyChangeKind,
): RedistributionData {
  const comparison = compareRouting(before, after);
  const previousServers = new Set(
    before.physicalServers.map((server) => server.id),
  );
  const nextServers = new Set(after.physicalServers.map((server) => server.id));
  const previousTokens = new Map(
    before.ringTokens.map((token) => [token.id, token]),
  );
  const nextTokens = new Set(after.ringTokens.map((token) => token.id));
  const addedTokens: RingToken[] = [];
  const unchangedTokens: RingToken[] = [];
  const modifiedTokens: TokenChange[] = [];

  for (const token of after.ringTokens) {
    const previous = previousTokens.get(token.id);
    if (!previous) {
      addedTokens.push(token);
    } else if (
      previous.hash === token.hash &&
      previous.serverId === token.serverId &&
      previous.isVirtual === token.isVirtual
    ) {
      unchangedTokens.push(token);
    } else {
      modifiedTokens.push(Object.freeze({ before: previous, after: token }));
    }
  }

  const removedTokens = before.ringTokens.filter(
    (token) => !nextTokens.has(token.id),
  );
  const removedTokenIds = new Set(removedTokens.map((token) => token.id));
  const addedTokenIds = new Set(addedTokens.map((token) => token.id));

  return Object.freeze({
    ...comparison,
    kind,
    addedServers: Object.freeze(
      after.physicalServers.filter((server) => !previousServers.has(server.id)),
    ),
    removedServers: Object.freeze(
      before.physicalServers.filter((server) => !nextServers.has(server.id)),
    ),
    addedTokens: Object.freeze(addedTokens),
    removedTokens: Object.freeze(removedTokens),
    unchangedTokens: Object.freeze(unchangedTokens),
    modifiedTokens: Object.freeze(modifiedTokens),
    changedExistingTokenPositions: modifiedTokens.filter(
      (change) => change.before.hash !== change.after.hash,
    ).length,
    formerOwnershipIntervals: Object.freeze(
      before.ownershipIntervals
        .filter((interval) => removedTokenIds.has(interval.tokenId))
        .map(createOwnershipSector),
    ),
    newlyCapturedOwnershipIntervals: Object.freeze(
      after.ownershipIntervals
        .filter((interval) => addedTokenIds.has(interval.tokenId))
        .map(createOwnershipSector),
    ),
  });
}
