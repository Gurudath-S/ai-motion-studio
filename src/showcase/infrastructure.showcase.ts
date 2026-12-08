import {
  DatabaseNode,
  ProcessorBox,
  RoutingBucket,
  ServerNode,
  layoutRow,
} from "../components";
import type { ServerStatus } from "../components";
import { point } from "../components/core/paths";
import type { EducationalSimulation } from "../simulation";
import type { ShowcaseEvaluator, ShowcaseStage } from "./ShowcaseStage";

export function infrastructureShowcase(
  stage: ShowcaseStage,
  simulation: EducationalSimulation,
): ShowcaseEvaluator {
  const a = stage.assets;
  const data = simulation.scenarios.moduloFailure.beforeLayout;
  const servers = ["A", "B", "C", "D"].map((id) =>
    stage.add(new ServerNode(a, { id })),
  );
  const normal = stage.add(new DatabaseNode(a));
  const warning = stage.add(new DatabaseNode(a));
  const processor = stage.add(
    new ProcessorBox(a, {
      segments: [
        { text: "hash(key) %", width: 2.6 },
        { text: String(data.divisor), width: 0.5 },
      ],
    }),
  );
  const buckets = data.buckets.map((bucket) =>
    stage.add(new RoutingBucket(a, bucket.serverId)),
  );
  const rows = new Map(data.rows.map((row) => [row.id, row]));
  const statuses: readonly ServerStatus[] = [
    "healthy",
    "failed",
    "ghost",
    "joining",
  ];

  async function showBuckets(width: number, y: number): Promise<void> {
    const positions = layoutRow(data.orderedServerIds, width, 1.85, 0.2);
    await Promise.all(
      buckets.map((bucket, index) => {
        const { x, scale } = positions[index]!;
        const entry = data.buckets[index]!;
        return bucket.evaluate({
          position: point(x, y),
          scale,
          index: entry.index,
          keys: entry.keyIds.map((id) => ({ id, label: rows.get(id)!.label })),
        });
      }),
    );
  }

  return async ({ state, progress, frame, area }) => {
    const variant = state.variant;
    const serverIndex = [
      "server-healthy",
      "server-failed",
      "server-ghost",
      "server-joining",
    ].indexOf(variant);
    if (serverIndex >= 0) {
      const status = statuses[serverIndex]!;
      stage.describe(
        {
          heading: `Server ${["A", "B", "C", "D"][serverIndex]}`,
          eyebrow: status === "ghost" ? "OFFLINE GHOST" : status.toUpperCase(),
        },
        status === "ghost"
          ? "Original anchor retained"
          : status === "joining"
            ? "Infrastructure entering service"
            : undefined,
      );
      await servers[serverIndex]!.evaluate({
        status,
        scale: 2.19,
        pulse: status === "healthy" ? progress : 0,
        progress,
        position: point(0, 0.35),
      });
      return { status };
    }
    if (variant === "database-normal" || variant === "database-warning") {
      const status = variant === "database-warning" ? "warning" : "normal";
      stage.describe(
        {
          heading:
            status === "warning" ? "Database warning" : "Backing database",
          eyebrow: "CACHE INFRASTRUCTURE",
        },
        status === "warning" ? "Simulated request pressure" : undefined,
      );
      await normal.evaluate(
        {
          status,
          scale: 1.86,
          shakeProgress: progress,
          pulse: progress,
          activity: status === "warning" ? 0.8 : 0,
        },
        frame,
      );
      return { status };
    }
    if (variant === "processor") {
      stage.describe(
        { heading: "Routing processor", eyebrow: "MODULO ROUTING" },
        data.hashExpression,
      );
      await processor.evaluate({
        status: "processing",
        pulse: progress,
        highlight: 1,
        scale: 1.1,
        position: point(0, 0.35),
      });
      return;
    }
    if (variant === "buckets") {
      stage.describe(
        { heading: "Routing buckets", eyebrow: "ORDERED SERVER ARRAY" },
        "Index and server identity are separate",
      );
      await showBuckets(Math.min(area.width, 6.0), 0.1);
      return;
    }

    stage.describe({ heading: "Infrastructure" });
    const arrange = layoutRow(
      ["A", "B", "C", "D"],
      Math.min(area.width, 7.4),
      1.25,
      0.21,
    );
    await Promise.all([
      ...servers.map((server, index) =>
        server.evaluate({
          position: point(arrange[index]!.x, 2.1),
          scale: arrange[index]!.scale,
          status: statuses[index],
          progress,
          pulse: index === 0 ? progress : 0,
        }),
      ),
      processor.evaluate({
        position: point(0, 0.15),
        scale: 0.99,
        status: "processing",
        highlight: 1,
        pulse: progress,
      }),
      normal.evaluate(
        { position: point(-1.2, -2.38), status: "normal", scale: 0.97 },
        frame,
      ),
      warning.evaluate(
        {
          position: point(1.2, -2.38),
          status: "warning",
          scale: 0.97,
          shakeProgress: progress,
        },
        frame,
      ),
    ]);
  };
}
