import { assertHash } from "./hashSpace.ts";
import type { KeyId, RoutingAssignment, RoutingState } from "./types.ts";
import { indexById } from "./validation.ts";

export interface KeyAssignmentChange {
  readonly keyId: KeyId;
  readonly before: RoutingAssignment;
  readonly after: RoutingAssignment;
  readonly physicalServerChanged: boolean;
  readonly tokenChanged: boolean;
  readonly hashPositionChanged: boolean;
  readonly previousServerAvailable: boolean | null;
}

export interface RedistributionSummary {
  readonly totalKeys: number;
  readonly reassignedKeys: number;
  readonly unchangedKeys: number;
  readonly reassignedFromFailedServers: number;
  readonly reassignedFromHealthyServers: number;
  readonly reassignedFromUnassigned: number;
  readonly changedHashPositions: number;
  readonly changedTokenAssignments: number;
  readonly redistributionFraction: number;
  readonly redistributionPercentage: number;
}

export interface RoutingComparison {
  readonly changes: readonly KeyAssignmentChange[];
  readonly affectedKeyIds: readonly KeyId[];
  readonly unaffectedKeyIds: readonly KeyId[];
  readonly summary: RedistributionSummary;
}

function indexState(state: RoutingState) {
  const servers = indexById(
    state.physicalServers,
    (server) => server.id,
    "server",
  );
  const keys = indexById(state.keys, (key) => key.id, "key");
  const assignments = indexById(
    state.assignments,
    (assignment) => assignment.keyId,
    "assignment",
  );
  const tokens =
    state.ringTokens &&
    indexById(state.ringTokens, (token) => token.id, "token");

  const tokenHashes = new Set<number>();
  for (const token of tokens?.values() ?? []) {
    assertHash(token.hash);
    if (!servers.has(token.serverId))
      throw new Error(`Unknown server for token: ${token.id}`);
    if (tokenHashes.has(token.hash))
      throw new Error(`Duplicate token hash: ${token.hash}`);
    tokenHashes.add(token.hash);
  }

  for (const [keyId, assignment] of assignments) {
    const key = keys.get(keyId);
    if (!key) throw new Error(`Assignment for unknown key: ${keyId}`);
    assertHash(key.hash);
    if (assignment.keyHash !== key.hash)
      throw new Error(`Assignment hash does not match key: ${keyId}`);
    if (assignment.serverId !== null && !servers.has(assignment.serverId)) {
      throw new Error(
        `Assignment references unknown server: ${assignment.serverId}`,
      );
    }
    const { tokenId, tokenHash, serverId } = assignment;
    if (tokenId === undefined && tokenHash === undefined) {
      if (tokens?.size)
        throw new Error(`Missing token assignment for key: ${keyId}`);
    } else {
      if (
        typeof tokenId !== "string" ||
        !tokenId.trim() ||
        tokenHash === undefined ||
        serverId === null
      ) {
        throw new Error(`Invalid token assignment for key: ${keyId}`);
      }
      assertHash(tokenHash);
      const token = tokens?.get(tokenId);
      if (
        tokens &&
        (!token || token.hash !== tokenHash || token.serverId !== serverId)
      ) {
        throw new Error(`Assignment token does not match topology: ${tokenId}`);
      }
    }
  }

  for (const keyId of keys.keys()) {
    if (!assignments.has(keyId))
      throw new Error(`Missing assignment for key: ${keyId}`);
  }

  return { servers, assignments };
}

function copyAssignment(assignment: RoutingAssignment): RoutingAssignment {
  const { keyId, keyHash, serverId, tokenId, tokenHash } = assignment;
  return tokenId === undefined
    ? Object.freeze({ keyId, keyHash, serverId })
    : Object.freeze({ keyId, keyHash, serverId, tokenId, tokenHash });
}

/** Requires an identical key population. Output order follows the before assignments. */
export function compareRouting(
  before: RoutingState,
  after: RoutingState,
): RoutingComparison {
  const previous = indexState(before);
  const next = indexState(after);
  if (
    previous.assignments.size !== next.assignments.size ||
    [...previous.assignments.keys()].some((id) => !next.assignments.has(id))
  ) {
    throw new Error("Routing comparisons require identical key populations");
  }

  let reassignedFromFailedServers = 0;
  let reassignedFromHealthyServers = 0;
  let reassignedFromUnassigned = 0;
  let changedHashPositions = 0;
  let changedTokenAssignments = 0;
  const affectedKeyIds: KeyId[] = [];
  const unaffectedKeyIds: KeyId[] = [];
  const changes = before.assignments.map((assignment) => {
    const updated = next.assignments.get(assignment.keyId)!;
    const physicalServerChanged = assignment.serverId !== updated.serverId;
    const tokenChanged = assignment.tokenId !== updated.tokenId;
    const hashPositionChanged = assignment.keyHash !== updated.keyHash;
    const previousServerAvailable =
      assignment.serverId === null
        ? null
        : next.servers.has(assignment.serverId);
    if (physicalServerChanged) {
      affectedKeyIds.push(assignment.keyId);
      if (previousServerAvailable === null) reassignedFromUnassigned++;
      else if (previousServerAvailable) reassignedFromHealthyServers++;
      else reassignedFromFailedServers++;
    } else {
      unaffectedKeyIds.push(assignment.keyId);
    }
    changedHashPositions += Number(hashPositionChanged);
    changedTokenAssignments += Number(tokenChanged);
    return Object.freeze({
      keyId: assignment.keyId,
      before: copyAssignment(assignment),
      after: copyAssignment(updated),
      physicalServerChanged,
      tokenChanged,
      hashPositionChanged,
      previousServerAvailable,
    });
  });

  const totalKeys = changes.length;
  const reassignedKeys = affectedKeyIds.length;
  const redistributionFraction =
    totalKeys === 0 ? 0 : reassignedKeys / totalKeys;
  return Object.freeze({
    changes: Object.freeze(changes),
    affectedKeyIds: Object.freeze(affectedKeyIds),
    unaffectedKeyIds: Object.freeze(unaffectedKeyIds),
    summary: Object.freeze({
      totalKeys,
      reassignedKeys,
      unchangedKeys: unaffectedKeyIds.length,
      reassignedFromFailedServers,
      reassignedFromHealthyServers,
      reassignedFromUnassigned,
      changedHashPositions,
      changedTokenAssignments,
      redistributionFraction,
      redistributionPercentage: redistributionFraction * 100,
    }),
  });
}
