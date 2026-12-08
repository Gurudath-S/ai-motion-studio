import {
  HashRing,
  KeyMarker,
  LineToRingMorph,
  LookupArc,
  NumberLine,
  OwnershipSector,
  TechnicalLabel,
  VirtualNode,
  fitRingRadius,
  hashAnchor,
} from "../components";
import { point } from "../components/core/paths";
import { clamp01 } from "../engine/Timeline";
import type { EducationalSimulation } from "../simulation";
import type { ShowcaseEvaluator, ShowcaseStage } from "./ShowcaseStage";

export function hashingShowcase(
  stage: ShowcaseStage,
  simulation: EducationalSimulation,
): ShowcaseEvaluator {
  const a = stage.assets;
  const failure = simulation.scenarios.ringFailure;
  const line = stage.add(new NumberLine(a, 4.82));
  const morph = stage.add(new LineToRingMorph(a));
  const ring = stage.add(new HashRing(a, { guide: true, seamLabel: "0" }));
  const arc = stage.add(new LookupArc(a));
  const sector = stage.add(new OwnershipSector(a, { dashed: true }));
  const token = simulation.snapshots.VIRTUAL_RING_INITIAL.ringTokens[0]!;
  const logical = stage.add(new VirtualNode(a, token, { size: 0.26 }));
  const source = stage.add(new TechnicalLabel(a, { sizePx: 30 }));
  const target = stage.add(new TechnicalLabel(a, { sizePx: 30 }));
  const markers = failure.before.keys.map((key) =>
    stage.add(new KeyMarker(a, key, { label: false, size: 0.076 })),
  );

  return async ({ state, progress, area }): ReturnType<ShowcaseEvaluator> => {
    const variant = state.variant;
    const r = fitRingRadius(Math.min(area.width, 7.6), 6.8, 0.78, 2.46);
    if (variant === "number-line") {
      stage.describe(
        { heading: "The hash space", eyebrow: "UNSIGNED 32-BIT" },
        "4,294,967,296 possible positions",
      );
      await line.evaluate({
        position: point(0, 0.25),
        reveal: state.reveal ?? 1,
      });
      return;
    }
    if (variant === "morph") {
      stage.describe(
        { heading: "Wrap the hash space", eyebrow: "LINE TO RING" },
        "The highest hash sits just before zero",
      );
      await morph.evaluate({
        progress,
        reveal: state.reveal,
        width: 4.38,
        radius: r * 0.92,
        position: point(0, 0.1),
      });
      return { samples: morph.samples.length };
    }
    if (variant === "virtual-node") {
      stage.describe(
        { heading: "Virtual node", eyebrow: "LOGICAL RING TOKEN" },
        `Parent server ${token.serverId}`,
      );
      await logical.evaluate({
        scale: 2.9,
        status: progress > 0.6 ? "highlighted" : "active",
        pulse: progress,
      });
      return;
    }
    await ring.evaluate({
      radius: r,
      position: point(0, 0.28),
      pulse: progress,
      reveal: variant === "ring" ? state.reveal : undefined,
    });
    if (variant === "ring") {
      stage.describe(
        { heading: "The hash ring", eyebrow: "CLOCKWISE" },
        "Zero at 12 o’clock",
      );
      await Promise.all(
        markers.map((marker, index) =>
          marker.evaluate({
            position: point(0, 0.28),
            radius: r,
            status: index === 0 ? "lookup" : "assigned",
          }),
        ),
      );
      return;
    }
    if (variant === "ownership") {
      const interval = failure.redistribution.formerOwnershipIntervals[0]!;
      stage.describe(
        { heading: "Former ownership", eyebrow: "SERVER B REMOVED" },
        "(0°, 120°]  ·  start exclusive",
      );
      await sector.evaluate({
        interval,
        radius: r - 0.04,
        thickness: 0.26,
        signal: "failure",
        position: point(0, 0.28),
        progress: state.reveal ?? 1,
      });
      return { sweep: interval.clockwiseSweepDegrees };
    }
    const path = (
      variant === "failover" ? failure.afterLayout : failure.beforeLayout
    ).lookupPaths.find(
      (item) => item.keyId === (variant === "wrap" ? "K5" : "K1"),
    )!;
    const reveal = state.reveal ?? clamp01(progress * 1.44);
    const start = hashAnchor(path.startHash, r);
    const end = hashAnchor(path.endHash, r);
    start.y += 0.28;
    end.y += 0.28;
    stage.describe(
      {
        heading:
          variant === "failover"
            ? "Reroute clockwise"
            : variant === "wrap"
              ? "Crossing zero"
              : "Clockwise lookup",
        eyebrow:
          variant === "failover"
            ? "SERVER B OFFLINE"
            : variant === "wrap"
              ? "SEAM WRAPAROUND"
              : "SUCCESSOR SEARCH",
      },
      `${Math.round(path.startAngleDegrees)}° → ${Math.round(path.endAngleDegrees)}°  ·  ${Math.round(path.clockwiseSweepDegrees)}° CLOCKWISE`,
    );
    arc.evaluate({
      path,
      radius: r,
      lane: -0.28,
      revealProgress: reveal,
      requestProgress: reveal,
      position: point(0, 0.28),
    });
    const marker = markers.find((item) => item.key.id === path.keyId)!;
    await Promise.all([
      marker.evaluate({ position: start, status: "lookup" }),
      source.evaluate({
        position: point(start.x * 0.66, (start.y - 0.28) * 0.74 + 0.28, 0.22),
        text: path.keyId,
        signal: "reroute",
      }),
      target.evaluate({
        position: point(end.x * 1.15, end.y - 0.3, 0.25),
        text: `SERVER ${path.destinationServerId}`,
        signal: "healthy",
      }),
    ]);
    return {
      keyId: path.keyId,
      sweep: path.clockwiseSweepDegrees,
      endHash: path.endHash,
      wraps: path.wrapsAround,
      reveal,
    };
  };
}
