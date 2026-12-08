import {
  AssociationLine,
  ConnectionLine,
  DatabaseNode,
  ErrorTether,
  GlowHalo,
  HashRing,
  ParticleStream,
  RequestParticle,
  ServerNode,
  ShatterEffect,
  TechnicalLabel,
  clockwiseTrajectory,
  cubicTrajectory,
  piecewiseTrajectory,
  quadraticTrajectory,
  shatterVisibility,
  straightTrajectory,
} from "../components";
import type { RequestStatus } from "../components";
import { point } from "../components/core/paths";
import type { EducationalSimulation } from "../simulation";
import type { ShowcaseEvaluator, ShowcaseStage } from "./ShowcaseStage";

export function connectionsShowcase(stage: ShowcaseStage): ShowcaseEvaluator {
  const a = stage.assets;
  const normal = stage.add(
    new ConnectionLine(a, {
      arrow: true,
      highlight: true,
      width: 4,
      signal: "active",
    }),
  );
  const association = stage.add(new AssociationLine(a));
  const tether = stage.add(new ErrorTether(a, stage.seed, "database"));
  const labels = Array.from({ length: 3 }, () =>
    stage.add(new TechnicalLabel(a, { sizePx: 31 })),
  );
  const route = cubicTrajectory(
    point(-2.41, 2.1),
    point(-0.76, 2.98),
    point(0.58, 1.16),
    point(2.41, 2.1),
  );
  normal.setTrajectory(route);
  association.setAnchors(point(-2.39, -0.28), point(2.39, -0.28));

  return async ({ state, frame, progress }) => {
    if (state.variant === "tether") {
      stage.describe(
        { heading: "Cold-cache request", eyebrow: "ERROR TETHER" },
        "The path connects to backing storage",
      );
      tether.updateAnchors(
        point(-2.43, 0.63),
        point(2.43, -0.63),
        frame.timeSeconds,
      );
      tether.evaluate({ reveal: 1, highlight: progress });
      await labels[0]!.evaluate({
        position: point(0, -1.35),
        signal: "failure",
        text: "POTENTIAL DATABASE FETCH",
      });
      return;
    }
    stage.describe({ heading: "Connection styles" });
    normal.evaluate({ reveal: 1, highlight: progress });
    association.evaluate({ reveal: 1 });
    tether.updateAnchors(
      point(-2.41, -2.28),
      point(2.41, -2.28),
      frame.timeSeconds,
    );
    tether.evaluate({ reveal: 1, highlight: progress });
    await Promise.all([
      labels[0]!.evaluate({
        position: point(0, 1.35),
        signal: "active",
        text: "REQUEST ROUTE",
      }),
      labels[1]!.evaluate({
        position: point(0, -0.81),
        signal: "virtual",
        text: "PARENT ASSOCIATION",
      }),
      labels[2]!.evaluate({
        position: point(0, -2.89),
        signal: "failure",
        text: "ERROR TETHER",
      }),
    ]);
  };
}

