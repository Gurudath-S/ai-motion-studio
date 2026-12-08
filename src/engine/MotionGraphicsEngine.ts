import { Color, DirectionalLight, Mesh } from "three";
import type { WebGLRenderer } from "three";
import { Text } from "troika-three-text";
import {
  DEFAULT_PREVIEW_PRESET,
  isRenderPreset,
  RENDER_PRESETS,
} from "../config/renderPresets";
import type { RenderPreset } from "../config/renderPresets";
import { createLighting } from "../config/materials";
import { PRODUCTION_TIMELINE, VIDEO } from "../config/video.config";
import { LayoutManager } from "../layout/LayoutManager";
import { BackgroundGrid } from "../primitives/BackgroundGrid";
import type { GridOptions } from "../primitives/BackgroundGrid";
import { initializeFonts } from "../primitives/Typography";
import type {
  SceneRegistration,
  SceneState,
  TransitionRegistration,
  ViewportContext,
} from "../scenes/Scene";
import { PreviewController } from "../preview/PreviewController";
import type { PlaybackSpeed } from "../preview/PreviewController";
import { CameraRig } from "./CameraRig";
import type { CameraSettings } from "./CameraRig";
import { PostProcessing } from "./PostProcessing";
import type { BloomSettings } from "./PostProcessing";
import { createRenderer, resizeRenderer } from "./Renderer";
import type { RenderSettings } from "./Renderer";
import { SceneManager } from "./SceneManager";
import { Timeline } from "./Timeline";

export interface FrameInfo {
  readonly frameIndex: number;
  readonly timeSeconds: number;
  readonly fps: number;
  readonly totalFrames: number;
  readonly durationSeconds: number;
  readonly sceneId: string;
  readonly renderedSceneId: string;
  readonly localFrame: number;
  readonly sceneProgress: number;
  readonly state: SceneState | null;
}

export interface RenderDiagnostics {
  readonly drawCalls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
  readonly frameMs: number;
  readonly essentialContentClipped: boolean | null;
}

export interface FrameHealth {
  readonly visibleMeshes: number;
  readonly invalidNodes: readonly string[];
}

export interface EngineOptions {
  readonly timeline?: Timeline;
  readonly preset?: RenderPreset;
  readonly fallbackScene?: SceneRegistration;
  readonly seed?: number;
  readonly camera?: CameraSettings;
  readonly render?: RenderSettings;
  readonly bloom?: BloomSettings;
  readonly grid?: GridOptions;
  readonly onError?: (error: unknown) => void;
}

interface Runtime {
  readonly renderer: WebGLRenderer;
  readonly grid: BackgroundGrid;
  readonly lighting: ReturnType<typeof createLighting>;
  readonly post: PostProcessing | undefined;
}

