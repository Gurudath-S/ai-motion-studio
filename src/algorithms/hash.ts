import { assertHash } from "./hashSpace.ts";
import type { DataKey, HashValue } from "./types.ts";
import { assertId } from "./validation.ts";

export interface HashFunction {
  hash(value: string): HashValue;
}

const utf8 = new TextEncoder();

/** FNV-1a over UTF-8 bytes, with arithmetic modulo 2^32. */
export function fnv1a32(value: string): HashValue {
  let hash = 2166136261;
  for (const byte of utf8.encode(value)) {
    hash = Math.imul(hash ^ byte, 16777619);
  }
  return hash >>> 0;
}

export const DEFAULT_HASH: HashFunction = Object.freeze({ hash: fnv1a32 });

export function createInjectedKey(
  id: string,
  label: string,
  hash: HashValue,
): DataKey {
  assertId(id, "Key");
  assertHash(hash);
  return Object.freeze({ id, label, hash: hash || 0 });
}

/** Hash the stable key ID. The label is display metadata. */
export function createHashedKey(
  id: string,
  label = id,
  hashFunction: HashFunction = DEFAULT_HASH,
): DataKey {
  assertId(id, "Key");
  return createInjectedKey(id, label, hashFunction.hash(id));
}
