import { DEFAULT_HASH } from "./hash.ts";
import type { HashFunction } from "./hash.ts";
import { assertHash } from "./hashSpace.ts";
import type { RingToken, ServerId } from "./types.ts";
import { assertId } from "./validation.ts";

/** The ring applies its ordinary collision policy when these tokens are added. */
export function createVirtualTokens(
  serverId: ServerId,
  count: number,
  hashFunction: HashFunction = DEFAULT_HASH,
): readonly RingToken[] {
  assertId(serverId, "Server");
  if (!Number.isSafeInteger(count) || count < 1 || count > 0xffff_ffff) {
    throw new RangeError("Virtual token count must be a positive array length");
  }
  return Object.freeze(
    Array.from({ length: count }, (_, replicaIndex) => {
      const id = `${serverId}#${replicaIndex}`;
      const hash = hashFunction.hash(id);
      assertHash(hash);
      return Object.freeze({ id, serverId, hash, isVirtual: true });
    }),
  );
}
