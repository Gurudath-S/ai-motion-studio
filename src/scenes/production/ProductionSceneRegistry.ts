import type { MotionGraphicsEngine } from "../../engine/MotionGraphicsEngine";
import type { MotionScene } from "../Scene";
import { PRODUCTION_TIMELINE } from "../../config/video.config";
import type { ProductionSceneId } from "../../choreography/production";
import { HookScene } from "./HookScene";
import { ModuloRoutingScene } from "./ModuloRoutingScene";
import { CacheMissScene } from "./CacheMissScene";
import { RingMorphScene } from "./RingMorphScene";
import { ClockwiseLookupScene } from "./ClockwiseLookupScene";
import { FailoverScene } from "./FailoverScene";
import { VirtualNodesScene } from "./VirtualNodesScene";

export const productionScenes = {
  hook: HookScene,
  "modulo-routing": ModuloRoutingScene,
  "cache-misses": CacheMissScene,
  "ring-morph": RingMorphScene,
  "clockwise-lookup": ClockwiseLookupScene,
  failover: FailoverScene,
  "virtual-nodes": VirtualNodesScene,
} satisfies Record<ProductionSceneId, () => MotionScene>;

export function registerProductionScenes(engine: MotionGraphicsEngine): void {
  for (const { id } of PRODUCTION_TIMELINE)
    engine.registerScene({ id, create: productionScenes[id] });
}
