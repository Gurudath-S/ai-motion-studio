import { Group } from "three";
import type { Vector3Like } from "three";
import type { FrameContext } from "../../engine/FrameContext";
import type { ResourceScope } from "../../engine/ResourceManager";
import { clamp01 } from "../../engine/Timeline";
import type { Dimensions } from "../../layout/SafeArea";
import { ThickLine } from "../../primitives/ThickLine";
import type { VisualAssets } from "./VisualAssets";

export interface Placement {
  readonly position?: Vector3Like;
  readonly scale?: number;
  readonly opacity?: number;
  readonly visible?: boolean;
}

export abstract class VisualComponent<State extends Placement> {
  readonly object = new Group();
  protected readonly resources: ResourceScope;

  constructor(assets: VisualAssets) {
    this.resources = assets.createScope();
  }

  protected place(state: Placement): number {
    const alpha = clamp01(state.opacity ?? 1);
    const { x = 0, y = 0, z = 0 } = state.position ?? {};
    this.object.position.set(x, y, z);
    this.object.scale.setScalar(state.scale ?? 1);
    this.object.visible = (state.visible ?? true) && alpha > 0;
    return alpha;
  }

  abstract evaluate(
    state: Readonly<State>,
    frame: FrameContext,
  ): void | Promise<void>;

  resize(size: Dimensions): void {
    this.object.traverse((node) => {
      if (node instanceof ThickLine) node.resize(size);
    });
  }

  async initialize(): Promise<void> {}

  dispose(): void {
    this.object.removeFromParent();
    this.resources.dispose();
    this.object.clear();
  }
}
