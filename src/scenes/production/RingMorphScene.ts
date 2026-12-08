import {
  DirectionalArrow,
  HashRing,
  LineToRingMorph,
  NumberLine,
  TechnicalLabel,
} from "../../components";
import { point } from "../../components/core/paths";
import { HASH_SPACE_SIZE } from "../../algorithms/hashSpace";
import {
  MORPH,
  active,
  done,
  progress,
  started,
} from "../../choreography/production";
import { HASH_LINE_WIDTH } from "./CacheMissScene";
import { productionScene } from "./ProductionStage";

export function RingMorphScene() {
  return productionScene((stage) => {
    const a = stage.assets;
    const number = stage.add(new NumberLine(a, HASH_LINE_WIDTH));
    const morpher = stage.add(new LineToRingMorph(a));
    const ring = stage.add(new HashRing(a, { guide: true }));
    ring.object.name = "ring:primary";
    const annotation = stage.add(
      new TechnicalLabel(a, { style: "expression", sizePx: 35 }),
      "overlay",
    );
    const seamArrow = stage.add(new DirectionalArrow(a));
    return async (frame, layout) => {
      const f = frame.frameIndex;
      const morph = progress(f, MORPH.bend);
      const settled = started(f, MORPH.establish);
      const close = active(f, MORPH.close);
      if (morph === 0) {
        await number.evaluate({ position: point(0, layout.ringY), reveal: 1 });
      } else if (!started(f, MORPH.close)) {
        await morpher.evaluate({
          width: HASH_LINE_WIDTH,
          radius: layout.ringRadius,
          progress: morph,
          position: point(0, layout.ringY),
          labelHalfWidth: layout.width / 2,
        });
      } else {
        await ring.evaluate({
          radius: layout.ringRadius,
          position: point(0, layout.ringY),
          detailOpacity: progress(f, MORPH.close),
        });
        if (close) {
          seamArrow.evaluate({
            position: point(0.12, layout.ringY + layout.ringRadius, 0.12),
            direction: point(1, -0.06),
            signal: "reroute",
            scale: 0.19,
            opacity: progress(f, MORPH.close),
          });
          await annotation.evaluate({
            text: "2³² − 1 → 0",
            signal: "active",
            position: point(0, layout.ringY + layout.ringRadius + 0.38, 0.64),
          });
        } else if (settled) {
          await annotation.evaluate({
            text: "Clockwise lookup",
            signal: "neutral",
            position: point(0, layout.ringY, 0.54),
            opacity: 0.38 + 0.62 * progress(f, MORPH.establish),
          });
        }
      }
      return {
        heading: {
          heading: settled ? "THE HASH RING" : "32-BIT HASH SPACE",
          eyebrow: close ? "THE SEAM" : undefined,
        },
        caption: settled
          ? "Increasing values move clockwise"
          : close
            ? "The maximum hash comes just before zero"
            : active(f, MORPH.line) || f === MORPH.bend.start
              ? `${HASH_SPACE_SIZE.toLocaleString("en-US")} possible values`
              : "Follow the same positions as the line bends",
        state: {
          morphProgress: morph,
          ringClosed: done(f, MORPH.bend),
          ringRadius: layout.ringRadius,
          ringCenter: [
            stage.world.position.x,
            stage.world.position.y + layout.ringY,
            0,
          ],
          lineWidth: HASH_LINE_WIDTH,
        },
      };
    };
  });
}
