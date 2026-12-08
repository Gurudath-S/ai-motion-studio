import type { FrameContext } from "../engine/FrameContext";
import type {
  MotionScene,
  SceneEvaluation,
  SceneInitContext,
  ViewportContext,
} from "../scenes/Scene";
import { createSimulation } from "../simulation";
import type { EducationalSimulation } from "../simulation";
import { hashingShowcase } from "./hashing.showcase";
import { infrastructureShowcase } from "./infrastructure.showcase";
import {
  consistentShowcase,
  moduloShowcase,
  virtualShowcase,
} from "./integrated.showcase";
import {
  connectionsShowcase,
  effectsShowcase,
  particlesShowcase,
} from "./motion.showcase";
import { ShowcaseStage } from "./ShowcaseStage";
import type { ShowcaseEvaluator } from "./ShowcaseStage";
import { showcaseSelection } from "./ShowcaseRegistry";
import type {
  ShowcaseId,
  ShowcasePatch,
  ShowcaseSelection,
} from "./ShowcaseRegistry";
import { typographyShowcase } from "./typography.showcase";

const builders = {
  infrastructure: infrastructureShowcase,
  hashing: hashingShowcase,
  connections: connectionsShowcase,
  particles: particlesShowcase,
  effects: effectsShowcase,
  typography: typographyShowcase,
  modulo: moduloShowcase,
  consistent: consistentShowcase,
  virtual: virtualShowcase,
} satisfies Record<
  ShowcaseId,
  (stage: ShowcaseStage, simulation: EducationalSimulation) => ShowcaseEvaluator
>;

const simulation = createSimulation();

export class ComponentShowcase implements MotionScene {
  private stage!: ShowcaseStage;
  private view!: ShowcaseEvaluator;
  selection: ShowcaseSelection;

  constructor(readonly id: ShowcaseId) {
    this.selection = showcaseSelection(id);
  }

  initialize(context: SceneInitContext): void {
    this.stage = new ShowcaseStage(context);
    this.view = builders[this.id](this.stage, simulation);
  }

  onResize(viewport: ViewportContext): void {
    this.stage.resize(viewport);
  }

  update(patch: ShowcasePatch): void {
    this.selection = showcaseSelection(this.id, this.selection, patch);
  }

  async evaluate(frame: FrameContext): Promise<SceneEvaluation> {
    const evaluated = await this.stage.evaluate(
      this.view,
      this.selection,
      frame,
    );
    return { ...evaluated, state: { showcase: this.id, ...evaluated.state } };
  }
}
