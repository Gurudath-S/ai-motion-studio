import {
  MetricCard,
  ProcessorBox,
  RingComposition,
  RoutingBucket,
  ServerNode,
  TechnicalLabel,
  interpolateRows,
  layoutRow,
} from "../components";
import type { BucketCell } from "../components";
import { point } from "../components/core/paths";
import { easing } from "../animation/easing";
import type { EducationalSimulation } from "../simulation";
import type { ShowcaseEvaluator, ShowcaseStage } from "./ShowcaseStage";

export function moduloShowcase(
  stage: ShowcaseStage,
  simulation: EducationalSimulation,
): ShowcaseEvaluator {
  const a = stage.assets;
  const { beforeLayout, afterLayout, redistribution } =
    simulation.scenarios.moduloFailure;
  const buckets = new Map(
    beforeLayout.orderedServerIds.map((server) => [
      server,
      stage.add(new RoutingBucket(a, server, { capacity: 6 })),
    ]),
  );
  const processor = stage.add(
    new ProcessorBox(a, {
      segments: [
        { text: "hash(key) %", width: 2.6 },
        { text: String(beforeLayout.divisor), width: 0.55 },
      ],
    }),
  );
  const moved = stage.add(new MetricCard(a));
  const unchanged = stage.add(new MetricCard(a));
  const affected = new Set(redistribution.affectedKeyIds);

  return async ({ state, progress, area }) => {
    const after =
      state.variant === "after" ||
      (state.variant === "transition" && progress >= 0.5);
    const layout = after ? afterLayout : beforeLayout;
    const limit = Math.min(area.width, 6.52);
    const beforeSlots = layoutRow(
      beforeLayout.orderedServerIds,
      limit,
      1.85,
      0.18,
    );
    const afterSlots = layoutRow(
      afterLayout.orderedServerIds,
      limit,
      1.85,
      0.37,
    );
    const slots =
      state.variant === "transition"
        ? interpolateRows(beforeSlots, afterSlots, easing.cubicInOut(progress))
        : after
          ? afterSlots
          : beforeSlots;
    stage.describe(
      {
        heading: after ? "Modulo after failure" : "Modulo routing",
        eyebrow: after ? "SERVER B REMOVED" : "THREE PHYSICAL SERVERS",
      },
      after
        ? `${redistribution.summary.reassignedFromHealthyServers} moved keys came from surviving servers`
        : `${redistribution.summary.totalKeys} keys across ${layout.divisor} ordered destinations`,
    );
    const rows = new Map(layout.rows.map((row) => [row.id, row]));
    await Promise.all([
      processor.evaluate({
        segments: ["hash(key) %", String(layout.divisor)],
        status: after ? "reconfiguring" : "confirmed",
        highlight: 1,
        position: point(0, 2.32, 0.2),
      }),
      ...slots.map(({ id, x, scale, opacity }) => {
        const bucket = layout.buckets.find((item) => item.serverId === id);
        const keys: BucketCell[] =
          bucket?.keyIds.map((key) => ({
            id: key,
            label: rows.get(key)!.label,
            signal: after
              ? affected.has(key)
                ? "reroute"
                : "healthy"
              : undefined,
          })) ?? [];
        return buckets.get(id)!.evaluate({
          index: bucket?.index ?? beforeLayout.orderedServerIds.indexOf(id),
          keys,
          visible: opacity > 0,
          opacity,
          scale,
          position: point(x, -0.2),
          status: bucket ? "active" : "inactive",
        });
      }),
      moved.evaluate({
        value: String(
          after ? redistribution.summary.reassignedKeys : layout.rows.length,
        ),
        caption: after ? "KEYS REASSIGNED" : "KEYS ROUTED",
        signal: after ? "reroute" : "active",
        position: point(-1.38, -2.59, 0.12),
      }),
      unchanged.evaluate({
        value: String(
          after ? redistribution.summary.unchangedKeys : layout.divisor,
        ),
        caption: after ? "UNCHANGED" : "DESTINATIONS",
        signal: "healthy",
        position: point(1.38, -2.59, 0.12),
      }),
    ]);
    return {
      snapshotId: layout.snapshotId,
      divisor: layout.divisor,
      moved: after ? redistribution.summary.reassignedKeys : 0,
      unchanged: after
        ? redistribution.summary.unchangedKeys
        : layout.rows.length,
      fromHealthy: after
        ? redistribution.summary.reassignedFromHealthyServers
        : 0,
    };
  };
}

