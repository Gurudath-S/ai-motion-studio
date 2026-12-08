import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { createSimulation } from "../src/simulation/index.ts";
import type { RingLayoutData } from "../src/simulation/index.ts";

const { values } = parseArgs({ options: { json: { type: "boolean" } } });
const simulation = createSimulation();
const { moduloFailure, ringFailure, virtualNodeScaling, virtualNodeReset } =
  simulation.scenarios;

console.log("Modulo routing with B removed");
const newRows = new Map(
  moduloFailure.afterLayout.rows.map((row) => [row.id, row]),
);
console.table(
  moduloFailure.redistribution.changes.map((change) => ({
    key: change.keyId,
    hash: change.before.keyHash,
    before: change.before.serverId,
    after: change.after.serverId,
    calculation: newRows.get(change.keyId)!.expression,
    changed: change.physicalServerChanged,
  })),
);
console.log("Initial and surviving server index mappings");
console.table([
  ...moduloFailure.beforeLayout.serverIndexMapping.map((entry) => ({
    topology: "Initial",
    ...entry,
  })),
  ...moduloFailure.afterLayout.serverIndexMapping.map((entry) => ({
    topology: "After B failure",
    ...entry,
  })),
]);

function printRing(layout: RingLayoutData): void {
  console.log(`\n${layout.snapshotId}`);
  console.table(
    layout.lookupPaths.map((path) => ({
      key: path.keyId,
      startDegrees: path.startAngleDegrees.toFixed(6),
      token: path.destinationTokenId,
      server: path.destinationServerId,
      endDegrees: path.endAngleDegrees.toFixed(6),
      clockwiseDegrees: path.clockwiseSweepDegrees.toFixed(6),
      wraps: path.wrapsAround,
    })),
  );
  console.table(
    layout.ownershipIntervals.map((interval) => ({
      token: interval.tokenId,
      server: interval.serverId,
      startExclusive: interval.startAngleDegrees.toFixed(6),
      endInclusive: interval.endAngleDegrees.toFixed(6),
      wraps: interval.wrapsAround,
      hashes: interval.hashSpaceSize,
    })),
  );
  console.table(
    layout.serverDistribution.map((distribution) => ({
      server: distribution.serverId,
      tokens: distribution.tokenCount,
      ownedPercentage: (distribution.fractionOfRing * 100).toFixed(2),
      fixtureKeys: distribution.keyCount,
    })),
  );
}

printRing(ringFailure.beforeLayout);
printRing(ringFailure.afterLayout);
printRing(virtualNodeScaling.beforeLayout);
printRing(virtualNodeScaling.afterLayout);

console.log("\nRedistribution within each illustrative dataset");
const comparisons = [
  ["Modulo B failure", moduloFailure.redistribution],
  ["Ring B failure", ringFailure.redistribution],
  ["Virtual ring D join", virtualNodeScaling.redistribution],
] as const;
console.table(
  comparisons.map(([scenario, change]) => {
    const summary = change.summary;
    return {
      scenario,
      total: summary.totalKeys,
      reassigned: summary.reassignedKeys,
      unchanged: summary.unchangedKeys,
      fromRemoved: summary.reassignedFromFailedServers,
      fromHealthy: summary.reassignedFromHealthyServers,
      movedKeyHashes: summary.changedHashPositions,
      movedExistingTokens: change.changedExistingTokenPositions,
      percentage: summary.redistributionPercentage.toFixed(2),
    };
  }),
);
console.table(
  comparisons.map(([scenario, change]) => ({
    scenario,
    changedKeys: change.affectedKeyIds.join(", "),
    unchangedKeys: change.unaffectedKeyIds.join(", "),
  })),
);
console.log(
  `\nPotential cold-cache misses under the stated assumptions: ${moduloFailure.cacheImpact.keys.length}`,
);
console.log(
  `Virtual-node setup: ${virtualNodeReset.kind}. Tokens before and after D joins: ${virtualNodeScaling.before.ringTokens.length} and ${virtualNodeScaling.after.ringTokens.length}.`,
);

if (values.json) {
  const output = new URL("../output/", import.meta.url);
  await mkdir(output, { recursive: true });
  await writeFile(
    new URL("simulation-report.json", output),
    JSON.stringify(simulation, null, 2) + "\n",
    "utf8",
  );
  console.log("Wrote output/simulation-report.json");
}
