import { createSimulation } from "../../simulation";
import {
  active,
  done,
  FAILOVER,
  HOOK,
  LOOKUP,
  MISS,
  MODULO,
  staggered,
  VIRTUAL,
} from "../../choreography/production";

export const simulation = createSimulation();
export const modulo = simulation.scenarios.moduloFailure;
export const ringFailure = simulation.scenarios.ringFailure;
export const virtualScaling = simulation.scenarios.virtualNodeScaling;
export const exampleKey = modulo.before.keys.find((key) => key.hash === 4)!;
export const exampleRow = modulo.beforeLayout.rows.find(
  (row) => row.id === exampleKey.id,
)!;
export const remainingModuloKeys = modulo.before.keys.filter(
  (key) => key.id !== exampleKey.id,
);
export const moduloKeyCues = new Map(
  remainingModuloKeys.map((key, index) => [
    key.id,
    staggered(
      MODULO.expansion,
      index,
      remainingModuloKeys.length,
      29,
      "cubicInOut",
    ),
  ]),
);

const relocation = modulo.redistribution.changes.filter(
  (change) => change.physicalServerChanged,
);
const reassignShows = [3, 2].map((hash) =>
  relocation.find((change) => change.before.keyHash === hash)!,
);
const prioritized = [
  ...reassignShows,
  ...relocation.filter((change) => !reassignShows.includes(change)),
];
export const moduloMoves = prioritized.map((change, index) => ({
  change,
  cue:
    [MISS.healthyA, MISS.healthyC][index] ??
    staggered(
      MISS.remainingMoves,
      index - 2,
      prioritized.length - 2,
      18,
      "quintInOut",
    ),
}));

export const lookupPaths = ringFailure.beforeLayout.lookupPaths;
export const lookupCues = new Map(
  lookupPaths.map((path, index) => [
    path.keyId,
    [LOOKUP.k1, LOOKUP.k2, LOOKUP.k3, LOOKUP.k4, LOOKUP.k5][index]!,
  ]),
);
export const failoverRoutes = ringFailure.redistribution.affectedKeyIds.map(
  (id, index, ids) => ({
    oldPath: ringFailure.beforeLayout.lookupPaths.find(
      (path) => path.keyId === id,
    )!,
    newPath: ringFailure.afterLayout.lookupPaths.find(
      (path) => path.keyId === id,
    )!,
    cue: staggered(FAILOVER.extension, index, ids.length, 98, "linear"),
  }),
);
export const virtualArrival = new Map(
  virtualScaling.before.ringTokens.map((token, index, tokens) => [
    token.id,
    staggered(VIRTUAL.reveal, index, tokens.length, 20, "cubicOut"),
  ]),
);
export const joinedArrival = new Map(
  virtualScaling.redistribution.addedTokens.map((token, index, tokens) => [
    token.id,
    staggered(VIRTUAL.join, index, tokens.length, 27, "cubicOut"),
  ]),
);

export function hookMembership(frame: number) {
  if (frame < HOOK.failure.start || done(frame, HOOK.reset))
    return ringFailure.before.physicalServers;
  return ringFailure.after.physicalServers;
}

export function completedModuloMoves(frame: number) {
  return moduloMoves.filter((move) => done(frame, move.cue));
}

export function activeModuloMoves(frame: number) {
  return moduloMoves.filter(
    (move) => active(frame, move.cue) && !done(frame, move.cue),
  );
}

export function confirmedLookups(frame: number) {
  return lookupPaths.filter((path) => done(frame, lookupCues.get(path.keyId)!));
}
