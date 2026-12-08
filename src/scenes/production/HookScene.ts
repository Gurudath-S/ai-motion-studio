import { Vector3 } from "three";
import {
  ConnectionLine,
  ParticleStream,
  ServerNode,
  ShatterEffect,
  cubicTrajectory,
  shatterVisibility,
} from "../../components";
import { scalePing } from "../../components/effects/feedback";
import { point } from "../../components/core/paths";
import {
  HOOK,
  active,
  done,
  progress,
  started,
  staggered,
} from "../../choreography/production";
import { lerp } from "../../animation/interpolation";
import { hookMembership, modulo, ringFailure } from "./model";
import { ModuloBoard, moduloRows, PROCESSOR_Y } from "./ModuloBoard";
import { productionScene } from "./ProductionStage";
import type { ProductionLayout } from "./ProductionStage";

export function HookScene() {
  return productionScene((stage) => {
    const servers = ringFailure.before.physicalServers;
    const removed = ringFailure.redistribution.removedServers[0]!.id;
    const nodes = servers.map((server) =>
      stage.add(
        new ServerNode(stage.assets, {
          id: server.id,
          width: 1.29,
          height: 1.26,
          depth: 0.36,
        }),
      ),
    );
    const fracture = stage.add(
      new ShatterEffect(stage.assets, stage.seed, removed),
    );
    const streams = servers.map((server) =>
      stage.add(
        new ParticleStream(stage.assets, stage.seed, `hook:${server.id}`, {
          count: 100,
          spawnFrames: 106,
          lifetimeFrames: 193,
          bloom: false,
        }),
      ),
    );
    const lanes = servers.map(() =>
      stage.add(
        new ConnectionLine(stage.assets, { width: 2.4, opacity: 0.43 }),
      ),
    );
    const board = new ModuloBoard(stage);
    let width = -1;
    let x: readonly number[] = [];
    let routes: ReturnType<typeof cubicTrajectory>[] = [];
    function prepare(layout: ProductionLayout) {
      if (layout.width === width) return;
      width = layout.width;
      x = moduloRows(layout).before.map((row) => row.x);
      routes = x.map((destination, index) =>
        cubicTrajectory(
          point((index - 1) * 0.36, -3.26, 0.19),
          point((index - 1) * 1.42, -2.29, 0.23),
          point(destination, -1.34, 0.17),
          point(destination, 0.77, 0.22),
        ),
      );
      lanes.forEach((line, index) => line.setTrajectory(routes[index]!));
    }
    return async (frame, layout) => {
      prepare(layout);
      const f = frame.frameIndex;
      const reset = progress(f, HOOK.reset);
      const impact = progress(f, HOOK.failure);
      const failure = started(f, HOOK.failure);
      const restored = done(f, HOOK.reset);
      const ghost = failure && done(f, HOOK.failure) && !restored;
      const intro = progress(f, HOOK.intro);
      const fadeTraffic = 1 - 0.78 * progress(f, HOOK.question);
      const impactRaw = active(f, HOOK.failure)
        ? (f - HOOK.failure.start) / (HOOK.failure.end - HOOK.failure.start - 1)
        : 0;
      for (const [i, stream] of streams.entries()) {
        if (reset < 1 && fadeTraffic > 0) {
          lanes[i]!.evaluate({
            signal:
              failure && servers[i]!.id === removed ? "failure" : "active",
            reveal: Math.min(1, intro + 0.35),
            opacity: fadeTraffic * (1 - reset),
          });
          stream.evaluate(
            {
              trajectory: routes[i]!,
              opacity: fadeTraffic * 0.82 * (1 - reset),
              redirect:
                servers[i]!.id === removed
                  ? {
                      frame: HOOK.failure.start,
                      trajectory: routes[i]!,
                      stallInFlight: true,
                    }
                  : undefined,
              startFrame: HOOK.intro.start,
            },
            frame,
          );
        }
      }
      const tasks = nodes.map((node, i) => {
        const isB = servers[i]!.id === removed;
        const appear = progress(
          f,
          staggered(HOOK.intro, i, servers.length, 36, "cubicOut"),
        );
        const position = point(x[i]!, lerp(1.43, -0.24, reset), 0.03);
        const earlyAlpha = 0.78 + appear * 0.22;
        const alpha =
          earlyAlpha *
          (1 - reset) *
          (isB && failure && !ghost ? shatterVisibility(impactRaw).intact : 1);
        const pulse = active(f, HOOK.traffic)
          ? scalePing(((f - HOOK.traffic.start + i * 11) % 39) / 39, 0, 0.38)
          : 0;
        return node.evaluate({
          position,
          opacity: alpha,
          scale: lerp(0.86 + 0.14 * appear, 0.66, reset),
          pulse,
          status:
            isB && failure && !restored
              ? ghost
                ? "ghost"
                : "failed"
              : "healthy",
          emissiveIntensity:
            isB && active(f, HOOK.failure)
              ? 1.28 - impact * 0.26
              : isB && active(f, HOOK.anticipation)
                ? 1.06 - progress(f, HOOK.anticipation) * 0.5
                : undefined,
        });
      });
      if (active(f, HOOK.failure)) {
        const index = servers.findIndex((server) => server.id === removed);
        fracture.evaluate({
          position: new Vector3(x[index]!, 1.43, 0.28),
          progress: impactRaw,
          distance: 0.88,
        });
      }
      if (started(f, HOOK.reset)) {
        tasks.push(
          board.evaluate(layout, {
            assignments: [],
            opacity: reset,
            rowOpacity: reset,
            bucketScale: lerp(0.72, 1, reset),
            processorY: lerp(2.52, PROCESSOR_Y, reset),
            processor: { segments: ["hash(key) %", "N"] },
          }),
        );
      }
      await Promise.all(tasks);
      return {
        heading:
          reset >= 0.5
            ? {
                heading: "Traditional routing",
                eyebrow: "BEFORE FAILURE",
                opacity: reset * 2 - 1,
              }
            : {
                heading: "CONSISTENT HASHING",
                eyebrow: "DISTRIBUTED SYSTEMS",
                opacity: 1 - reset * 2,
              },
        caption: started(f, HOOK.reset)
          ? "Illustrative reset"
          : started(f, HOOK.question)
            ? "How much traffic must move?"
            : failure
              ? "1 SERVER OFFLINE"
              : `${servers.length} CACHE SERVERS`,
        captionSignal:
          failure && !started(f, HOOK.reset) ? "failure" : "neutral",
        state: {
          hero: reset < 0.5,
          activeServers: hookMembership(f).map((server) => server.id),
          failedServer: failure && !restored ? removed : null,
          failureStage:
            !failure || restored ? "healthy" : ghost ? "ghost" : "failing",
          liveRequests: streams
            .filter((stream) => stream.object.visible)
            .reduce((n, stream) => n + stream.mesh.count, 0),
          topology: started(f, HOOK.reset) ? "illustrative-reset" : "hook",
          board: started(f, HOOK.reset) ? board.debugTransforms() : null,
          serverCount: modulo.before.physicalServers.length,
        },
      };
    };
  });
}
