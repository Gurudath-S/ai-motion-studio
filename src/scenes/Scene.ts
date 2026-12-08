import type { Box3, Group } from "three";
import type { CameraPose, CameraRig } from "../engine/CameraRig";
import type { FrameContext } from "../engine/FrameContext";
import type { ResourceScope } from "../engine/ResourceManager";
import type { LayoutManager } from "../layout/LayoutManager";
import type { RenderPreset } from "../config/renderPresets";

export interface ViewportContext {
  readonly preset: RenderPreset;
  readonly width: number;
  readonly height: number;
  readonly layout: LayoutManager;
  /** Default rig is reset before setup and resize. */
  readonly camera: CameraRig;
}

type SceneValue =
  | string
  | number
  | boolean
  | null
  | readonly SceneValue[]
  | { readonly [key: string]: SceneValue };
export type SceneState = Readonly<Record<string, SceneValue>>;

export interface SceneView {
  readonly world: Group;
  readonly overlay: Group;
}

export interface SceneInitContext extends SceneView {
  readonly resources: ResourceScope;
  readonly viewport: ViewportContext;
  readonly seed: number;
}

export interface SceneEvaluation {
  readonly camera?: CameraPose;
  readonly state?: SceneState;
  readonly essentialBounds?: Box3;
}

export interface MotionScene {
  initialize(context: SceneInitContext): void | Promise<void>;
  evaluate(
    context: FrameContext,
  ): SceneEvaluation | void | Promise<SceneEvaluation | void>;
  onResize?(viewport: ViewportContext): void;
  dispose?(): void;
}

export interface SceneRegistration {
  readonly id: string;
  readonly create: () => MotionScene;
}

export interface TransitionContext {
  readonly frameIndex: number;
  readonly progress: number;
  readonly ownerId: string;
  readonly outgoing: {
    readonly frame: FrameContext;
    readonly view: SceneView;
    readonly evaluation: SceneEvaluation;
  };
  readonly incoming: {
    readonly frame: FrameContext;
    readonly view: SceneView;
    readonly evaluation: SceneEvaluation;
  };
}

export interface SceneTransition {
  initialize(context: SceneInitContext): void | Promise<void>;
  evaluate(
    context: TransitionContext,
  ): CameraPose | void | Promise<CameraPose | void>;
  onResize?(viewport: ViewportContext): void;
  dispose?(): void;
}

export interface TransitionRegistration {
  readonly from: string;
  readonly to: string;
  readonly startFrame: number;
  readonly endFrame: number;
  readonly create: () => SceneTransition;
}
