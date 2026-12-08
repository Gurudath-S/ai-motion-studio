import { Group, Scene } from "three";
import { deriveSeed } from "../animation/seededRandom";
import type { SceneDefinition } from "./Timeline";
import { animationProgress, Timeline } from "./Timeline";
import { ResourceManager, ResourceScope } from "./ResourceManager";
import type {
  MotionScene,
  SceneEvaluation,
  SceneInitContext,
  SceneRegistration,
  SceneTransition,
  SceneView,
  TransitionRegistration,
  ViewportContext,
} from "../scenes/Scene";

interface SceneInstance<T> extends SceneView {
  readonly component: T;
  readonly resources: ResourceScope;
}

interface ActiveScene extends SceneEvaluation {
  readonly ownerId: string;
  readonly renderedSceneId: string;
}

type Component = MotionScene | SceneTransition;

export class SceneManager {
  readonly world = new Scene();
  readonly overlay = new Scene();
  private readonly resources = new ResourceManager();
  private readonly registrations = new Map<string, SceneRegistration>();
  private readonly scenes = new Map<string, SceneInstance<MotionScene>>();
  private readonly transitionRegistrations: TransitionRegistration[] = [];
  private readonly transitions = new Map<
    TransitionRegistration,
    SceneInstance<SceneTransition>
  >();

  constructor(
    readonly timeline: Timeline,
    private viewport: ViewportContext,
    private readonly seed: number,
    private readonly fallback?: SceneRegistration,
  ) {}

  register(registration: SceneRegistration): void {
    this.validateId(registration.id);
    if (this.registrations.has(registration.id))
      throw new Error(`Scene already registered: ${registration.id}`);
    this.registrations.set(registration.id, registration);
  }

  registerTransition(registration: TransitionRegistration): void {
    const { from, to, startFrame, endFrame } = registration;
    const fromIndex = this.timeline.scenes.findIndex(
      (scene) => scene.id === from,
    );
    const outgoing = this.timeline.scenes[fromIndex];
    const incoming = this.timeline.scenes[fromIndex + 1];
    if (
      !outgoing ||
      incoming?.id !== to ||
      !Number.isSafeInteger(startFrame) ||
      !Number.isSafeInteger(endFrame) ||
      startFrame < outgoing.startFrame ||
      endFrame > incoming.endFrame ||
      startFrame >= outgoing.endFrame ||
      endFrame <= incoming.startFrame
    ) {
      throw new RangeError(
        "Transition must straddle the boundary of two adjacent scenes",
      );
    }
    if (
      this.transitionRegistrations.some(
        (t) => startFrame < t.endFrame && endFrame > t.startFrame,
      )
    ) {
      throw new RangeError("Transition intervals may not overlap");
    }
    this.transitionRegistrations.push(Object.freeze({ ...registration }));
  }

  private validateId(id: string): void {
    if (
      id === this.fallback?.id ||
      !this.timeline.scenes.some((scene) => scene.id === id)
    ) {
      throw new Error(`Scene ID must have its own timeline interval: ${id}`);
    }
  }

  async replace(registration: SceneRegistration): Promise<void> {
    this.validateId(registration.id);
    const replacement = await this.mount(
      registration.create(),
      registration.id,
      this.sceneOrder(registration.id),
    );
    const previous = this.scenes.get(registration.id);
    this.registrations.set(registration.id, registration);
    this.scenes.set(registration.id, replacement);
    if (previous) this.unmount(previous);
  }

  resize(viewport: ViewportContext): void {
    this.viewport = viewport;
    for (const { component } of [
      ...this.scenes.values(),
      ...this.transitions.values(),
    ]) {
      component.onResize?.(viewport);
    }
  }