export function particlesShowcase(
  stage: ShowcaseStage,
  simulation: EducationalSimulation,
): ShowcaseEvaluator {
  const a = stage.assets;
  const from = point(-2.43, -0.65);
  const to = point(2.43, 0.46);
  const fail = point(2.39, -1.57);
  const curve = cubicTrajectory(
    from,
    point(-0.95, 1.85),
    point(0.66, -1.55),
    to,
  );
  const straight = straightTrajectory(from, to);
  const alternate = piecewiseTrajectory([
    quadraticTrajectory(from, point(-1.1, -0.85), point(0.08, -1.16)),
    quadraticTrajectory(point(0.08, -1.16), point(1.45, -2.04), fail),
  ]);
  const launchPath =
    simulation.scenarios.ringFailure.afterLayout.lookupPaths[0]!;
  const arc = clockwiseTrajectory(launchPath, 2.06);
  const route = stage.add(
    new ConnectionLine(a, {
      arrow: true,
      signal: "neutral",
      width: 3,
      opacity: 0.45,
    }),
  );
  const second = stage.add(
    new ConnectionLine(a, {
      dashed: true,
      arrow: true,
      signal: "reroute",
      width: 3,
      opacity: 0.7,
    }),
  );
  second.setTrajectory(alternate);
  const plane = stage.add(new HashRing(a, { guide: true }));
  const one = stage.add(
    new RequestParticle(a, { size: 0.085, halo: true, trail: true }),
  );
  const stream = stage.add(
    new ParticleStream(a, stage.seed, "opening", {
      count: 300,
      spawnFrames: 84,
      lifetimeFrames: 370,
    }),
  );
  const rerouted = stage.add(
    new ParticleStream(a, stage.seed, "redirect", {
      count: 300,
      spawnFrames: 195,
      lifetimeFrames: 360,
    }),
  );
  const start = stage.add(new TechnicalLabel(a, { sizePx: 27 }));
  const finish = stage.add(new TechnicalLabel(a, { sizePx: 27 }));

  return async ({ state, progress, frame }): ReturnType<ShowcaseEvaluator> => {
    const variant = state.variant;
    const trajectory =
      variant === "straight" ? straight : variant === "clockwise" ? arc : curve;
    if (variant === "clockwise")
      await plane.evaluate({ radius: 2.06, opacity: 0.57 });
    route.evaluate({
      trajectory,
      reveal: 1,
      signal: variant === "redirect" ? "failure" : "neutral",
    });
    if (variant === "stream" || variant === "redirect") {
      stage.describe(
        {
          heading:
            variant === "stream" ? "Request traffic" : "Traffic redirected",
          eyebrow:
            variant === "stream"
              ? "300 INSTANCED REQUESTS"
              : "SUBSEQUENT REQUESTS",
        },
        variant === "redirect"
          ? "Interrupted requests expire on the original path"
          : undefined,
      );
      if (variant === "stream") stream.evaluate({ trajectory }, frame);
      else {
        second.evaluate({ reveal: 1 });
        rerouted.evaluate(
          {
            trajectory,
            redirect: {
              frame: 115,
              trajectory: alternate,
              stallInFlight: true,
            },
          },
          frame,
        );
      }
      await Promise.all([
        start.evaluate({
          text: "SOURCE",
          signal: "neutral",
          position: point(-2.18, -1.12, 0.3),
        }),
        finish.evaluate({
          text: variant === "redirect" ? "FAILED TARGET" : "DESTINATION",
          signal: variant === "redirect" ? "failure" : "neutral",
          position: point(2.11, 0.97, 0.3),
        }),
      ]);
      return {
        instances:
          variant === "stream" ? stream.mesh.count : rerouted.mesh.count,
        capacity: 300,
      };
    }
    const status: RequestStatus =
      variant === "failed"
        ? "failed"
        : variant === "clockwise"
          ? "rerouted"
          : "active";
    stage.describe({
      heading:
        variant === "straight"
          ? "Direct request"
          : variant === "clockwise"
            ? "Ring trajectory"
            : variant === "failed"
              ? "Interrupted request"
              : "Curved request",
      eyebrow: "INDIVIDUAL PACKET",
    });
    one.evaluate({
      trajectory,
      progress: variant === "failed" ? Math.min(progress, 0.72) : progress,
      status,
    });
    return { status };
  };
}

export function effectsShowcase(stage: ShowcaseStage): ShowcaseEvaluator {
  const a = stage.assets;
  const server = stage.add(new ServerNode(a, { id: "B" }));
  const shatter = stage.add(new ShatterEffect(a, stage.seed, "B"));
  const halo = stage.add(new GlowHalo(a));
  const database = stage.add(
    new DatabaseNode(a, { shake: { amplitude: 0.087, frequency: 4 } }),
  );

  return async ({ state, progress, frame }) => {
    if (state.variant === "shake") {
      stage.describe(
        { heading: "Warning feedback", eyebrow: "DATABASE PRESSURE" },
        "The shake settles back to its base position",
      );
      await database.evaluate(
        {
          status: "warning",
          position: point(0, 0.38),
          scale: 1.83,
          shakeProgress: progress,
          pulse: progress,
        },
        frame,
      );
      return;
    }
    if (state.variant === "pulse") {
      stage.describe({
        heading: "Confirmation pulse",
        eyebrow: "HEALTHY INFRASTRUCTURE",
      });
      halo.evaluate({
        radius: 1.84,
        signal: "healthy",
        intensity: 0.3 + 0.24 * Math.sin(Math.PI * progress),
      });
      await server.evaluate({
        status: "highlighted",
        scale: 1.32,
        pulse: progress,
      });
      return;
    }
    const status =
      progress === 1 ? "ghost" : progress > 0 ? "failed" : "healthy";
    const opacity = progress === 1 ? 1 : shatterVisibility(progress).intact;
    stage.describe({
      heading: "Server failure",
      eyebrow: progress === 1 ? "OFFLINE GHOST" : "SEEDED FRAGMENTS",
    });
    shatter.evaluate({ progress, distance: 1.33, scale: 1.24 });
    await server.evaluate({ status, opacity, scale: 1.47 });
    return {
      fragments: shatter.object.visible ? shatter.object.children.length : 0,
      status,
    };
  };
}