export function consistentShowcase(
  stage: ShowcaseStage,
  simulation: EducationalSimulation,
): ShowcaseEvaluator {
  const scenario = simulation.scenarios.ringFailure;
  const ring = stage.add(
    new RingComposition(stage.assets, [scenario.before, scenario.after]),
  );
  const metric = stage.add(new MetricCard(stage.assets, 60));
  return async ({ state, area }) => {
    const after = state.variant === "after";
    const chosen = after ? scenario.after : scenario.before;
    const layout = after ? scenario.afterLayout : scenario.beforeLayout;
    const path = layout.lookupPaths[0]!;
    const moved = after ? scenario.redistribution.summary.reassignedKeys : 0;
    stage.describe(
      {
        heading: after ? "Consistent failover" : "Clockwise successors",
        eyebrow: after ? "SERVER B REMOVED" : "CONSISTENT HASHING",
      },
      `K1  ·  ${Math.round(path.clockwiseSweepDegrees)}° CLOCKWISE TO SERVER ${path.destinationServerId}`,
    );
    const ringX = area.landscape ? -2.2 : 0;
    const ringY = area.landscape ? 0 : 0.66;
    await Promise.all([
      ring.evaluate({
        snapshotId: chosen.id,
        width: Math.min(area.width, 7.6),
        height: 6.34,
        maxRadius: 2.53,
        position: point(ringX, ringY),
        focusKey: "K1",
        showPaths: true,
        showIntervals: after ? "changes" : undefined,
        redistribution: after ? scenario.redistribution : undefined,
        previousSnapshotId: after ? scenario.before.id : undefined,
        reveal: state.reveal ?? 1,
      }),
      metric.evaluate({
        value: after
          ? `${moved} / ${chosen.keys.length}`
          : String(chosen.keys.length),
        caption: after ? "KEYS REASSIGNED" : "STABLE KEY POSITIONS",
        signal: after ? "reroute" : "healthy",
        position: point(
          area.landscape ? 3.12 : 0,
          area.landscape ? 0 : -3.28,
          0.37,
        ),
      }),
    ]);
    return {
      snapshotId: chosen.id,
      moved,
      sweep: path.clockwiseSweepDegrees,
      destination: path.destinationServerId,
      labels: ring.labelCount,
      keyPositions: chosen.keys.map((key) => ({
        id: key.id,
        hash: key.hash,
        position: ring.componentFor(`key:${key.id}`)!.object.position.toArray(),
      })),
    };
  };
}

export function virtualShowcase(
  stage: ShowcaseStage,
  simulation: EducationalSimulation,
): ShowcaseEvaluator {
  const scenario = simulation.scenarios.virtualNodeScaling;
  const ring = stage.add(
    new RingComposition(stage.assets, [scenario.before, scenario.after]),
  );
  const servers = new Map(
    scenario.after.physicalServers.map((server) => [
      server.id,
      stage.add(
        new ServerNode(stage.assets, { id: server.id, statusText: false }),
      ),
    ]),
  );
  const detail = stage.add(new TechnicalLabel(stage.assets, { sizePx: 27 }));
  const joined = scenario.redistribution.addedServers[0]!.id;
  const captured = scenario.redistribution.changes.find(
    (change) => change.physicalServerChanged,
  )!;
  return async ({ state, area }) => {
    const after = state.variant !== "before";
    const showLinks = state.variant === "associations";
    const snapshot = after ? scenario.after : scenario.before;
    const moved = after ? scenario.redistribution.summary.reassignedKeys : 0;
    stage.describe(
      {
        heading: after ? "Scaling the ring" : "Virtual nodes",
        eyebrow: `${snapshot.physicalServers.length} PHYSICAL SERVERS  /  ${snapshot.ringTokens.length} TOKENS`,
      },
      after
        ? `${moved} OF ${snapshot.keys.length} KEYS REASSIGNED  ·  ${captured.keyId} TO ${captured.after.tokenId}`
        : "Planar tokens represent physical servers",
    );
    const ringX = area.landscape ? -2.25 : 0;
    const ringY = area.landscape ? 0 : 0.63;
    const positions = layoutRow(
      snapshot.physicalServers.map((server) => server.id),
      Math.min(area.width, 4.55),
      0.78,
      0.56,
    );
    const anchors: Record<string, ReturnType<typeof point>> = {};
    const tasks = positions.map(({ id, x, scale }, index) => {
      const server = servers.get(id)!;
      const position = area.landscape
        ? point(3.35, 2.21 - index * 1.36, 0.09)
        : point(x, -3.54, 0.09);
      anchors[id] = point(position.x - ringX, position.y - ringY, 0.12);
      return server.evaluate({
        position,
        scale: 0.64 * scale,
        status: id === joined ? "joining" : "healthy",
        progress: 1,
        pulse: 0,
      });
    });
    await Promise.all([
      ...tasks,
      ring.evaluate({
        snapshotId: snapshot.id,
        position: point(ringX, ringY),
        width: Math.min(area.width, 7.48),
        height: 6.48,
        maxRadius: 2.49,
        focusKey: captured.keyId,
        redistribution: after ? scenario.redistribution : undefined,
        showIntervals: after ? "changes" : undefined,
        selectedServer: showLinks ? joined : undefined,
        serverAnchors: anchors,
        reveal: state.reveal ?? 1,
      }),
      detail.evaluate({
        position: point(
          area.landscape ? 3.35 : 0,
          area.landscape ? -2.94 : -2.9,
          0.34,
        ),
        text: showLinks ? `PARENT SERVER ${joined}` : "PHYSICAL SERVERS",
        signal: showLinks ? "virtual" : "neutral",
      }),
    ]);
    return {
      snapshotId: snapshot.id,
      moved,
      tokenCount: snapshot.ringTokens.length,
      labels: ring.labelCount,
      tokenPositions: snapshot.ringTokens.map((token) => ({
        id: token.id,
        hash: token.hash,
        position: ring
          .componentFor(`token:${token.id}`)!
          .object.position.toArray(),
      })),
      keyPositions: snapshot.keys.map((key) => ({
        id: key.id,
        hash: key.hash,
        position: ring.componentFor(`key:${key.id}`)!.object.position.toArray(),
      })),
    };
  };
}
