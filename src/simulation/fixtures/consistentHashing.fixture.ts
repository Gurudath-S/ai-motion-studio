import { createInjectedKey } from "../../algorithms/hash.ts";
import { degreesToHash } from "../../algorithms/hashSpace.ts";
import type { RingToken } from "../../algorithms/types.ts";
import { SERVER_A, SERVER_B, SERVER_C } from "./modulo.fixture.ts";

/** Explicit illustration inputs. Hashing these token IDs is a separate operation. */
export function tokenAtDegrees(
  id: string,
  serverId: string,
  degrees: number,
  isVirtual: boolean,
): RingToken {
  return Object.freeze({
    id,
    serverId,
    hash: degreesToHash(degrees),
    isVirtual,
  });
}

export const INITIAL_RING_TOKENS = Object.freeze([
  tokenAtDegrees("A", SERVER_A.id, 0, false),
  tokenAtDegrees("B", SERVER_B.id, 120, false),
  tokenAtDegrees("C", SERVER_C.id, 240, false),
]);

export const RING_KEYS = Object.freeze(
  [35, 80, 160, 210, 310].map((angle, index) => {
    const id = `K${index + 1}`;
    return createInjectedKey(id, id, degreesToHash(angle));
  }),
);
