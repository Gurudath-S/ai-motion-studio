import { ConsistentHashRing } from "../../algorithms/consistentHashRing.ts";
import { RING_KEYS } from "../fixtures/consistentHashing.fixture.ts";
import { INITIAL_SERVERS } from "../fixtures/modulo.fixture.ts";
import {
  INITIAL_VIRTUAL_TOKENS,
  JOINING_VIRTUAL_TOKENS,
  SERVER_D,
} from "../fixtures/virtualNodes.fixture.ts";
import { createRingSnapshot } from "../SimulationSnapshot.ts";
import { createRedistributionData } from "../presentation/RedistributionData.ts";
import { createRingLayout } from "../presentation/RingLayoutData.ts";

export function simulateVirtualNodeScaling() {
  const ring = new ConsistentHashRing(INITIAL_SERVERS, INITIAL_VIRTUAL_TOKENS);
  const before = createRingSnapshot("VIRTUAL_RING_INITIAL", ring, RING_KEYS);
  const after = createRingSnapshot(
    "VIRTUAL_RING_AFTER_D_JOIN",
    ring.addServer(SERVER_D, JOINING_VIRTUAL_TOKENS),
    RING_KEYS,
  );
  return Object.freeze({
    before,
    after,
    beforeLayout: createRingLayout(before),
    afterLayout: createRingLayout(after),
    redistribution: createRedistributionData(before, after, "server-addition"),
  });
}
