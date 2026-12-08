import { Box3, Group } from "three";
import type { Object3D } from "three";
import {
  TechnicalLabel,
  SectionHeading,
  VisualAssets,
  publishedBounds,
  safeWorldArea,
} from "../components";
import type { HeadingState, WorldArea } from "../components";
import type { FrameContext } from "../engine/FrameContext";
import type {
  SceneEvaluation,
  SceneInitContext,
  SceneState,
  ViewportContext,
} from "../scenes/Scene";
import { ThickLine } from "../primitives/ThickLine";
import type { ShowcaseSelection } from "./ShowcaseRegistry";

export interface StageFrame {
  readonly frame: FrameContext;
  readonly state: ShowcaseSelection;
  readonly progress: number;
  readonly area: WorldArea;
  readonly top: number;
  readonly bottom: number;
}

export type ShowcaseEvaluator = (
  view: StageFrame,
) => Promise<SceneState | void>;

export class ShowcaseStage {
  readonly assets: VisualAssets;
  readonly art = new Group();
  private readonly root = new Group();
  private readonly title: SectionHeading;
  private readonly caption: TechnicalLabel;
  private readonly bounds = new Box3();
  private area: WorldArea;
  private parts: { heading: HeadingState; caption?: string } = {
    heading: { heading: "" },
  };

  constructor(private readonly context: SceneInitContext) {
    this.assets = context.resources.use(new VisualAssets());
    this.title = context.resources.use(
      new SectionHeading(this.assets, { maxWidthPx: 675 }),
    );
    this.caption = context.resources.use(
      new TechnicalLabel(this.assets, { sizePx: 24, maxWidthPx: 590 }),
    );
    this.root.add(this.art, this.title.object, this.caption.object);
    context.world.add(this.root);
    this.area = safeWorldArea(context.viewport);
  }

  get seed(): number {
    return this.context.seed;
  }

  add<T extends { object: Object3D; dispose(): void }>(component: T): T {
    this.context.resources.use(component);
    this.art.add(component.object);
    return component;
  }

  describe(heading: HeadingState, caption?: string): void {
    this.parts = { heading, caption };
  }

  resize(viewport: ViewportContext): void {
    const padding = 0.15;
    const room = safeWorldArea(viewport, 0);
    const safePixels = viewport.layout.safeArea;
    const offset =
      ((viewport.width / 2 - viewport.layout.safeCenter.x) / safePixels.width) *
      room.width;
    const centeredWidth = room.width - 2 * (Math.abs(offset) + padding);
    this.area = {
      ...room,
      width: Math.min(room.width - 2 * padding, 12.2),
      height: Math.min(room.height - 2 * padding, 11.2),
    };
    this.root.position.copy(room.center);
    this.root.position.x += offset;
    // Fit the art uniformly so a centered portrait ring stays circular.
    this.art.scale.setScalar(Math.min(1, centeredWidth / this.area.width));
    this.root.traverse((node) => {
      if (node instanceof ThickLine) node.resize(viewport);
    });
  }

  async evaluate(
    evaluate: ShowcaseEvaluator,
    state: ShowcaseSelection,
    frame: FrameContext,
  ): Promise<SceneEvaluation> {
    for (const child of this.art.children) child.visible = false;
    const top = this.area.height / 2 - 0.75;
    const bottom = -this.area.height / 2 + 0.55;
    const details = await evaluate({
      frame,
      state,
      progress: frame.sceneProgress,
      area: this.area,
      top,
      bottom,
    });
    await Promise.all([
      this.title.evaluate({
        position: { x: 0, y: top, z: 0.66 },
        ...this.parts.heading,
      }),
      this.caption.evaluate({
        text: this.parts.caption ?? "",
        signal: "neutral",
        visible: !!this.parts.caption,
        position: { x: 0, y: bottom, z: 0.65 },
      }),
    ]);
    publishedBounds(this.root, this.bounds);
    return {
      essentialBounds: this.bounds,
      state: {
        variant: state.variant,
        progress: frame.sceneProgress,
        ...details,
      },
    };
  }
}
