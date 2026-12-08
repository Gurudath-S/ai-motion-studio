import { assertHash } from "./hashSpace.ts";
import type {
  DataKey,
  HashValue,
  ModuloAssignment,
  PhysicalServer,
} from "./types.ts";
import { assertId, indexById } from "./validation.ts";

export function moduloServerIndex(
  hash: HashValue,
  serverCount: number,
): number | null {
  assertHash(hash);
  if (!Number.isSafeInteger(serverCount) || serverCount < 0) {
    throw new RangeError("Modulo server count must be a nonnegative integer");
  }
  return serverCount === 0 ? null : hash % serverCount;
}

function assign(
  key: DataKey,
  servers: readonly PhysicalServer[],
): ModuloAssignment {
  const index = moduloServerIndex(key.hash, servers.length);
  return Object.freeze({
    keyId: key.id,
    keyHash: key.hash,
    serverId: index === null ? null : servers[index]!.id,
  });
}

export function routeModuloKey(
  key: DataKey,
  servers: readonly PhysicalServer[],
): ModuloAssignment {
  assertId(key.id, "Key");
  indexById(servers, (server) => server.id, "server");
  return assign(key, servers);
}

export function routeModuloKeys(
  keys: readonly DataKey[],
  servers: readonly PhysicalServer[],
): readonly ModuloAssignment[] {
  indexById(servers, (server) => server.id, "server");
  indexById(keys, (key) => key.id, "key");
  return Object.freeze(keys.map((key) => assign(key, servers)));
}