  async evaluate(frameIndex: number): Promise<ActiveScene> {
    const owner = this.timeline.sceneAt(frameIndex);
    for (const instance of this.scenes.values())
      this.setVisible(instance, false);
    for (const instance of this.transitions.values())
      this.setVisible(instance, false);

    const transition = this.transitionRegistrations.find(
      (item) => frameIndex >= item.startFrame && frameIndex < item.endFrame,
    );
    let outgoingDefinition: SceneDefinition | undefined;
    let incomingDefinition: SceneDefinition | undefined;
    if (transition) {
      outgoingDefinition = this.timeline.scenes.find(
        ({ id }) => id === transition.from,
      );
      incomingDefinition = this.timeline.scenes.find(
        ({ id }) => id === transition.to,
      );
    }

    if (
      transition &&
      outgoingDefinition &&
      incomingDefinition &&
      this.registrations.has(transition.from) &&
      this.registrations.has(transition.to)
    ) {
      const outgoing = await this.loadScene(outgoingDefinition.id);
      const incoming = await this.loadScene(incomingDefinition.id);
      const from = this.timeline.context(frameIndex, outgoingDefinition);
      const to = this.timeline.context(frameIndex, incomingDefinition);
      const out = await this.evaluateInstance(outgoing, from);
      const into = await this.evaluateInstance(incoming, to);
      const instance = await this.loadTransition(transition);
      this.resetView(instance);
      const camera = await instance.component.evaluate({
        frameIndex,
        ownerId: owner.id,
        progress: animationProgress(
          frameIndex,
          transition.startFrame,
          transition.endFrame,
        ),
        outgoing: { frame: from, view: outgoing, evaluation: out },
        incoming: { frame: to, view: incoming, evaluation: into },
      });
      const evaluation = owner.id === outgoingDefinition.id ? out : into;
      return {
        ...evaluation,
        camera: camera ?? evaluation.camera,
        ownerId: owner.id,
        renderedSceneId: owner.id,
      };
    }

    const registration = this.registrations.get(owner.id) ?? this.fallback;
    if (!registration) throw new Error(`No scene registered for ${owner.id}`);
    const instance = await this.loadScene(registration.id);
    const evaluation = await this.evaluateInstance(
      instance,
      this.timeline.context(frameIndex, owner),
    );
    return {
      ...evaluation,
      ownerId: owner.id,
      renderedSceneId: registration.id,
    };
  }

  private async evaluateInstance(
    instance: SceneInstance<MotionScene>,
    context: ReturnType<Timeline["context"]>,
  ): Promise<SceneEvaluation> {
    this.resetView(instance);
    return (await instance.component.evaluate(context)) ?? {};
  }

  private sceneOrder(id: string): number {
    return this.timeline.scenes.findIndex((scene) => scene.id === id) + 1;
  }

  private async loadScene(id: string): Promise<SceneInstance<MotionScene>> {
    const existing = this.scenes.get(id);
    if (existing) return existing;
    const registration = this.registrations.get(id) ?? this.fallback;
    if (!registration) throw new Error(`No scene factory for ${id}`);
    const result = await this.mount(
      registration.create(),
      id,
      this.sceneOrder(id),
    );
    this.scenes.set(id, result);
    return result;
  }

  private async loadTransition(
    registration: TransitionRegistration,
  ): Promise<SceneInstance<SceneTransition>> {
    const existing = this.transitions.get(registration);
    if (existing) return existing;
    const result = await this.mount(
      registration.create(),
      `${registration.from}→${registration.to}`,
      this.timeline.scenes.length + 1,
    );
    this.transitions.set(registration, result);
    return result;
  }

  private async mount<T extends Component>(
    component: T,
    id: string,
    order: number,
  ): Promise<SceneInstance<T>> {
    const instance = {
      component,
      world: new Group(),
      overlay: new Group(),
      resources: this.resources.createScope(),
    };
    const context: SceneInitContext = {
      ...instance,
      viewport: this.viewport,
      seed: deriveSeed(this.seed, id),
    };
    instance.world.name = id;
    instance.overlay.name = id;
    instance.world.renderOrder = order;
    instance.overlay.renderOrder = order;
    this.setVisible(instance, false);
    try {
      await component.initialize(context);
      component.onResize?.(this.viewport);
      this.world.add(instance.world);
      this.overlay.add(instance.overlay);
      return instance;
    } catch (error) {
      try {
        this.unmount(instance);
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          `Failed to initialize ${id}`,
          { cause: cleanupError },
        );
      }
      throw error;
    }
  }

  private setVisible(view: SceneView, visible: boolean): void {
    view.world.visible = visible;
    view.overlay.visible = visible;
  }

  private resetView(view: SceneView): void {
    this.setVisible(view, true);
    for (const group of [view.world, view.overlay]) {
      group.position.set(0, 0, 0);
      group.quaternion.identity();
      group.scale.setScalar(1);
    }
  }

  private unmount({
    world,
    overlay,
    component,
    resources,
  }: SceneInstance<Component>): void {
    world.removeFromParent();
    overlay.removeFromParent();
    try {
      component.dispose?.();
    } finally {
      world.clear();
      overlay.clear();
      resources.dispose();
    }
  }

  disposeInstances(): void {
    const failures: unknown[] = [];
    for (const item of [
      ...this.transitions.values(),
      ...this.scenes.values(),
    ]) {
      try {
        this.unmount(item);
      } catch (error) {
        failures.push(error);
      }
    }
    this.scenes.clear();
    this.transitions.clear();
    if (failures.length)
      throw new AggregateError(failures, "Scene disposal failed");
  }
}
