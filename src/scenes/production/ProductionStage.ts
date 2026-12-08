import { Box3, Group } from "three";
import type { Object3D } from "three";
import {
  SectionHeading,
  TechnicalLabel,
  VisualAssets,
  publishedBounds,
  safeWorldArea,
} from "../../components";
import type { HeadingState } from "../../components";
import type { Signal } from "../../config/visualTokens";
import type { FrameContext } from "../../engine/FrameContext";
import { ThickLine } from "../../primitives/ThickLine";
import type {
  MotionScene,
  SceneInitContext,
  SceneState,
  ViewportContext,
} from "../Scene";

export interface ProductionLayout {
  readonly width: number;
  readonly height: number;
  readonly landscape: boolean;
  readonly ringRadius: number;
  readonly ringY: number;
}

export interface ProductionBeat {
  readonly heading: HeadingState;
  readonly caption?: string;
  readonly captionSignal?: Signal;
  readonly state?: SceneState;
}

export type ProductionBuilder = (
  stage: ProductionStage,
) => (
  frame: FrameContext,
  layout: ProductionLayout,
) => ProductionBeat | Promise<ProductionBeat>;

export class ProductionStage {
  readonly assets: VisualAssets;
  readonly world = new Group();
  readonly overlay = new Group();
  readonly seed: number;
  private readonly heading: SectionHeading;
  private readonly hero: SectionHeading;
  private readonly footer: TechnicalLabel;
  private readonly bounds = new Box3();
  private readonly textBounds = new Box3();
  private readonly components: Object3D[] = [];
  layout!: ProductionLayout;

  constructor(private readonly context: SceneInitContext) {
    this.seed = context.seed;
    this.assets = context.resources.use(new VisualAssets());
    this.heading = context.resources.use(
      new SectionHeading(this.assets, { maxWidthPx: 565 }),
    );
    this.hero = context.resources.use(
      new SectionHeading(this.assets, { hero: true, maxWidthPx: 600 }),
    );
    this.footer = context.resources.use(
      new TechnicalLabel(this.assets, {
        style: "annotation",
        sizePx: 34,
        maxWidthPx: 575,
      }),
    );
    this.overlay.add(this.heading.object, this.hero.object, this.footer.object);
    context.world.add(this.world);
    context.overlay.add(this.overlay);
    this.resize(context.viewport);
  }

  add<T extends { object: Object3D; dispose(): void }>(
    component: T,
    layer: "world" | "overlay" = "world",
  ): T {
    this.context.resources.use(component);
    this[layer].add(component.object);
    this.components.push(component.object);
    return component;
  }

  resize(viewport: ViewportContext): void {
    const safe = safeWorldArea(viewport, 0);
    const offset =
      ((viewport.width / 2 - viewport.layout.safeCenter.x) * safe.width) /
      viewport.layout.safeArea.width;
    const width = Math.min(
      safe.width - 2 * Math.abs(offset) - 0.28,
      safe.landscape ? 7.9 : 4.88,
    );
    this.layout = {
      width,
      height: Math.min(safe.height - 0.3, 10.15),
      landscape: safe.landscape,
      // Shared by the hash-space, lookup, failover and virtual-node beats.
      ringRadius: Math.min(width * 0.409, safe.landscape ? 2.18 : 2),
      ringY: 0.43,
    };
    this.world.position.copy(safe.center);
    this.world.position.x += offset;
    this.overlay.position.copy(this.world.position);
    this.world.traverse((node) => {
      if (node instanceof ThickLine) node.resize(viewport);
    });
    this.overlay.traverse((node) => {
      if (node instanceof ThickLine) node.resize(viewport);
    });
  }

  reset(): void {
    for (const component of this.components) component.visible = false;
  }

  async finish(beat: ProductionBeat) {
    const isHero = beat.state?.hero === true;
    this.heading.object.visible = !isHero;
    this.hero.object.visible = isHero;
    const title = isHero ? this.hero : this.heading;
    await Promise.all([
      title.evaluate({
        position: {
          x: 0,
          y: this.layout.height / 2 - (isHero ? 1.02 : 0.82),
          z: 0.6,
        },
        ...beat.heading,
      }),
      this.footer.evaluate({
        text: beat.caption ?? "",
        visible: !!beat.caption,
        signal: beat.captionSignal ?? "neutral",
        position: { x: 0, y: -this.layout.height / 2 + 0.68, z: 0.6 },
      }),
    ]);
    publishedBounds(this.world, this.bounds);
    this.bounds.union(publishedBounds(this.overlay, this.textBounds));
    return {
      essentialBounds: this.bounds,
      state: {
        title: beat.heading.heading,
        caption: beat.caption ?? null,
        ...beat.state,
      },
    };
  }
}

export function productionScene(build: ProductionBuilder): MotionScene {
  let stage: ProductionStage;
  let evaluate: ReturnType<ProductionBuilder>;
  return {
    initialize(context) {
      stage = new ProductionStage(context);
      evaluate = build(stage);
    },
    onResize(viewport) {
      stage.resize(viewport);
    },
    async evaluate(frame) {
      stage.reset();
      return stage.finish(await evaluate(frame, stage.layout));
    },
  };
}
