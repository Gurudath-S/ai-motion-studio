import {
  MetricCard,
  RingComposition,
  ShatterEffect,
  TechnicalLabel,
} from "../../components";
import type {
  RingKeyStyle,
  RingPathStyle,
  RingSectorStyle,
  RingTokenStyle,
} from "../../components";
import { point } from "../../components/core/paths";
import { scalePing } from "../../components/effects/feedback";
import {
  FAILOVER,
  active,
  done,
  progress,
  staggered,
  started,
} from "../../choreography/production";
import { failoverRoutes, ringFailure } from "./model";
import { makeOwnershipMetrics, ringAnchors, ringPlacement } from "./ringShared";
import { productionScene } from "./ProductionStage";

export function FailoverScene() {
  return productionScene((stage) => {
    const { before, after, redistribution } = ringFailure;
    const removed = redistribution.removedTokens[0]!;
    const ring = stage.add(
      new RingComposition(stage.assets, [before, after], {
        animatedPaths: true,
      }),
    );
    ring.ring.object.name = "ring:primary";
    const fracture = stage.add(
      new ShatterEffect(stage.assets, stage.seed, removed.id),
    );
    const oldMetrics = makeOwnershipMetrics(stage);
    const recalculated = stage.add(new MetricCard(stage.assets, 76), "overlay");
    const retained = stage.add(new MetricCard(stage.assets, 76), "overlay");
    const stability = stage.add(new MetricCard(stage.assets, 63), "overlay");
    const direction = stage.add(
      new TechnicalLabel(stage.assets, { style: "expression", sizePx: 36 }),
      "overlay",
    );
    const unchanged = new Map(
      redistribution.unaffectedKeyIds.map((id, i, list) => [
        id,
        staggered(FAILOVER.confirm, i, list.length, 36, "sineInOut"),
      ]),
    );
    const affected = new Map(
      failoverRoutes.map((item) => [item.oldPath.keyId, item]),
    );
    return async (frame, layout) => {
      const f = frame.frameIndex;
      const evidence = started(f, FAILOVER.affected);
      const resolving = started(f, FAILOVER.extension);
      const revealAffected = progress(f, FAILOVER.affected);
      const broken = done(f, FAILOVER.impact);
      const impact = progress(f, FAILOVER.impact);
      const normal = 1 - impact;
      const paths = new Map<string, RingPathStyle>();
      const supplementalPaths = new Map<string, RingPathStyle>();
      const marks = new Map<string, RingKeyStyle>();
      const tokens = new Map<string, RingTokenStyle>();
      let destinationPulse = 0;
      for (const oldPath of ringFailure.beforeLayout.lookupPaths) {
        const update = affected.get(oldPath.keyId);
        if (update) {
          const complete = done(f, update.cue);
          paths.set(oldPath.keyId, {
            path: oldPath,
            status: complete || normal > 0.35 ? "confirmed" : "inactive",
            opacity: complete ? 0.44 : 0.56 + normal * 0.24,
            connectEnd: normal > 0.35,
            showArrow: normal > 0.35,
          });
          const t = progress(f, update.cue);
          if (started(f, update.cue))
            supplementalPaths.set(oldPath.keyId, {
              path: update.newPath,
              startProgress:
                update.oldPath.clockwiseSweepDegrees /
                update.newPath.clockwiseSweepDegrees,
              revealProgress: t,
              requestProgress: complete ? undefined : t,
              status: complete ? "confirmed" : "lookup",
              opacity: complete ? 0.94 : 1,
            });
          marks.set(oldPath.keyId, {
            status: complete
              ? "assigned"
              : evidence
                ? "reassignment"
                : "assigned",
            labelSignal: evidence && !complete ? "reroute" : "neutral",
            pulse: complete
              ? scalePing((f - update.cue.end + 1) / 25, 0, 0.64)
              : 0,
          });
          if (complete)
            destinationPulse = Math.max(
              destinationPulse,
              scalePing((f - update.cue.end + 1) / 28, 0, 1),
            );
        } else {
          paths.set(oldPath.keyId, {
            path: oldPath,
            status: "confirmed",
            opacity: resolving && !started(f, FAILOVER.confirm) ? 0.31 : 0.8,
          });
          marks.set(oldPath.keyId, {
            status: "unchanged",
            pulse: progress(f, unchanged.get(oldPath.keyId)!),
          });
        }
      }
      tokens.set(removed.id, {
        server: broken ? "ghost" : "failed",
        opacity: broken ? 0.62 : Math.max(0.34, 1 - impact * 0.72),
      });
      for (const token of after.ringTokens) {
        tokens.set(token.id, {
          pulse: failoverRoutes.some(
            (route) => route.newPath.destinationTokenId === token.id,
          )
            ? destinationPulse
            : 0,
        });
      }
      const sectors: RingSectorStyle[] = before.ownershipIntervals.map(
        (interval) => {
          const former = interval.serverId === removed.serverId;
          return {
            interval,
            signal: former && evidence ? "reroute" : "active",
            opacity: former
              ? 0.38 + 0.5 * revealAffected
              : evidence
                ? 0.15
                : 0.38,
          };
        },
      );
      await ring.evaluate({
        ...ringPlacement(layout),
        snapshotId: after.id,
        redistribution,
        labelReferenceId: before.id,
        focusKey: failoverRoutes[0]!.oldPath.keyId,
        tokenStyles: tokens,
        keyStyles: marks,
        paths,
        supplementalPaths,
        sectors,
      });
      if (active(f, FAILOVER.impact)) {
        const source = ring.componentFor(`token:${removed.id}`)!.object
          .position;
        fracture.evaluate({
          position: point(source.x, source.y + layout.ringY, 0.22),
          progress: impact,
          scale: 0.76,
          distance: 0.47,
        });
      }
      const tasks: Promise<void>[] = [];
      if (active(f, FAILOVER.impact) && impact < 1)
        tasks.push(oldMetrics(1 - impact));
      const focus = failoverRoutes.find(
        (route) => active(f, route.cue) && !done(f, route.cue),
      );
      if (evidence && !resolving) {
        const former = redistribution.formerOwnershipIntervals[0]!;
        tasks.push(
          direction.evaluate({
            text: `(${Math.round(former.startAngleDegrees)}°, ${Math.round(former.endAngleDegrees)}°]`,
            signal: "reroute",
            position: point(0, -2.55, 0.46),
          }),
        );
      } else if (resolving && !started(f, FAILOVER.confirm)) {
        tasks.push(
          direction.evaluate({
            text: focus
              ? `${focus.newPath.keyId} → ${focus.newPath.destinationServerId} · ${Math.round(focus.newPath.clockwiseSweepDegrees)}°`
              : failoverRoutes
                  .map(
                    ({ newPath }) =>
                      `${newPath.keyId} ${Math.round(newPath.clockwiseSweepDegrees)}°`,
                  )
                  .join(" · "),
            signal: "reroute",
            position: point(0, -2.59, 0.44),
          }),
        );
      }
      const stat = redistribution.summary;
      if (started(f, FAILOVER.confirm)) {
        tasks.push(
          recalculated.evaluate({
            position: point(-1.18, -2.82, 0.45),
            value: String(stat.reassignedKeys),
            caption: "KEYS REASSIGNED",
            signal: "reroute",
          }),
          retained.evaluate({
            position: point(1.18, -2.82, 0.45),
            value: String(stat.unchangedKeys),
            caption: "KEYS UNAFFECTED",
            signal: "healthy",
          }),
        );
      }
      if (started(f, FAILOVER.stability)) {
        tasks.push(
          stability.evaluate({
            position: point(0, -3.56, 0.45),
            value: String(stat.changedHashPositions),
            caption: "HASH POSITIONS CHANGED",
            signal: "healthy",
          }),
        );
      }
      await Promise.all(tasks);
      return {
        heading: {
          heading: started(f, FAILOVER.takeaway)
            ? "MINIMAL REDISTRIBUTION"
            : active(f, FAILOVER.stability)
              ? "Hash positions stay fixed"
              : started(f, FAILOVER.confirm)
                ? "Most keys stay put"
                : resolving
                  ? "Extend the clockwise paths"
                  : evidence
                    ? "Only B’s keys are affected"
                    : "SERVER B FAILED",
        },
        caption: started(f, FAILOVER.takeaway)
          ? "Only the failed server’s keys change ownership"
          : active(f, FAILOVER.stability)
            ? undefined
            : active(f, FAILOVER.confirm)
              ? `${stat.unchangedKeys} keys keep their original server`
              : resolving
                ? "K1 and K2 stay at their original hash positions"
                : evidence
                  ? "B’s former ownership range"
                  : "A and C stay online",
        state: {
          snapshotId: after.id,
          ringRadius: layout.ringRadius,
          ...ringAnchors(ring, after),
          activeServers: after.physicalServers.map((server) => server.id),
          failedServer: removed.serverId,
          failureStage: broken ? "ghost" : "failing",
          reassigned: stat.reassignedKeys,
          unaffected: stat.unchangedKeys,
          changedHashes: stat.changedHashPositions,
          reroutes: failoverRoutes.map((item) => ({
            keyId: item.newPath.keyId,
            serverId: item.newPath.destinationServerId,
            sweep: item.newPath.clockwiseSweepDegrees,
            progress: progress(f, item.cue),
            confirmed: done(f, item.cue),
          })),
          formerSector: redistribution.formerOwnershipIntervals[0]!.tokenId,
        },
      };
    };
  });
}
