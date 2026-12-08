import { lowerBound } from "./binarySearch.ts";
import { assertHash } from "./hashSpace.ts";
import { aggregateOwnership, ownershipIntervals } from "./ownership.ts";
import type { ServerOwnership } from "./ownership.ts";
import type {
  DataKey,
  HashValue,
  OwnershipInterval,
  PhysicalServer,
  RingToken,
  RingTopology,
  RoutingAssignment,
  ServerId,
  TokenId,
} from "./types.ts";
import { assertId, indexById } from "./validation.ts";

const tokenHash = (token: RingToken) => token.hash;

export class ConsistentHashRing {
  readonly physicalServers: readonly PhysicalServer[];
  readonly ringTokens: readonly RingToken[];

  constructor(
    servers: readonly PhysicalServer[] = [],
    tokens: readonly RingToken[] = [],
  ) {
    const byServer = indexById(servers, (server) => server.id, "server");
    indexById(tokens, (token) => token.id, "token");
    const hashes = new Set<HashValue>();
    for (const token of tokens) {
      assertHash(token.hash);
      if (!byServer.has(token.serverId))
        throw new Error(
          `Token ${token.id} references unknown server ${token.serverId}`,
        );
      if (hashes.has(token.hash))
        throw new Error(`Duplicate token hash: ${token.hash}`);
      if (typeof token.isVirtual !== "boolean")
        throw new TypeError(`Token ${token.id} requires a virtual-node flag`);
      hashes.add(token.hash);
    }
    this.physicalServers = Object.freeze(
      servers.map(({ id, label }) => Object.freeze({ id, label })),
    );
    this.ringTokens = Object.freeze(
      tokens
        .map(({ id, serverId, hash, isVirtual }) =>
          Object.freeze({ id, serverId, hash, isVirtual }),
        )
        .sort((a, b) => a.hash - b.hash),
    );
    Object.freeze(this);
  }

  snapshot(): RingTopology {
    return Object.freeze({
      physicalServers: this.physicalServers,
      ringTokens: this.ringTokens,
    });
  }

  addServer(
    server: PhysicalServer,
    tokens: readonly RingToken[] = [],
  ): ConsistentHashRing {
    if (tokens.some((token) => token.serverId !== server.id)) {
      throw new Error(
        `Tokens added with server ${server.id} must belong to that server`,
      );
    }
    return new ConsistentHashRing(
      [...this.physicalServers, server],
      [...this.ringTokens, ...tokens],
    );
  }

  removeServer(id: ServerId): ConsistentHashRing {
    if (!this.physicalServers.some((server) => server.id === id))
      throw new Error(`Unknown server: ${id}`);
    return new ConsistentHashRing(
      this.physicalServers.filter((server) => server.id !== id),
      this.ringTokens.filter((token) => token.serverId !== id),
    );
  }

  addToken(token: RingToken): ConsistentHashRing {
    return new ConsistentHashRing(this.physicalServers, [
      ...this.ringTokens,
      token,
    ]);
  }

  removeToken(id: TokenId): ConsistentHashRing {
    if (!this.ringTokens.some((token) => token.id === id))
      throw new Error(`Unknown token: ${id}`);
    return new ConsistentHashRing(
      this.physicalServers,
      this.ringTokens.filter((token) => token.id !== id),
    );
  }

  successor(hash: HashValue): RingToken | null {
    assertHash(hash);
    const index = lowerBound(this.ringTokens, hash, tokenHash);
    return this.ringTokens[index] ?? this.ringTokens[0] ?? null;
  }

  routeKey(key: DataKey): RoutingAssignment {
    assertId(key.id, "Key");
    const token = this.successor(key.hash);
    const source = { keyId: key.id, keyHash: key.hash };
    return token
      ? Object.freeze({
          ...source,
          serverId: token.serverId,
          tokenId: token.id,
          tokenHash: token.hash,
        })
      : Object.freeze({ ...source, serverId: null });
  }

  routeKeys(keys: readonly DataKey[]): readonly RoutingAssignment[] {
    indexById(keys, (key) => key.id, "key");
    return Object.freeze(keys.map((key) => this.routeKey(key)));
  }

  ownershipIntervals(): readonly OwnershipInterval[] {
    return ownershipIntervals(this.ringTokens);
  }

  serverOwnership(): readonly ServerOwnership[] {
    return aggregateOwnership(this.physicalServers, this.ownershipIntervals());
  }
}
