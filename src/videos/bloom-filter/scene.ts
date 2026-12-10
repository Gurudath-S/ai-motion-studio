import type { MotionGraphicsEngine } from "../../engine/MotionGraphicsEngine";
import { animationProgress } from "../../engine/Timeline";
import {
  ConnectionLine,
  DatabaseNode,
  RequestParticle,
  TechnicalLabel,
  cubicTrajectory,
} from "../../components";
import { point } from "../../components/core/paths";
import { productionScene } from "../../scenes/production/ProductionStage";
import { GUESTS, lookup, makeBits, POSITIONS } from "./filter";
import type { DemoKey } from "./filter";
import { BLOOM_SCENES, bloomTimeline } from "./story";
import { Tile } from "./Tile";

export function registerBloomScenes(engine: MotionGraphicsEngine) {
  for (const { id } of BLOOM_SCENES)
    engine.registerScene({ id, create: bloomScene });
}

function bloomScene() {
  return productionScene((stage) => {
    const tile = (w: number, h: number, size: number) =>
      stage.add(new Tile(stage.assets, w, h, size), "overlay");
    const label = (sizePx: number, maxWidthPx = 555) =>
      stage.add(
        new TechnicalLabel(stage.assets, {
          style: "annotation",
          sizePx,
          maxWidthPx,
        }),
        "overlay",
      );
    const names = [tile(2.25, 0.55, 34), tile(2.25, 0.55, 34)];
    const columns = [label(27), label(27)];
    const letters = Array.from({ length: 5 }, () => tile(0.62, 0.62, 42));
    const guest = tile(3.28, 0.7, 48);
    const result = label(44);
    const office = tile(2.6, 1.62, 41);
    const officeLabel = label(36);
    const officeNames = tile(2.75, 1.1, 32);
    const doorHandle = tile(0.16, 0.16, 20);
    const walk = new ConnectionLine(stage.assets, {
      arrow: true,
      dashed: true,
      width: 3,
    });
    const connector = stage.add(walk);
    const packet = stage.add(
      new RequestParticle(stage.assets, { size: 0.085, trail: true }),
    );
    const links = Array.from({ length: 2 }, () =>
      stage.add(new ConnectionLine(stage.assets, { width: 2.5, dashed: true })),
    );
    const hashers = [tile(1.83, 0.63, 32), tile(1.83, 0.63, 32)];
    const bitCells = Array.from({ length: 8 }, () => tile(0.51, 0.63, 44));
    const indices = Array.from({ length: 8 }, () => label(27));
    const memory = label(28);
    const disk = stage.add(
      new DatabaseNode(stage.assets, { label: false, radius: 0.64 }),
    );
    const diskLabel = label(32);
    const rules = [tile(4.58, 0.65, 34), tile(4.58, 0.65, 34)];
    const walkPath = cubicTrajectory(
      point(0, 0.6),
      point(-0.57, 0.2),
      point(0.52, -0.45),
      point(0, -1.06),
    );
    walk.setTrajectory(walkPath);
    const officeLookup = cubicTrajectory(
      point(0, -0.82),
      point(-0.45, -1.04),
      point(0.45, -1.1),
      point(0, -1.4),
    );
    const storagePath = cubicTrajectory(
      point(0, -0.34),
      point(0.72, -0.72),
      point(-0.49, -1.34),
      point(0, -1.74),
    );
    const bitsForAll = makeBits(GUESTS);
    const bitX = (index: number) => (index - 3.5) * 0.579;
    const inputY = 2.82;
    const bitY = 0.15;
    return async (frame) => {
      const f = frame.frameIndex;
      const t = (from: number, to: number) => animationProgress(f, from, to);
      const scene = bloomTimeline.sceneAt(f).id;
      const tasks: (void | Promise<void>)[] = [];
      /* eslint-disable no-useless-assignment -- Preserve the verified render bundle for frame-sequence resume. */
      let heading = "",
        caption = "";
      /* eslint-enable no-useless-assignment */
      let key: DemoKey | null = null;
      let trackedBits: readonly (0 | 1)[] | null = null;
      let decision: "definitely-absent" | "maybe-present" | null = null;
      let diskRead = false;
      const text = (
        item: TechnicalLabel,
        value: string,
        x: number,
        y: number,
        signal?: "active" | "healthy" | "reroute" | "neutral",
        opacity = 1,
      ) => {
        tasks.push(
          item.evaluate({
            text: value,
            position: point(x, y, 0.09),
            signal,
            opacity,
          }),
        );
      };
      const card = (
        item: Tile,
        value: string,
        x: number,
        y: number,
        signal?: "active" | "healthy" | "reroute" | "neutral" | "inactive",
        opacity = 1,
        filled = false,
      ) => {
        tasks.push(
          item.evaluate({
            text: value,
            position: point(x, y, 0.05),
            signal,
            opacity,
            filled,
          }),
        );
      };
      if (scene === "office") {
        heading = "Can we skip the trip?";
        caption = "The full guest list is in the office";
        card(guest, "Wedding entrance", 0, 1.45, "active");
        card(office, "OFFICE", 0, -2.15);
        card(doorHandle, "", 0.98, -2.36, "active");
        text(officeLabel, "Full guest list", 0, -3.29);
        connector.evaluate({
          reveal: 0.18 + 0.82 * t(24, 237),
          opacity: 0.72,
          signal: "active",
        });
        if (f >= 36)
          packet.evaluate({
            trajectory: walkPath,
            progress: t(36, 225),
            status: "active",
            opacity: 1 - t(245, 282),
          });
      } else if (
        scene === "checklist" ||
        scene === "jordan" ||
        scene === "alex"
      ) {
        heading =
          scene === "checklist"
            ? "Make a quick checklist"
            : scene === "jordan"
              ? "Jordan Lee arrives"
              : "Alex Lee arrives";
        const markedA = f >= 480,
          markedS = f >= 645;
        const alex = scene === "alex",
          jordan = scene === "jordan";
        const checkedA = alex && f >= 1360,
          checkedL = alex && f >= 1470;
        const marked = (condition: boolean, active: boolean) =>
          active ? "reroute" : condition ? "active" : "inactive";
        card(
          names[0]!,
          GUESTS[0],
          -1.23,
          2.9,
          checkedA ? "reroute" : undefined,
        );
        card(names[1]!, GUESTS[1], 1.23, 2.9, checkedL ? "reroute" : undefined);
        text(columns[0]!, "FIRST INITIAL", -1.22, 1.92);
        text(columns[1]!, "LAST INITIAL", 1.22, 1.92);
        card(
          letters[0]!,
          markedA ? "A" : "·",
          -1.55,
          1.04,
          marked(markedA, checkedA),
          1,
          markedA,
        );
        card(
          letters[1]!,
          markedS ? "S" : "·",
          -0.82,
          1.04,
          marked(markedS, false),
          1,
          markedS,
        );
        card(
          letters[2]!,
          markedA ? "R" : "·",
          0.82,
          1.04,
          marked(markedA, false),
          1,
          markedA,
        );
        card(
          letters[3]!,
          markedS ? "L" : "·",
          1.55,
          1.04,
          marked(markedS, checkedL),
          1,
          markedS,
        );
        if (scene === "checklist") {
          caption =
            f < 645 ? "Alex Rivera marks A and R" : "Sam Lee marks S and L";
          const i = markedS ? 1 : 0;
          const scale = markedS ? t(645, 700) : t(480, 535);
          if (markedA)
            for (const [j, target] of (i
              ? [-0.82, 1.55]
              : [-1.55, 0.82]
            ).entries()) {
              links[j]!.setAnchors(
                point(i ? 1.23 : -1.23, 2.57, 0.03),
                point(target, 1.41, 0.03),
              );
              links[j]!.evaluate({
                reveal: scale,
                signal: "active",
                opacity: 0.75,
              });
            }
          text(
            result,
            "Two columns. Four marks.",
            0,
            -1.12,
            "neutral",
            t(710, 756),
          );
        } else {
          key = jordan ? "Jordan Lee" : "Alex Lee";
          card(guest, key, 0, -0.41, "active");
          if (jordan && f >= 945) {
            card(letters[4]!, "J", -2.14, 0.23, "reroute");
            text(result, "J is missing", 0, -1.5, "reroute", t(945, 972));
            if (f >= 1060)
              text(
                officeLabel,
                "Skip the trip",
                0,
                -2.54,
                "healthy",
                t(1060, 1090),
              );
            decision = "definitely-absent";
          }
          if (alex) {
            if (checkedA) {
              links[0]!.setAnchors(point(-1.23, 2.57), point(-1.55, 1.41));
              links[0]!.evaluate({
                reveal: t(1360, 1405),
                signal: "reroute",
                opacity: 0.9,
              });
            }
            if (checkedL) {
              links[1]!.setAnchors(point(1.23, 2.57), point(1.55, 1.41));
              links[1]!.evaluate({
                reveal: t(1470, 1520),
                signal: "reroute",
                opacity: 0.9,
              });
              decision = "maybe-present";
            }
            if (f >= 1530 && f < 1750) {
              connector.setTrajectory(officeLookup);
              connector.evaluate({
                reveal: t(1530, 1580),
                signal: "active",
                opacity: 1 - t(1680, 1750),
              });
              if (f < 1580)
                packet.evaluate({
                  trajectory: officeLookup,
                  progress: t(1530, 1580),
                  status: "active",
                });
              text(
                officeLabel,
                "FULL GUEST LIST",
                0,
                -1.72,
                "neutral",
                t(1560, 1585) * (1 - t(1660, 1680)),
              );
              card(
                officeNames,
                GUESTS.join("\n"),
                0,
                -2.52,
                undefined,
                t(1560, 1585) * (1 - t(1660, 1680)),
              );
            }
            if (f >= 1680)
              text(
                result,
                "Alex Lee is absent",
                0,
                -2.28,
                "reroute",
                t(1680, 1715),
              );
            if (f >= 1750)
              text(
                officeLabel,
                "FALSE POSITIVE",
                0,
                -3.22,
                "reroute",
                t(1750, 1780),
              );
          }
          caption = jordan
            ? "An invited Jordan would have left a J mark"
            : f < 1680
              ? "A and L came from different guests"
              : "The initials matched. The full name didn’t.";
        }
      } else {
        const inserting = scene === "bits";
        const summary = f >= 3240;
        const jordan = f < 2900;
        heading = inserting
          ? "A Bloom filter uses bits"
          : summary
            ? "Two possible answers"
            : jordan
              ? "Look up Jordan Lee"
              : "Look up Alex Lee";
        key = inserting
          ? f < 2130
            ? null
            : f < 2370
              ? GUESTS[0]
              : GUESTS[1]
          : summary
            ? null
            : jordan
              ? "Jordan Lee"
              : "Alex Lee";
        trackedBits = inserting
          ? makeBits(f >= 2520 ? GUESTS : f >= 2310 ? [GUESTS[0]] : [])
          : bitsForAll;
        const positions = key ? POSITIONS[key] : [];
        const evaluation = key ? lookup(bitsForAll, key) : null;
        const checked = inserting ? f >= 2250 : f >= 2720;
        const resultReady =
          !inserting && !summary && (jordan ? f >= 2780 : f >= 3060);
        decision = resultReady
          ? evaluation?.maybePresent
            ? "maybe-present"
            : "definitely-absent"
          : null;
        diskRead = !inserting && !jordan && !summary && f >= 3090;
        const bitOpacity = summary ? 0.72 : 1;
        for (const [index, value] of trackedBits.entries()) {
          const selected =
            !summary &&
            checked &&
            positions.some((position) => position === index);
          card(
            bitCells[index]!,
            String(value),
            bitX(index),
            bitY,
            selected ? "reroute" : value ? "healthy" : undefined,
            bitOpacity,
            value === 1,
          );
          text(
            indices[index]!,
            String(index),
            bitX(index),
            bitY - 0.64,
            undefined,
            bitOpacity,
          );
        }
        text(
          memory,
          "BIT ARRAY IN MEMORY",
          0,
          key ? 3.54 : bitY + 0.68,
          "neutral",
          bitOpacity,
        );
        if (key) {
          card(guest, key, 0, inputY, "active");
          for (const [index, position] of positions.entries()) {
            const x = index === 0 ? -1.14 : 1.14;
            card(
              hashers[index]!,
              "Hash " + (index + 1) + "  →  " + position,
              x,
              1.83,
              checked ? "reroute" : undefined,
            );
            if (checked) {
              links[index]!.setAnchors(
                point(x, 1.47),
                point(bitX(position), bitY + 0.35),
              );
              links[index]!.evaluate({ signal: "reroute", opacity: 0.68 });
            }
          }
        }
        if (inserting) {
          caption =
            f < 2130
              ? "Start with eight zero bits"
              : "Set the positions picked by the two hashes";
          if (f >= 2310 && f < 2370)
            text(result, "Alex Rivera inserted", 0, -1.6, "healthy");
          if (f >= 2520) text(result, "Sam Lee inserted", 0, -1.6, "healthy");
        } else if (summary) {
          card(rules[0]!, "Any 0 → definitely absent", 0, -1.23, "healthy");
          card(rules[1]!, "All 1s → maybe present", 0, -2.23, "reroute");
          caption = "More filled bits make false positives more likely";
        } else {
          if (resultReady)
            text(
              result,
              jordan ? "Definitely absent" : "Maybe present",
              0,
              -1.1,
              jordan ? "healthy" : "reroute",
            );
          tasks.push(
            disk.evaluate(
              {
                status: "normal",
                position: point(0, -2.67, 0.02),
                opacity: jordan ? 0.45 : 1,
              },
              frame,
            ),
          );
          text(
            diskLabel,
            diskRead && f >= 3190 ? "Not found on disk" : "Storage",
            0,
            -3.72,
            diskRead && f >= 3190 ? "reroute" : "neutral",
          );
          if (diskRead) {
            connector.setTrajectory(storagePath);
            connector.evaluate({
              reveal: t(3090, 3170),
              signal: "reroute",
              opacity: 0.68,
            });
            if (f < 3190)
              packet.evaluate({
                trajectory: storagePath,
                progress: t(3090, 3180),
                status: "rerouted",
              });
          }
          caption = resultReady
            ? jordan
              ? "Bit 3 is zero. Skip the disk read."
              : f >= 3190
                ? "False positive · the key was absent"
                : "Both bits are one. Check disk."
            : "Check the same positions used on insert";
        }
      }
      await Promise.all(tasks);
      return {
        heading: {
          heading,
          ...(scene === "office" || f >= 3240
            ? { eyebrow: "BLOOM FILTERS" }
            : {}),
        },
        caption,
        state: {
          video: "bloom-filter",
          key,
          bits: trackedBits,
          decision,
          diskRead,
        },
      };
    };
  });
}
