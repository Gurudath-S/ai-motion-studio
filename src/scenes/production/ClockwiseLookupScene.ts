import { RingComposition, TechnicalLabel } from "../../components";
import type {
  RingKeyStyle,
  RingPathStyle,
  RingTokenStyle,
} from "../../components";
import { point } from "../../components/core/paths";
import {
  LOOKUP,
  active,
  done,
  progress,
  started,
  staggered,
} from "../../choreography/production";
import { scalePing } from "../../components/effects/feedback";
import {
  confirmedLookups,
  lookupCues,
  lookupPaths,
  ringFailure,
} from "./model";
import { makeOwnershipMetrics, ringAnchors, ringPlacement } from "./ringShared";
import { productionScene } from "./ProductionStage";

export function ClockwiseLookupScene() {
  return productionScene((stage) => {
    const before = ringFailure.before;
    const ring = stage.add(
      new RingComposition(stage.assets, [before], { animatedPaths: true }),
    );
    ring.ring.object.name = "ring:primary";
    const callout = stage.add(
      new TechnicalLabel(stage.assets, { style: "expression", sizePx: 36 }),
      "overlay",
    );
    const zero = stage.add(
      new TechnicalLabel(stage.assets, { style: "technical", sizePx: 33 }),
      "overlay",
    );
    const showMetrics = makeOwnershipMetrics(stage);
    const firstPath = lookupPaths[0]!;
    const tokenCues = before.ringTokens.map((_, i) =>
      staggered(LOOKUP.servers, i, before.ringTokens.length, 42, "cubicOut"),
    );
    const keyCues = before.keys.map((_, i) =>
      staggered(LOOKUP.keys, i, before.keys.length, 29, "cubicOut"),
    );
    return async (frame, layout) => {
      const f = frame.frameIndex;
      const tokenStyles = new Map<string, RingTokenStyle>();
      const keyStyles = new Map<string, RingKeyStyle>();
      const paths = new Map<string, RingPathStyle>();
      const activePaths = lookupPaths.filter(
        (path) =>
          active(f, lookupCues.get(path.keyId)!) &&
          !done(f, lookupCues.get(path.keyId)!),
      );
      const focus = activePaths.at(-1);
      const firstExample = f < LOOKUP.k2.start && started(f, LOOKUP.k1);
      const ownership = started(f, LOOKUP.ownership);
      const confirmed = confirmedLookups(f);
      for (const [i, token] of before.ringTokens.entries()) {
        const reveal = progress(f, tokenCues[i]!);
        const pulse = confirmed.reduce((value, path) => {
          if (path.destinationTokenId !== token.id) return value;
          const elapsed = f - (lookupCues.get(path.keyId)!.end - 1);
          return Math.max(
            value,
            elapsed < 24 ? scalePing(elapsed / 24, 0, 0.78) : 0,
          );
        }, 0);
        tokenStyles.set(token.id, {
          opacity: reveal,
          scale: 0.78 + 0.22 * reveal,
          pulse,
          server:
            focus?.destinationTokenId === token.id ? "highlighted" : "healthy",
        });
      }
      for (const [i, key] of before.keys.entries()) {
        const routeCue = lookupCues.get(key.id)!;
        const confirmedKey = done(f, routeCue);
        const playing = active(f, routeCue) && !confirmedKey;
        const reveal = progress(f, keyCues[i]!);
        keyStyles.set(key.id, {
          opacity:
            reveal * (firstExample && key.id !== firstPath.keyId ? 0.5 : 1),
          labelSignal: focus?.keyId === key.id ? "reroute" : "neutral",
          status: confirmedKey ? "assigned" : playing ? "lookup" : "unassigned",
        });
        if (started(f, routeCue)) {
          const t = progress(f, routeCue);
          paths.set(key.id, {
            revealProgress: t,
            requestProgress: playing ? t : undefined,
            status: confirmedKey ? "confirmed" : "lookup",
            opacity: playing ? 1 : ownership ? 0.8 : 0.54,
          });
        }
      }
      await ring.evaluate({
        ...ringPlacement(layout),
        snapshotId: before.id,
        tokenStyles,
        keyStyles,
        paths,
        sectors: ownership
          ? before.ownershipIntervals.map((interval) => ({
              interval,
              signal: "active",
              opacity: 0.38,
              progress: progress(f, LOOKUP.sectors),
            }))
          : [],
        focusKey: firstPath.keyId,
      });
      const tasks: Promise<void>[] = [];
      if (ownership) {
        tasks.push(showMetrics());
      } else if (focus || active(f, LOOKUP.k1Confirm)) {
        const example = focus ?? firstPath;
        tasks.push(
          callout.evaluate({
            text: example.wrapsAround
              ? `${example.keyId} → ${example.destinationServerId} · across 0`
              : `${example.keyId} → ${example.destinationServerId} · ${Math.round(example.clockwiseSweepDegrees)}°`,
            signal: focus ? "reroute" : "healthy",
            position: point(0, -2.63, 0.55),
          }),
        );
      } else if (active(f, LOOKUP.servers)) {
        tasks.push(
          callout.evaluate({
            text: "Clockwise lookup",
            signal: "neutral",
            position: point(0, layout.ringY, 0.55),
            opacity: 1 - progress(f, LOOKUP.servers),
          }),
        );
      }
      if (focus?.wrapsAround)
        tasks.push(
          zero.evaluate({
            text: "0",
            signal: "reroute",
            position: point(0, layout.ringY + layout.ringRadius + 0.43, 0.55),
          }),
        );
      await Promise.all(tasks);
      return {
        heading: {
          heading: ownership
            ? "First server clockwise"
            : active(f, LOOKUP.routes)
              ? "First server clockwise"
              : "THE HASH RING",
        },
        caption: ownership
          ? "Keys per server"
          : active(f, LOOKUP.servers)
            ? f === LOOKUP.servers.start
              ? "Increasing values move clockwise"
              : "hash(server) → ring position"
            : active(f, LOOKUP.keys)
              ? "hash(key) → ring position"
              : focus?.wrapsAround
                ? "The lookup wraps clockwise through zero"
                : "The key stays at its hash position",
        state: {
          snapshotId: before.id,
          ringRadius: layout.ringRadius,
          ...ringAnchors(ring, before),
          confirmed: confirmed.map((path) => ({
            keyId: path.keyId,
            serverId: path.destinationServerId,
          })),
          lookup: focus
            ? {
                keyId: focus.keyId,
                serverId: focus.destinationServerId,
                sweep: focus.clockwiseSweepDegrees,
                wraps: focus.wrapsAround,
              }
            : null,
        },
      };
    };
  });
}
