import { ConsistentHashRing } from "../../algorithms/consistentHashRing.ts";
import {
  INITIAL_RING_TOKENS,
  RING_KEYS,
} from "../fixtures/consistentHashing.fixture.ts";
import { INITIAL_SERVERS, SERVER_B } from "../fixtures/modulo.fixture.ts";
import { createRingSnapshot } from "../SimulationSnapshot.ts";
import { createRedistributionData } from "../presentation/RedistributionData.ts";
import { createRingLayout } from "../presentation/RingLayoutData.ts";

export function simulateConsistentHashingFailure() {
  const ring = new ConsistentHashRing(INITIAL_SERVERS, INITIAL_RING_TOKENS);
  const before = createRingSnapshot("RING_INITIAL", ring, RING_KEYS);
  const after = createRingSnapshot(
    "RING_AFTER_B_FAILURE",
    ring.removeServer(SERVER_B.id),
    RING_KEYS,
  );
  return Object.freeze({
    before,
    after,
    beforeLayout: createRingLayout(before),
    afterLayout: createRingLayout(after),
    redistribution: createRedistributionData(before, after, "server-removal"),
  });
}
