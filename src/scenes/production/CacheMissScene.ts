import { Vector3 } from "three";
import {
  AnimatedCounter,
  ConnectionLine,
  DatabaseNode,
  ErrorTether,
  NumberLine,
  RequestParticle,
  SplitFlapDigit,
  TechnicalLabel,
  cubicTrajectory,
} from "../../components";
import { point } from "../../components/core/paths";
import { clamp01 } from "../../engine/Timeline";
import {
  MISS,
  active,
  done,
  progress,
  started,
  staggered,
} from "../../choreography/production";
import { completedModuloMoves, modulo, moduloMoves } from "./model";
import { FORMULA_DIVISOR_X, ModuloBoard, PROCESSOR_Y } from "./ModuloBoard";
import { productionScene } from "./ProductionStage";
import type { ProductionLayout } from "./ProductionStage";

export const HASH_LINE_WIDTH = 4.35;

export function CacheMissScene() {
  return productionScene((stage) => {
    const a = stage.assets;
    const board = new ModuloBoard(stage);
    const flap = stage.add(new SplitFlapDigit(a, 0.4, 0.49));
    const counter = stage.add(new AnimatedCounter(a, 93), "overlay");
    const example = stage.add(
      new TechnicalLabel(a, { style: "expression", sizePx: 34 }),
      "overlay",
    );
    const extra = stage.add(
      new TechnicalLabel(a, { sizePx: 29, maxWidthPx: 510 }),
      "overlay",
    );
    const database = stage.add(
      new DatabaseNode(a, {
        radius: 0.65,
        label: false,
        shake: { amplitude: 0 },
      }),
    );
    const divider = stage.add(new NumberLine(a, HASH_LINE_WIDTH));
    const unaffected = new Set(modulo.redistribution.unaffectedKeyIds);
    const before = modulo.before.assignments;
    const moved = moduloMoves.map(({ change, cue }) => ({
      change,
      cue,
      path: stage.add(
        new ConnectionLine(a, { samples: 28, width: 2.5, opacity: 0.59 }),
      ),
      glyph: stage.add(
        new TechnicalLabel(a, { style: "expression", sizePx: 37 }),
        "overlay",
      ),
    }));
    const removedId = modulo.redistribution.removedServers[0]!.id;
    const waiting = moved
      .filter((item) => item.change.before.serverId === removedId)
      .map((item, index, items) => ({
        id: item.change.keyId,
        cue: item.cue,
        label: String(item.change.before.keyHash),
        position: point((index - (items.length - 1) / 2) * 0.43, -1.9, 0.34),
        text: stage.add(
          new TechnicalLabel(a, { style: "technical", sizePx: 30 }),
          "overlay",
        ),
      }));
    const missExamples = modulo.cacheImpact.keys.slice(0, 4);
    const tethers = new Map(
      modulo.after.physicalServers.map((server) => [
        server.id,
        stage.add(new ErrorTether(a, stage.seed, `cold:${server.id}`)),
      ]),
    );
    const traffic = missExamples.map((impact, index) => ({
      impact,
      window: staggered(
        MISS.pressure,
        index,
        missExamples.length,
        37,
        "quadInOut",
      ),
      packet: stage.add(
        new RequestParticle(a, { size: 0.067, trail: true, halo: true }),
      ),
    }));
    const routes = new Map<string, ReturnType<typeof cubicTrajectory>>();
    const missRoutes = new Map<string, ReturnType<typeof cubicTrajectory>>();
    const transfers = new Vector3();
    const databaseAt = point(1.12, -2.52, 0.11);
    let width = -1;
    function prepare(layout: ProductionLayout) {
      if (width === layout.width) return;
      width = layout.width;
      for (const [index, { change, path }] of moved.entries()) {
        const from =
          waiting.find((item) => item.id === change.keyId)?.position ??
          board.localCell(
            layout,
            change.before.serverId!,
            change.keyId,
            "reindexed",
          );
        const to = board.localCell(
          layout,
          change.after.serverId!,
          change.keyId,
          "settled",
        );
        const layer = index % 2 === 0 ? 0.36 : -0.44;
        const trajectory = cubicTrajectory(
          from,
          point(from.x * 0.69, from.y + layer, 0.46),
          point(to.x * 0.69, to.y + layer, 0.46),
          to,
        );
        routes.set(change.keyId, trajectory);
        path.setTrajectory(trajectory);
      }
      for (const row of board.rowPositions(layout, 1)) {
        const from = point(row.x, -1.42, 0.3);
        const to = point(databaseAt.x, -2.28, 0.66);
        missRoutes.set(
          row.id,
          cubicTrajectory(
            from,
            point(from.x, -1.93, 0.36),
            point(to.x, -2.05, 0.49),
            to,
          ),
        );
      }
    }
    return async (frame, layout) => {
      prepare(layout);
      const f = frame.frameIndex;
      const reflow = progress(f, MISS.divisor);
      const newerIndex = reflow >= 0.5;
      const transition = progress(f, MISS.line);
      const transferPhase = started(f, MISS.move);
      const cold = active(f, MISS.pressure);
      const introPressure =
        progress(f, MISS.databaseIntro) *
        clamp01((MISS.pressure.end - f - 1) / 18);
      const finished = completedModuloMoves(f);
      const finishedIds = new Set(finished.map((item) => item.change.keyId));
      const changedIds = new Set(finishedIds);
      const visibleAssignments = before.flatMap((item) => {
        const move = moved.find((data) => data.change.keyId === item.keyId);
        if (!move) return [item];
        if (finishedIds.has(item.keyId)) return [move.change.after];
        if (
          started(f, move.cue) ||
          (transferPhase && item.serverId === removedId)
        )
          return [];
        return [item];
      });
      const tasks: (void | Promise<void>)[] = [];
      if (transition < 1) {
        const duringFlap = active(f, MISS.divisor);
        tasks.push(
          board.evaluate(layout, {
            assignments: visibleAssignments,
            reindex: reflow,
            reindexed: newerIndex,
            moved: changedIds,
            settled: finishedIds,
            unchanged: transferPhase ? unaffected : undefined,
            failed: true,
            opacity: 1 - transition,
            processor: {
              opacity: 1 - transition,
              status: started(f, MISS.divisor) ? "reconfiguring" : "confirmed",
              segments: [
                "hash(key) %",
                duringFlap
                  ? " "
                  : String(
                      newerIndex
                        ? modulo.afterLayout.divisor
                        : modulo.beforeLayout.divisor,
                    ),
              ],
              highlight: 1,
            },
          }),
        );
        if (duringFlap)
          tasks.push(
            flap.evaluate({
              from: String(modulo.beforeLayout.divisor),
              to: String(modulo.afterLayout.divisor),
              progress: reflow,
              position: point(FORMULA_DIVISOR_X, PROCESSOR_Y + 0.035, 0.29),
            }),
          );
      }

      if (active(f, MISS.move)) {
        const focus = moved.find(
          (item) => active(f, item.cue) && !done(f, item.cue),
        );
        for (const item of moved) {
          if (active(f, item.cue) && !done(f, item.cue)) {
            const t = progress(f, item.cue);
            item.path.evaluate({ reveal: t, signal: "reroute" });
            routes.get(item.change.keyId)!.sample(t, transfers);
            tasks.push(
              item.glyph.evaluate({
                text: String(item.change.before.keyHash),
                position: point(transfers.x, transfers.y, 0.46),
                signal: "reroute",
              }),
            );
          }
        }
        for (const item of waiting)
          if (!started(f, item.cue))
            tasks.push(
              item.text.evaluate({
                position: item.position,
                signal: "failure",
                text: item.label,
                opacity: 0.77,
              }),
            );
        if (focus && focus.change.previousServerAvailable)
          tasks.push(
            example.evaluate({
              text: `${focus.change.before.keyHash}: ${focus.change.before.serverId} → ${focus.change.after.serverId}`,
              position: point(0, 2.93, 0.42),
              signal: "reroute",
            }),
          );
      }
      if (active(f, MISS.divisor)) {
        tasks.push(
          example.evaluate({
            text: `${modulo.beforeLayout.divisor} → ${modulo.afterLayout.divisor} servers`,
            position: point(0, 2.93, 0.42),
            signal: "reroute",
          }),
        );
      }

      if (transferPhase && transition < 1) {
        const phase = cold ? introPressure : 0;
        tasks.push(
          counter.evaluate({
            value: finished.length,
            total: modulo.before.keys.length,
            format: "fraction",
            position: point(-phase * 1.29, -2.76, 0.33),
            scale: 1 - phase * 0.23,
            caption: "KEYS REASSIGNED",
            signal: "reroute",
            opacity: 1 - transition,
          }),
        );
      }

      if (cold) {
        const pressureProgress = progress(f, MISS.pressure);
        tasks.push(
          database.evaluate(
            {
              status: "warning",
              position: databaseAt,
              scale: 0.9,
              opacity: introPressure,
              activity: 0.68 * (1 - pressureProgress),
              pulse: pressureProgress,
              shakeProgress: pressureProgress,
            },
            frame,
          ),
        );
        const activeDestinations = new Set<string>();
        for (const item of traffic) {
          if (active(f, item.window)) {
            activeDestinations.add(item.impact.newCacheServerId);
            item.packet.evaluate({
              trajectory: missRoutes.get(item.impact.newCacheServerId)!,
              progress: progress(f, item.window),
              status: "cache-miss",
              opacity: introPressure,
            });
          }
        }
        for (const row of board.rowPositions(layout, 1)) {
          const cable = tethers.get(row.id)!;
          if (!activeDestinations.has(row.id)) continue;
          cable.updateAnchors(
            point(row.x, -1.43, 0.29),
            point(databaseAt.x, -2.3, 0.63),
            frame.timeSeconds,
          );
          cable.evaluate({ reveal: 1, opacity: introPressure * 0.7 });
        }
        tasks.push(
          extra.evaluate({
            text: "DATABASE",
            signal: "neutral",
            position: point(databaseAt.x, -3.38, 0.36),
            opacity: introPressure,
          }),
        );
      }
      if (started(f, MISS.line))
        tasks.push(
          divider.evaluate({
            position: point(0, layout.ringY),
            reveal: transition,
            opacity: clamp01(transition * 2.5),
          }),
        );
      await Promise.all(tasks);
      return {
        heading: started(f, MISS.line)
          ? { heading: "Can we move fewer keys?" }
          : cold
            ? { heading: "Cache misses" }
            : {
                heading: active(f, MISS.failure)
                  ? "Server B failed"
                  : active(f, MISS.divisor)
                    ? "The divisor changes"
                    : "Keys get remapped",
              },
        caption: started(f, MISS.line)
          ? undefined
          : cold
            ? "Cold caches can increase database traffic"
            : started(f, MISS.hold)
              ? "Even healthy servers are affected"
              : transferPhase
                ? `${modulo.redistribution.summary.reassignedFromHealthyServers} moved from healthy servers`
                : active(f, MISS.divisor)
                  ? "SERVER COUNT CHANGED"
                  : "One destination leaves the array",
        captionSignal: cold ? "neutral" : transferPhase ? "reroute" : "neutral",
        state: {
          snapshotId: modulo.after.id,
          activeServers: modulo.after.physicalServers.map(
            (server) => server.id,
          ),
          failedServer: removedId,
          failureStage: active(f, MISS.failure) ? "failing" : "offline",
          divisor: newerIndex
            ? modulo.afterLayout.divisor
            : modulo.beforeLayout.divisor,
          reassigned: finished.length,
          unchanged: modulo.redistribution.summary.unchangedKeys,
          fromHealthy:
            modulo.redistribution.summary.reassignedFromHealthyServers,
          coldCacheIllustration: cold,
          board: board.debugTransforms(),
          lineReveal: transition,
          assignments: visibleAssignments.map(
            ({ keyId, keyHash, serverId }) => ({ keyId, keyHash, serverId }),
          ),
        },
      };
    };
  });
}
