export type ServerId = string;
export type KeyId = string;
export type TokenId = string;
export type HashValue = number;

export interface PhysicalServer {
  readonly id: ServerId;
  readonly label: string;
}

export interface DataKey {
  readonly id: KeyId;
  readonly label: string;
  readonly hash: HashValue;
}

export interface RingToken {
  readonly id: TokenId;
  readonly serverId: ServerId;
  readonly hash: HashValue;
  readonly isVirtual: boolean;
}

interface AssignmentKey {
  readonly keyId: KeyId;
  readonly keyHash: HashValue;
}

export type ModuloAssignment = AssignmentKey & {
  readonly serverId: ServerId | null;
  readonly tokenId?: never;
  readonly tokenHash?: never;
};

export type TokenAssignment = AssignmentKey & {
  readonly serverId: ServerId;
  readonly tokenId: TokenId;
  readonly tokenHash: HashValue;
};

/** Logical routing destination for one key. */
export type RoutingAssignment = ModuloAssignment | TokenAssignment;

export interface OwnershipInterval {
  readonly tokenId: TokenId;
  readonly serverId: ServerId;
  readonly startHashExclusive: HashValue;
  readonly endHashInclusive: HashValue;
  readonly wrapsAround: boolean;
  readonly coversEntireRing: boolean;
  /** Number of distinct hashes in this interval. */
  readonly hashSpaceSize: number;
  readonly fractionOfRing: number;
}

export interface RingTopology {
  readonly physicalServers: readonly PhysicalServer[];
  readonly ringTokens: readonly RingToken[];
}

export interface RoutingState {
  readonly keys: readonly DataKey[];
  readonly physicalServers: readonly PhysicalServer[];
  readonly assignments: readonly RoutingAssignment[];
  readonly ringTokens?: readonly RingToken[];
}
