import {
  AnimatedCounter,
  RingComposition,
  ServerNode,
  TechnicalLabel,
  interpolateRows,
  layoutRow,
} from "../../components";
import type {
  RingKeyStyle,
  RingPathStyle,
  RingSectorStyle,
  RingTokenStyle,
} from "../../components";
import { point } from "../../components/core/paths";
import {
  active,
  done,
  progress,
  staggered,
  started,
  VIRTUAL,
} from "../../choreography/production";
import {
  failoverRoutes,
  joinedArrival,
  ringFailure,
  virtualArrival,
  virtualScaling,
} from "./model";
import { ringAnchors, ringPlacement } from "./ringShared";
import { productionScene } from "./ProductionStage";

export function VirtualNodesScene() {
  return productionScene((stage) => {
    const { before, after, redistribution } = virtualScaling;
    const ring = stage.add(
      new RingComposition(
        stage.assets,
        [ringFailure.before, ringFailure.after, before, after],
        { animatedPaths: true },
      ),
    );
    ring.ring.object.name = "ring:primary";
    const servers = new Map(
      after.physicalServers.map((server) => [
        server.id,
        stage.add(
          new ServerNode(stage.assets, {
            id: server.id,
            width: 0.97,
            height: 0.87,
            depth: 0.2,
            statusText: false,
          }),
        ),
      ]),
    );
    const relationship = stage.add(
      new TechnicalLabel(stage.assets, { sizePx: 29, maxWidthPx: 513 }),
      "overlay",
    );
    const counter = stage.add(new AnimatedCounter(stage.assets, 78), "overlay");
    const takeaway = [
      "Less redistribution",
      "Better expected balance",
      "Easier horizontal scaling",
    ];
    const benefits = takeaway.map((text) =>
      stage.add(
        new TechnicalLabel(stage.assets, {
          text,
          style: "annotation",
          sizePx: 38,
        }),
        "overlay",
      ),
    );
    const joined = redistribution.addedServers[0]!;
    const selectedServer = before.physicalServers[0]!;
    const moved = redistribution.changes.find(
      (change) => change.physicalServerChanged,
    )!;
    const newRoute = virtualScaling.afterLayout.lookupPaths.find(
      (path) => path.keyId === moved.keyId,
    )!;
    const previousTokens = new Set(before.ringTokens.map((token) => token.id));
    const priorPaths = ringFailure.beforeLayout.lookupPaths;
    const parents = virtualScaling.beforeLayout.tokens.filter(
      (token) => token.serverId === selectedServer.id,
    );
    let width = -1;
    let initialRows: ReturnType<typeof layoutRow> = [];
    let finalRows: ReturnType<typeof layoutRow> = [];
    return async (frame, layout) => {
      if (width !== layout.width) {
        width = layout.width;
        const span = Math.min(width, 4.74);
        initialRows = layoutRow(
          before.physicalServers.map((server) => server.id),
          span,
          0.97,
          0.24,
        );
        finalRows = layoutRow(
          after.physicalServers.map((server) => server.id),
          span,
          0.97,
          0.24,
        );
      }
      const f = frame.frameIndex;
      const reset = progress(f, VIRTUAL.reset);
      const switching = reset < 0.51;
      const joining = started(f, VIRTUAL.join);
      const captured = started(f, VIRTUAL.capture);
      const benefitsVisible = started(f, VIRTUAL.title);
      const endFade = progress(f, VIRTUAL.title);
      const shelfFade = 1 - progress(f, VIRTUAL.clearShelf);
      const snapshot = switching ? ringFailure.after : joining ? after : before;
      const rowProgress = progress(f, VIRTUAL.join);
      const rows = joining
        ? interpolateRows(initialRows, finalRows, rowProgress)
        : initialRows;
      const highlightParent = active(f, VIRTUAL.parent);
      const transferProgress = progress(f, VIRTUAL.transfer);
      const confirmed = done(f, VIRTUAL.transfer);
      const styles = new Map<string, RingTokenStyle>();
      const keyStyles = new Map<string, RingKeyStyle>();
      const paths = new Map<string, RingPathStyle>();
      const supplementalPaths = new Map<string, RingPathStyle>();
      const sectors: RingSectorStyle[] = [];
      const attachment: Record<string, ReturnType<typeof point>> = {};
      const tasks: (void | Promise<void>)[] = [];
      let visibleVirtualTokens = 0;

      if (shelfFade > 0) {
        const shelfAlpha = Math.min(1, reset * 1.45) * shelfFade;
        const shelfY = -2.87;
        for (const row of rows) {
          const child = servers.get(row.id)!;
          const position = point(row.x, shelfY, 0.07);
          attachment[row.id] = point(row.x, shelfY - layout.ringY, 0.05);
          tasks.push(
            child.evaluate({
              position,
              scale: row.scale * 0.82,
              opacity: row.opacity * shelfAlpha,
              status:
                row.id === joined.id
                  ? "joining"
                  : highlightParent && row.id === selectedServer.id
                    ? "highlighted"
                    : "healthy",
              progress: rowProgress,
            }),
          );
        }
      }

      if (switching) {
        for (const token of snapshot.ringTokens)
          styles.set(token.id, { opacity: Math.max(0, 1 - 2 * reset) });
        for (const token of ringFailure.redistribution.removedTokens)
          styles.set(token.id, {
            opacity: Math.max(0, 0.62 - reset * 1.24),
            server: "ghost",
          });
        const fade = Math.max(0, 1 - 2 * reset);
        for (const path of priorPaths)
          paths.set(path.keyId, {
            path,
            status: "confirmed",
            opacity: 0.8 * fade,
          });
        for (const { oldPath, newPath } of failoverRoutes) {
          paths.set(oldPath.keyId, {
            path: oldPath,
            status: "confirmed",
            opacity: 0.44 * fade,
            connectEnd: false,
            showArrow: false,
          });
          supplementalPaths.set(newPath.keyId, {
            path: newPath,
            status: "confirmed",
            opacity: 0.94 * fade,
            startProgress:
              oldPath.clockwiseSweepDegrees / newPath.clockwiseSweepDegrees,
          });
        }
        for (const interval of ringFailure.before.ownershipIntervals) {
          const former = ringFailure.redistribution.removedServers.some(
            (server) => server.id === interval.serverId,
          );
          sectors.push({
            interval,
            signal: former ? "reroute" : "active",
            opacity: (former ? 0.88 : 0.15) * fade,
          });
        }
      } else {
        for (const token of snapshot.ringTokens) {
          const added = !previousTokens.has(token.id);
          const window = (added ? joinedArrival : virtualArrival).get(
            token.id,
          )!;
          const reveal = progress(f, window);
          if (reveal > 0) visibleVirtualTokens++;
          styles.set(token.id, {
            opacity: reveal,
            scale: 0.7 + 0.3 * reveal,
            label:
              added ||
              (highlightParent && token.serverId === selectedServer.id),
            virtual:
              added && !benefitsVisible
                ? "newly-added"
                : highlightParent && token.serverId === selectedServer.id
                  ? "highlighted"
                  : "active",
          });
        }
        if (active(f, VIRTUAL.benefit) && !highlightParent) {
          before.ownershipIntervals.forEach((interval) =>
            sectors.push({
              interval,
              signal: "virtual",
              opacity: 0.3,
              progress: progress(f, VIRTUAL.benefit),
            }),
          );
        }
        if (captured) {
          redistribution.newlyCapturedOwnershipIntervals.forEach(
            (interval, index, intervals) =>
              sectors.push({
                interval,
                signal: "reroute",
                opacity: 0.81 * (1 - endFade),
                progress: progress(
                  f,
                  staggered(
                    VIRTUAL.capture,
                    index,
                    intervals.length,
                    39,
                    "sineInOut",
                  ),
                ),
              }),
          );
          if (started(f, VIRTUAL.transfer))
            paths.set(newRoute.keyId, {
              status: confirmed ? "confirmed" : "lookup",
              revealProgress: transferProgress,
              requestProgress: confirmed ? undefined : transferProgress,
              opacity: 1 - endFade,
            });
        }
      }
      for (const key of snapshot.keys)
        keyStyles.set(key.id, {
          status:
            captured && key.id === moved.keyId && !confirmed
              ? "reassignment"
              : done(f, VIRTUAL.benefit) || switching
                ? "assigned"
                : "unassigned",
          opacity:
            (joining && key.id !== moved.keyId ? 0.58 : 1) *
            (1 - endFade * 0.74),
          label:
            !benefitsVisible &&
            (switching || (joining && key.id === moved.keyId)),
        });
      await Promise.all([
        ring.evaluate({
          ...ringPlacement(layout),
          snapshotId: snapshot.id,
          redistribution: switching
            ? ringFailure.redistribution
            : joining
              ? redistribution
              : undefined,
          labelReferenceId: switching ? ringFailure.before.id : undefined,
          tokenStyles: styles,
          keyStyles,
          focusKey: moved.keyId,
          paths,
          supplementalPaths,
          sectors,
          selectedServer: highlightParent ? selectedServer.id : undefined,
          serverAnchors: attachment,
          labels: !benefitsVisible,
          opacity: 1 - endFade * 0.65,
        }),
        ...tasks,
      ]);
      if (active(f, VIRTUAL.capture) && confirmed) {
        await counter.evaluate({
          value: redistribution.summary.reassignedKeys,
          total: redistribution.summary.totalKeys,
          format: "fraction",
          caption: "KEYS REASSIGNED",
          signal: "reroute",
          scale: 0.82,
          position: point(0, -3.56, 0.44),
        });
      } else if (highlightParent) {
        await relationship.evaluate({
          text: `Server ${selectedServer.id} → ${parents.map((token) => token.id).join(" · ")}`,
          signal: "virtual",
          position: point(0, -3.78, 0.5),
        });
      }
      if (started(f, VIRTUAL.benefits)) {
        await Promise.all(
          benefits.map((label, index) =>
            label.evaluate({
              position: point(0, -2.46 - index * 0.54, 0.48),
              opacity: progress(
                f,
                staggered(
                  VIRTUAL.benefits,
                  index,
                  benefits.length,
                  15,
                  "cubicOut",
                ),
              ),
              signal: index === 0 ? "healthy" : "neutral",
            }),
          ),
        );
      }
      return {
        heading: {
          heading: benefitsVisible
            ? "CONSISTENT HASHING"
            : captured
              ? "Captured ownership"
              : joining
                ? `SERVER ${joined.id} JOINS`
                : "VIRTUAL NODES",
          opacity: benefitsVisible ? 0.25 + 0.75 * endFade : 1,
        },
        caption: benefitsVisible
          ? undefined
          : captured
            ? confirmed
              ? `${moved.keyId}: Server ${moved.before.serverId} → Server ${moved.after.serverId}`
              : `Server ${joined.id} takes three intervals`
            : active(f, VIRTUAL.benefit)
              ? "Smaller ownership ranges"
              : active(f, VIRTUAL.reset)
                ? "Illustrative reset · new token layout"
                : joining && visibleVirtualTokens < after.ringTokens.length
                  ? `Server ${joined.id} adds three virtual nodes`
                  : `${snapshot.physicalServers.length} servers · ${snapshot.ringTokens.length} virtual nodes`,
        state: {
          snapshotId: snapshot.id,
          ringRadius: layout.ringRadius,
          ...ringAnchors(ring, snapshot),
          hero: benefitsVisible,
          reset: active(f, VIRTUAL.reset) ? "topology-reset" : null,
          tokenCount: snapshot.ringTokens.filter((token) => token.isVirtual)
            .length,
          visibleVirtualTokens,
          visibleReassigned: confirmed
            ? redistribution.summary.reassignedKeys
            : 0,
          reassigned: joining ? redistribution.summary.reassignedKeys : 0,
          unchanged: joining
            ? redistribution.summary.unchangedKeys
            : before.keys.length,
          changedHashes: redistribution.summary.changedHashPositions,
          movedExistingTokens: redistribution.changedExistingTokenPositions,
          capturedTokens: captured
            ? redistribution.newlyCapturedOwnershipIntervals.map(
                (interval) => interval.tokenId,
              )
            : [],
          ownershipChange: confirmed
            ? {
                key: moved.keyId,
                from: moved.before.serverId,
                to: moved.after.serverId,
              }
            : null,
          final: done(f, VIRTUAL.title),
        },
      };
    };
  });
}
