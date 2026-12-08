import {
  AnimatedCounter,
  FormulaDisplay,
  MetricCard,
  SectionHeading,
  SplitFlapDigit,
  StatusLabel,
  TechnicalLabel,
} from "../components";
import { point } from "../components/core/paths";
import type { EducationalSimulation } from "../simulation";
import type { ShowcaseEvaluator, ShowcaseStage } from "./ShowcaseStage";

export function typographyShowcase(
  stage: ShowcaseStage,
  simulation: EducationalSimulation,
): ShowcaseEvaluator {
  const a = stage.assets;
  const hero = stage.add(
    new SectionHeading(a, { hero: true, maxWidthPx: 690 }),
  );
  const detail = stage.add(new TechnicalLabel(a, { sizePx: 33 }));
  const formula = stage.add(
    new FormulaDisplay(
      a,
      [
        { text: "hash(key)", width: 2.4 },
        { text: "%", width: 0.64 },
        { text: "3", width: 0.64 },
      ],
      59,
    ),
  );
  const stationary = stage.add(
    new FormulaDisplay(a, [{ text: "hash(key) %", width: 3.4 }], 62),
  );
  const flap = stage.add(new SplitFlapDigit(a));
  const counter = stage.add(new AnimatedCounter(a, 96));
  const card = stage.add(new MetricCard(a));
  const status = stage.add(new StatusLabel(a));
  const modulo = simulation.scenarios.moduloFailure;
  const summary = modulo.redistribution.summary;
  const before = String(modulo.beforeLayout.divisor),
    after = String(modulo.afterLayout.divisor);

  return async ({ state, progress }): ReturnType<ShowcaseEvaluator> => {
    const variant = state.variant;
    if (variant === "flap") {
      stage.describe(
        { heading: "Divisor change", eyebrow: "SPLIT-FLAP DIGIT" },
        `${before} → ${after}`,
      );
      await Promise.all([
        stationary.evaluate({ position: point(-0.44, 0.24, 0.05) }),
        flap.evaluate({
          from: before,
          to: after,
          progress,
          position: point(1.59, 0.24, 0.05),
        }),
      ]);
      return { digit: progress < 0.5 ? before : after };
    }
    if (variant === "formula") {
      stage.describe({
        heading: "Formula emphasis",
        eyebrow: "MODULO ROUTING",
      });
      await formula.evaluate({
        position: point(0, 0.2),
        segments: ["hash(key)", "%", before],
        highlight: 2,
      });
      return;
    }
    if (variant === "counter") {
      stage.describe({
        heading: "Reassignment count",
        eyebrow: "MODULO FIXTURE",
      });
      await counter.evaluate({
        value: summary.reassignedKeys,
        from: 0,
        progress,
        caption: "KEYS REASSIGNED",
        format: "fraction",
        total: summary.totalKeys,
        signal: "reroute",
      });
      return { value: counter.value.renderedText };
    }
    stage.describe({ heading: "Typography" });
    await Promise.all([
      hero.evaluate({
        eyebrow: "DISTRIBUTED SYSTEMS",
        heading: "Consistent hashing",
        subtitle: "Stable positions. Predictable routing.",
        position: point(0, 2.47, 0.21),
      }),
      detail.evaluate({
        text: "K1 · TOKEN B",
        signal: "neutral",
        position: point(0, 0.94, 0.21),
      }),
      formula.evaluate({
        position: point(0, -0.04),
        segments: ["hash(key)", "%", before],
        highlight: 2,
        scale: 0.85,
      }),
      card.evaluate({
        position: point(0, -1.61),
        caption: "HASH POSITIONS CHANGED",
        value: String(summary.changedHashPositions),
        signal: "healthy",
      }),
      status.evaluate({
        position: point(-0.84, -3.12),
        text: "LOOKUP COMPLETE",
        signal: "healthy",
      }),
    ]);
  };
}
