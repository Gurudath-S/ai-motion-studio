import { MetricCard } from "../../components";
import type { RingComposition } from "../../components";
import { point } from "../../components/core/paths";
import type { SimulationSnapshot } from "../../simulation/SimulationSnapshot";
import type { ProductionStage, ProductionLayout } from "./ProductionStage";
import { ringFailure } from "./model";

export function ringPlacement(layout: ProductionLayout) {
  return {
    position: point(0, layout.ringY),
    radius: layout.ringRadius,
    width: layout.width,
    height: 6.43,
  };
}

export function ringAnchors(
  ring: RingComposition,
  snapshot: SimulationSnapshot<"consistent-hashing">,
) {
  return {
    center: ring.ring.object
      .getWorldPosition(ring.object.position.clone())
      .toArray(),
    keyAnchors: snapshot.keys.map((key) => ({
      id: key.id,
      hash: key.hash,
      position: ring.anchorFor(key).toArray(),
    })),
    tokenAnchors: snapshot.ringTokens.map((token) => ({
      id: token.id,
      hash: token.hash,
      position: ring.anchorFor(token).toArray(),
    })),
  };
}

export function makeOwnershipMetrics(stage: ProductionStage) {
  const distribution = ringFailure.beforeLayout.serverDistribution;
  const cards = distribution.map(() =>
    stage.add(new MetricCard(stage.assets, 66), "overlay"),
  );
  return async (opacity = 1) => {
    await Promise.all(
      cards.map((card, index) =>
        card.evaluate({
          position: point((index - (cards.length - 1) / 2) * 1.51, -2.83, 0.25),
          value: String(distribution[index]!.keyCount),
          caption: `SERVER ${distribution[index]!.serverId}`,
          signal: "healthy",
          opacity,
        }),
      ),
    );
  };
}