export class MotionGraphicsEngine {
  readonly timeline: Timeline;
  private readonly rig: CameraRig;
  private readonly scenes: SceneManager;
  private readonly preview: PreviewController;
  private readonly listeners = new Set<() => void>();
  private pending: Promise<unknown> = Promise.resolve();
  private initialization: Promise<void> | undefined;
  private disposal: Promise<void> | undefined;
  private runtime: Runtime | undefined;
  private ready = false;
  private exportRequested = false;
  private exportMode = false;
  private modeRequest = 0;
  private frameInfo: FrameInfo | undefined;
  private diagnostics: RenderDiagnostics | undefined;
  private preset: RenderPreset;
  private viewport: ViewportContext;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly options: EngineOptions = {},
  ) {
    this.timeline =
      options.timeline ??
      new Timeline(VIDEO.fps, VIDEO.durationSeconds, PRODUCTION_TIMELINE);
    this.preset = options.preset ?? DEFAULT_PREVIEW_PRESET;
    this.rig = new CameraRig(options.camera);
    this.viewport = this.makeViewport(this.preset);
    this.scenes = new SceneManager(
      this.timeline,
      this.viewport,
      options.seed ?? VIDEO.seed,
      options.fallbackScene,
    );
    this.preview = new PreviewController({
      fps: this.timeline.fps,
      totalFrames: this.timeline.totalFrames,
      currentFrame: () => this.getCurrentFrame(),
      present: (frame, isCurrent) =>
        this.enqueue(async () => {
          if (isCurrent()) await this.draw(frame, isCurrent);
        }),
      onChange: () => this.notify(),
      onError: (error) => this.reportError(error),
    });
  }

  registerScene(registration: SceneRegistration): void {
    if (this.initialization || this.disposal)
      throw new Error("Register scenes before initializing");
    this.scenes.register(registration);
  }

  registerTransition(registration: TransitionRegistration): void {
    if (this.initialization || this.disposal)
      throw new Error("Register transitions before initializing");
    this.scenes.registerTransition(registration);
  }

  replaceScene(registration: SceneRegistration): Promise<void> {
    this.pause();
    return this.enqueue(async () => {
      this.requireRuntime();
      this.rig.reset();
      await this.scenes.replace(registration);
      await this.draw(this.getCurrentFrame());
    });
  }

  initialize(): Promise<void> {
    if (this.disposal)
      return Promise.reject(new Error("Engine has been disposed"));
    this.initialization ??= this.enqueue(async () => {
      try {
        this.createRuntime();
        this.applyPreset(this.preset);
        await initializeFonts();
        await this.draw(0);
        if (!this.disposal) {
          this.ready = true;
          this.notify();
        }
      } catch (error) {
        this.initialization = undefined;
        try {
          this.releaseRuntime();
        } catch (cleanupError) {
          throw new AggregateError(
            [error, cleanupError],
            "Engine initialization failed",
            { cause: cleanupError },
          );
        }
        throw error;
      }
    });
    return this.initialization;
  }

  private createRuntime(): void {
    const renderer = createRenderer(this.canvas, this.options.render ?? {});
    const lighting = createLighting(this.options.render?.shadows);
    const grid = new BackgroundGrid(this.options.grid);
    try {
      const post =
        this.options.render?.postProcessing === false
          ? undefined
          : new PostProcessing(
              renderer,
              this.scenes.world,
              this.rig.camera,
              this.options.bloom,
            );
      this.runtime = { renderer, lighting, grid, post };
      this.scenes.world.add(grid, lighting);
    } catch (error) {
      grid.dispose();
      renderer.dispose();
      throw error;
    }
  }

  get renderPreset(): RenderPreset {
    return this.preset;
  }
  get layout(): LayoutManager {
    return this.viewport.layout;
  }
  get playing(): boolean {
    return this.preview.playing;
  }
  get exporting(): boolean {
    return this.exportMode || this.exportRequested;
  }
  get bloomEnabled(): boolean {
    return this.runtime?.post?.bloomEnabled ?? false;
  }
  get gridEnabled(): boolean {
    return this.runtime?.grid.visible ?? false;
  }
  isReady(): boolean {
    return this.ready;
  }
  getFrameInfo(): FrameInfo | undefined {
    return this.frameInfo;
  }
  getCurrentFrame(): number {
    return this.frameInfo?.frameIndex ?? 0;
  }
  getDiagnostics(): RenderDiagnostics | undefined {
    return this.diagnostics;
  }

  inspectFrame(): FrameHealth {
    let visibleMeshes = 0;
    const invalidNodes: string[] = [];
    for (const scene of [this.scenes.world, this.scenes.overlay]) {
      scene.traverseVisible((node) => {
        if (
          !(node instanceof Mesh) ||
          node instanceof BackgroundGrid ||
          (node instanceof Text && node.fillOpacity === 0)
        )
          return;
        visibleMeshes++;
        const materials = Array.isArray(node.material)
          ? node.material
          : [node.material];
        if (
          !node.matrixWorld.elements.every(Number.isFinite) ||
          !node.scale
            .toArray()
            .every((value) => Number.isFinite(value) && value >= 0) ||
          !materials.every(
            (material) => material.opacity >= 0 && material.opacity <= 1,
          ) ||
          (node instanceof Text &&
            node.text !== "" &&
            node.textRenderInfo?.parameters.text !== node.text)
        ) {
          invalidNodes.push(node.name || node.parent?.name || node.type);
        }
      });
    }
    return { visibleMeshes, invalidNodes };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (error) {
        this.reportError(error);
      }
    }
  }

  private reportError(error: unknown): void {
    (this.options.onError ?? console.error)(error);
  }

  play(): void {
    if (!this.ready || this.exporting) return;
    this.preview.play();
  }

  pause(): void {
    this.preview.pause();
  }
  setPlaybackSpeed(speed: PlaybackSpeed): void {
    this.preview.setSpeed(speed);
  }
  setLoop(enabled: boolean): void {
    this.preview.setLoop(enabled);
  }

  renderFrame(frameIndex: number): Promise<void> {
    this.pause();
    return this.enqueue(() => this.draw(frameIndex));
  }

  seek(frameIndex: number): Promise<void> {
    return this.renderFrame(frameIndex);
  }

  setRenderPreset(preset: RenderPreset): Promise<void> {
    this.pause();
    return this.enqueue(async () => {
      if (!isRenderPreset(preset))
        throw new RangeError(`Unknown render preset: ${preset}`);
      if (preset !== this.preset) this.applyPreset(preset);
      await this.draw(this.getCurrentFrame());
    });
  }

  setBloomEnabled(enabled: boolean): Promise<void> {
    return this.enqueue(async () => {
      const { post } = this.requireRuntime();
      if (post) post.bloomEnabled = enabled;
      await this.draw(this.getCurrentFrame());
    });
  }

  setGridEnabled(enabled: boolean): Promise<void> {
    return this.enqueue(async () => {
      this.requireRuntime().grid.visible = enabled;
      await this.draw(this.getCurrentFrame());
    });
  }

  setExportMode(enabled: boolean): Promise<void> {
    if (this.disposal)
      return Promise.reject(new Error("Engine has been disposed"));
    const request = ++this.modeRequest;
    if (enabled) {
      this.exportRequested = true;
      this.pause();
    }
    return this.enqueue(() => {
      this.exportMode = enabled;
      if (request === this.modeRequest) this.exportRequested = false;
      this.notify();
    });
  }

  captureFrame(frame?: number): Promise<Blob> {
    this.pause();
    return this.enqueue(async () => {
      await this.draw(frame ?? this.getCurrentFrame());
      // Snapshot the live back buffer in the same turn as rendering, before browser compositing.
      return new Promise<Blob>((resolve, reject) => {
        this.canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Could not encode canvas PNG"));
        }, "image/png");
      });
    });
  }

  private enqueue<T>(operation: () => T | Promise<T>): Promise<T> {
    if (this.disposal)
      return Promise.reject(new Error("Engine has been disposed"));
    const result = this.pending.then(operation);
    this.pending = result.catch(() => undefined);
    return result;
  }

  private requireRuntime(): Runtime {
    if (!this.runtime)
      throw new Error("Initialize the engine before rendering");
    return this.runtime;
  }

  private makeViewport(preset: RenderPreset): ViewportContext {
    const { width, height } = RENDER_PRESETS[preset];
    this.rig.resize(width / height);
    this.rig.reset();
    return {
      preset,
      width,
      height,
      layout: new LayoutManager({ width, height }),
      camera: this.rig,
    };
  }

  private applyPreset(preset: RenderPreset): void {
    const { renderer, post, grid } = this.requireRuntime();
    this.viewport = this.makeViewport(preset);
    this.preset = preset;
    resizeRenderer(renderer, this.viewport);
    post?.resize(RENDER_PRESETS[preset]);
    grid.resize(this.viewport);
    this.scenes.resize(this.viewport);
  }

  private async draw(
    frameIndex: number,
    isCurrent: () => boolean = () => true,
  ): Promise<void> {
    const { renderer, post } = this.requireRuntime();
    const context = this.timeline.context(frameIndex);
    const start = performance.now();
    this.rig.reset();
    const evaluated = await this.scenes.evaluate(frameIndex);
    if (!isCurrent()) return;
    if (evaluated.camera) this.rig.apply(evaluated.camera);
    const camera = this.rig.camera;
    const gl = renderer.getContext();
    if (gl.isContextLost()) throw new Error("WebGL context lost");

    renderer.info.reset();
    if (post) {
      post.render(camera);
    } else {
      renderer.setRenderTarget(null);
      renderer.setClearColor(new Color(VIDEO.backgroundColor), 1);
      renderer.render(this.scenes.world, camera);
    }
    renderer.autoClear = false;
    try {
      renderer.clearDepth();
      renderer.render(this.scenes.overlay, camera);
    } finally {
      renderer.autoClear = true;
    }
    gl.flush();

    this.frameInfo = {
      frameIndex,
      timeSeconds: context.timeSeconds,
      fps: context.fps,
      totalFrames: this.timeline.totalFrames,
      durationSeconds: this.timeline.durationSeconds,
      sceneId: evaluated.ownerId,
      renderedSceneId: evaluated.renderedSceneId,
      localFrame: context.localFrame,
      sceneProgress: context.sceneProgress,
      state: evaluated.state ?? null,
    };
    this.diagnostics = {
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      frameMs: performance.now() - start,
      essentialContentClipped: evaluated.essentialBounds
        ? this.layout.clips(evaluated.essentialBounds, camera)
        : null,
    };
    this.notify();
  }

  private releaseRuntime(): void {
    const runtime = this.runtime;
    this.runtime = undefined;
    try {
      this.scenes.disposeInstances();
    } finally {
      if (runtime) {
        const { renderer, grid, lighting, post } = runtime;
        grid.removeFromParent();
        grid.dispose();
        lighting.removeFromParent();
        lighting.traverse((light) => {
          if (light instanceof DirectionalLight) light.dispose();
        });
        post?.dispose();
        renderer.dispose();
      }
    }
  }

  dispose(): Promise<void> {
    if (this.disposal) return this.disposal;
    this.pause();
    this.ready = false;
    this.disposal = this.pending.then(() => {
      this.listeners.clear();
      this.releaseRuntime();
    });
    return this.disposal;
  }
}
