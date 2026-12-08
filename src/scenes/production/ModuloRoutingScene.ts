import {
  MetricCard,
  RequestParticle,
  TechnicalLabel,
  cubicTrajectory,
} from "../../components";
import { point } from "../../components/core/paths";
import {
  MODULO,
  active,
  done,
  progress,
  started,
} from "../../choreography/production";
import {
  exampleKey,
  exampleRow,
  modulo,
  moduloKeyCues,
  remainingModuloKeys,
} from "./model";
import { ModuloBoard, PROCESSOR_Y } from "./ModuloBoard";
import { productionScene } from "./ProductionStage";
import type { ProductionLayout } from "./ProductionStage";

export function ModuloRoutingScene() {
  return productionScene((stage) => {
    const board = new ModuloBoard(stage);
    const count = stage.add(new MetricCard(stage.assets, 78), "overlay");
    const destinations = stage.add(new MetricCard(stage.assets, 78), "overlay");
    const calculation = stage.add(
      new TechnicalLabel(stage.assets, { style: "expression", sizePx: 44 }),
      "overlay",
    );
    const example = stage.add(
      new RequestParticle(stage.assets, {
        size: 0.087,
        trail: true,
        halo: true,
      }),
    );
    const packets = new Map(
      remainingModuloKeys.map((key) => [
        key.id,
        stage.add(
          new RequestParticle(stage.assets, { size: 0.055, trail: true }),
        ),
      ]),
    );
    const assignments = new Map(
      modulo.before.assignments.map((item) => [item.keyId, item]),
    );
    const enter = cubicTrajectory(
      point(-1.92, 3.04, 0.29),
      point(-1.04, 2.96, 0.33),
      point(-0.42, 2.55, 0.35),
      point(0, PROCESSOR_Y + 0.48, 0.34),
    );
    const routes = new Map<string, ReturnType<typeof cubicTrajectory>>();
    let width = -1;
    function prepare(layout: ProductionLayout) {
      if (width === layout.width) return;
      width = layout.width;
      for (const item of modulo.before.assignments) {
        const to = board.localCell(
          layout,
          item.serverId!,
          item.keyId,
          "initial",
        );
        routes.set(
          item.keyId,
          cubicTrajectory(
            point(0, PROCESSOR_Y - 0.52, 0.31),
            point(0, 0.97, 0.42),
            point(to.x, 0.61, 0.43),
            to,
          ),
        );
      }
    }
    return async (frame, layout) => {
      prepare(layout);
      const f = frame.frameIndex;
      const landedExample = done(f, MODULO.exampleTravel);
      const staged = modulo.before.assignments.filter((item) =>
        item.keyId === exampleKey.id
          ? landedExample
          : done(f, moduloKeyCues.get(item.keyId)!),
      );
      const showConcrete = started(f, MODULO.concrete);
      const formula = [
        "hash(key) %",
        showConcrete ? String(modulo.beforeLayout.divisor) : "N",
      ];
      const reading = active(f, MODULO.hash) || active(f, MODULO.example);
      const showingDestination = active(f, MODULO.destination);
      if (active(f, MODULO.hash)) {
        example.evaluate({
          trajectory: enter,
          progress: progress(f, MODULO.hash),
          status: "active",
        });
      } else if (active(f, MODULO.exampleTravel) && !landedExample) {
        example.evaluate({
          trajectory: routes.get(exampleKey.id)!,
          progress: progress(f, MODULO.exampleTravel),
          status: "rerouted",
        });
      }
      for (const [id, packet] of packets) {
        const window = moduloKeyCues.get(id)!;
        if (active(f, window) && !done(f, window))
          packet.evaluate({
            trajectory: routes.get(id)!,
            progress: progress(f, window),
            status:
              assignments.get(id)?.serverId === exampleRow.serverId
                ? "successful"
                : "active",
          });
      }
      const confirmation =
        landedExample && f < MODULO.exampleTravel.end + 20
          ? (f - MODULO.exampleTravel.end + 1) / 21
          : 0;
      const tasks: Promise<void>[] = [
        board.evaluate(layout, {
          assignments: staged,
          processor: {
            segments: formula,
            status: active(f, MODULO.hash)
              ? "receiving"
              : reading && !landedExample
                ? "processing"
                : landedExample
                  ? "confirmed"
                  : "idle",
            highlight: showConcrete ? 1 : undefined,
          },
          focus:
            (reading || showingDestination) && started(f, MODULO.example)
              ? (exampleRow.serverId ?? undefined)
              : undefined,
          pulse: confirmation,
        }),
      ];
      if (reading || showingDestination)
        tasks.push(
          calculation.evaluate({
            text: showingDestination
              ? `Index ${exampleRow.remainder} → Server ${exampleRow.serverId}`
              : active(f, MODULO.hash)
                ? `hash(key) = ${exampleKey.hash}`
                : exampleRow.expression,
            position: point(0, 2.89, 0.42),
            signal: landedExample ? "healthy" : "reroute",
          }),
        );
      if (started(f, MODULO.expansion)) {
        tasks.push(
          count.evaluate({
            position: point(-1.16, -2.71, 0.24),
            value: String(staged.length),
            caption: "KEYS",
            signal: "active",
          }),
          destinations.evaluate({
            position: point(1.16, -2.71, 0.24),
            value: String(modulo.beforeLayout.divisor),
            caption: "SERVERS",
            signal: "healthy",
          }),
        );
      }
      await Promise.all(tasks);
      return {
        heading: {
          heading: "Traditional routing",
          eyebrow: f < MODULO.concrete.start ? "BEFORE FAILURE" : undefined,
        },
        caption:
          f < MODULO.concrete.start
            ? "Illustrative reset"
            : showingDestination
              ? `Server ${exampleRow.serverId} owns hash ${exampleKey.hash}`
              : reading
                ? "The remainder selects the server index"
                : started(f, MODULO.hold)
                  ? "Ordered array · stable key hashes"
                  : undefined,
        state: {
          snapshotId: modulo.before.id,
          divisor: showConcrete ? modulo.beforeLayout.divisor : null,
          assignments: staged.map(({ keyId, keyHash, serverId }) => ({
            keyId,
            keyHash,
            serverId,
          })),
          example: reading
            ? {
                hash: exampleKey.hash,
                remainder: exampleRow.remainder,
                destination: exampleRow.serverId,
                confirmed: landedExample,
              }
            : null,
          board: board.debugTransforms(),
        },
      };
    };
  });
}
