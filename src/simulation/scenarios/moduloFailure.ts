import {
  INITIAL_SERVERS,
  MODULO_KEYS,
  SERVER_B,
} from "../fixtures/modulo.fixture.ts";
import { createModuloSnapshot } from "../SimulationSnapshot.ts";
import { createModuloLayout } from "../presentation/ModuloLayoutData.ts";
import { createRedistributionData } from "../presentation/RedistributionData.ts";
import { modelPotentialCacheMisses } from "../cacheMissModel.ts";

export function simulateModuloFailure() {
  const before = createModuloSnapshot(
    "MODULO_BEFORE_FAILURE",
    INITIAL_SERVERS,
    MODULO_KEYS,
  );
  const after = createModuloSnapshot(
    "MODULO_AFTER_FAILURE",
    INITIAL_SERVERS.filter((server) => server.id !== SERVER_B.id),
    MODULO_KEYS,
  );
  const redistribution = createRedistributionData(
    before,
    after,
    "server-removal",
  );
  return Object.freeze({
    before,
    after,
    beforeLayout: createModuloLayout(before),
    afterLayout: createModuloLayout(after),
    redistribution,
    cacheImpact: modelPotentialCacheMisses(redistribution),
  });
}
