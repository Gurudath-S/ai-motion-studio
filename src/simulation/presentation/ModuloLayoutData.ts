import { moduloServerIndex } from "../../algorithms/moduloRouter.ts";
import type { DataKey, KeyId, ServerId } from "../../algorithms/types.ts";
import type { SimulationSnapshot } from "../SimulationSnapshot.ts";

export interface ServerIndexEntry {
  readonly index: number;
  readonly serverId: ServerId;
  readonly label: string;
}

export interface ModuloKeyRow extends DataKey {
  readonly remainder: number | null;
  readonly serverId: ServerId | null;
  readonly expression: string;
}

export interface ModuloLayoutData {
  readonly snapshotId: string;
  readonly divisor: number;
  readonly hashExpression: string;
  readonly orderedServerIds: readonly ServerId[];
  readonly serverIndexMapping: readonly ServerIndexEntry[];
  readonly rows: readonly ModuloKeyRow[];
  readonly buckets: readonly (ServerIndexEntry & {
    readonly keyIds: readonly KeyId[];
  })[];
}

export function createModuloLayout(
  snapshot: SimulationSnapshot<"modulo">,
): ModuloLayoutData {
  const { physicalServers, keys, assignments } = snapshot;
  const divisor = physicalServers.length;
  const byKey = new Map(
    assignments.map((assignment) => [assignment.keyId, assignment]),
  );
  const serverIndexMapping = physicalServers.map(({ id, label }, index) =>
    Object.freeze({ index, serverId: id, label }),
  );
  const bucketKeys: KeyId[][] = serverIndexMapping.map(() => []);
  const rows = keys.map((key) => {
    const remainder = moduloServerIndex(key.hash, divisor);
    const assignment = byKey.get(key.id)!;
    if (remainder !== null) bucketKeys[remainder]!.push(key.id);
    return Object.freeze({
      ...key,
      remainder,
      serverId: assignment.serverId,
      expression:
        remainder === null
          ? "Unassigned"
          : `${key.hash} % ${divisor} = ${remainder}`,
    });
  });
  return Object.freeze({
    snapshotId: snapshot.id,
    divisor,
    hashExpression: "hash(key) % numberOfServers",
    orderedServerIds: Object.freeze(physicalServers.map((server) => server.id)),
    serverIndexMapping: Object.freeze(serverIndexMapping),
    rows: Object.freeze(rows),
    buckets: Object.freeze(
      serverIndexMapping.map((entry) =>
        Object.freeze({
          ...entry,
          keyIds: Object.freeze(bucketKeys[entry.index]!),
        }),
      ),
    ),
  });
}
