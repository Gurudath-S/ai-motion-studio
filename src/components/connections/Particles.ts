import {
  Box3,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Mesh,
  Object3D,
  Vector3,
} from "three";
import { SeededRandom, deriveSeed } from "../../animation/seededRandom";
import { SIGNAL } from "../../config/visualTokens";
import type { Signal } from "../../config/visualTokens";
import type { FrameContext } from "../../engine/FrameContext";
import { clamp01 } from "../../engine/Timeline";
import { enableBloom } from "../../engine/PostProcessing";
import { ThickLine } from "../../primitives/ThickLine";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import { diagramSurface, materialOpacity } from "../core/VisualAssets";
import type { VisualAssets } from "../core/VisualAssets";
import { pointBuffer } from "../core/paths";
import { GlowHalo } from "../effects/GlowHalo";
import type { Trajectory } from "./trajectories";

export type RequestStatus =
  "active" | "successful" | "rerouted" | "failed" | "cache-miss";
const requestSignals: Record<RequestStatus, Signal> = {
  active: "active",
  successful: "healthy",
  rerouted: "reroute",
  failed: "failure",
  "cache-miss": "failure",
};
const colors = Object.fromEntries(
  Object.entries(requestSignals).map(([status, signal]) => [
    status,
    new Color(SIGNAL[signal]).multiplyScalar(1.56),
  ]),
) as Record<RequestStatus, Color>;

export interface RequestState extends Placement {
  readonly trajectory: Trajectory;
  readonly progress: number;
  readonly status?: RequestStatus;
  readonly pulse?: number;
}

export class RequestParticle extends VisualComponent<RequestState> {
  private readonly material = this.resources.use(diagramSurface(SIGNAL.active));
  private readonly packet: Mesh;
  private readonly halo?: GlowHalo;
  private readonly trail?: ThickLine;
  private readonly trailPoints = pointBuffer(9);

  constructor(
    assets: VisualAssets,
    private readonly options: {
      size?: number;
      halo?: boolean;
      trail?: boolean;
    } = {},
  ) {
    super(assets);
    this.packet = new Mesh(assets.use(this.resources, "sphere"), this.material);
    enableBloom(this.packet);
    this.object.add(this.packet);
    if (options.halo) {
      this.halo = this.resources.use(new GlowHalo(assets));
      this.object.add(this.halo.object);
    }
    if (options.trail) {
      this.trail = this.resources.use(
        new ThickLine(this.trailPoints.length, { width: 2.5 }),
      );
      this.object.add(this.trail);
    }
  }

  evaluate(state: RequestState): void {
    const alpha = this.place(state);
    const progress = clamp01(state.progress);
    const status = state.status ?? "active";
    const signal = requestSignals[status];
    state.trajectory.sample(progress, this.packet.position);
    const size =
      (this.options.size ?? 0.073) *
      (1 + 0.12 * Math.sin(Math.PI * clamp01(state.pulse ?? progress)));
    this.packet.scale.setScalar(size);
    this.material.color.copy(colors[status]);
    materialOpacity(this.material, alpha);
    this.halo?.evaluate({
      position: this.packet.position,
      radius: size * 3.9,
      intensity: 0.42,
      opacity: alpha,
      signal,
    });
    if (this.trail) {
      this.trailPoints.forEach((point, i) =>
        state.trajectory.sample(
          Math.max(
            0,
            progress - (1 - i / (this.trailPoints.length - 1)) * 0.13,
          ),
          point,
        ),
      );
      this.trail.setPoints(this.trailPoints);
      this.trail.material.opacity = alpha * 0.38;
      this.trail.material.color.set(SIGNAL[signal]);
    }
  }
}

export interface ParticleParameters {
  readonly delay: number;
  readonly lifetime: number;
  readonly speed: number;
  readonly size: number;
  readonly jitter: number;
  readonly phase: number;
  readonly brightness: number;
}

export function createParticleParameters(
  seed: number,
  id: string,
  count: number,
  spawnFrames = 100,
  lifetimeFrames = 190,
): readonly ParticleParameters[] {
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    !Number.isSafeInteger(spawnFrames) ||
    spawnFrames < 0 ||
    !Number.isSafeInteger(lifetimeFrames) ||
    lifetimeFrames < 1
  )
    throw new RangeError("Invalid stream size or timing");
  return Object.freeze(
    Array.from({ length: count }, (_, i) => {
      const random = new SeededRandom(
        deriveSeed(seed, "request-stream", id, i),
      );
      return Object.freeze({
        delay: random.int(0, spawnFrames),
        lifetime: Math.max(
          1,
          Math.round(lifetimeFrames * random.range(0.82, 1.21)),
        ),
        speed: random.range(0.87, 1.14),
        size: random.range(0.019, 0.043),
        jitter: random.range(-0.15, 0.15),
        phase: random.range(0, Math.PI * 2),
        brightness: random.range(0.7, 1.14),
      });
    }),
  );
}

export interface StreamState extends Placement {
  readonly trajectory: Trajectory;
  readonly startFrame?: number;
  readonly status?: RequestStatus;
  readonly redirect?: {
    readonly frame: number;
    readonly trajectory: Trajectory;
    readonly stallInFlight?: boolean;
  };
}

export class ParticleStream extends VisualComponent<StreamState> {
  readonly parameters: readonly ParticleParameters[];
  readonly mesh: InstancedMesh;
  private readonly matrix = new Object3D();
  private readonly color = new Color();
  private readonly material = this.resources.use(diagramSurface(SIGNAL.active));
  private readonly bounds = new Box3();
  private readonly extent = new Vector3();

  constructor(
    assets: VisualAssets,
    seed: number,
    id: string,
    options: {
      count?: number;
      spawnFrames?: number;
      lifetimeFrames?: number;
      bloom?: boolean;
    } = {},
  ) {
    super(assets);
    const count = options.count ?? 300;
    this.parameters = createParticleParameters(
      seed,
      id,
      count,
      options.spawnFrames,
      options.lifetimeFrames,
    );
    this.material.color.setRGB(1, 1, 1);
    this.mesh = this.resources.use(
      new InstancedMesh(
        assets.use(this.resources, "packet"),
        this.material,
        count,
      ),
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.boundingBox = this.bounds;
    this.mesh.frustumCulled = false;
    if (options.bloom ?? true) enableBloom(this.mesh);
    this.object.add(this.mesh);
  }

  evaluate(state: StreamState, frame: FrameContext): void {
    const alpha = this.place(state);
    materialOpacity(this.material, alpha);
    const redirect = state.redirect;
    const start = state.startFrame ?? 0;
    this.bounds.makeEmpty();
    let count = 0;
    for (const param of this.parameters) {
      const birth = start + param.delay;
      const age = frame.frameIndex - birth;
      const lifetime = Math.max(1, Math.round(param.lifetime / param.speed));
      if (age < 0 || age >= lifetime) continue;
      const redirected = redirect !== undefined && birth >= redirect.frame;
      const stalled =
        redirect !== undefined &&
        !redirected &&
        (redirect.stallInFlight ?? true) &&
        frame.frameIndex >= redirect.frame;
      const progress = (stalled ? redirect.frame - birth : age) / lifetime;
      const trajectory = redirected ? redirect.trajectory : state.trajectory;
      trajectory.sample(progress, this.matrix.position);
      const envelope = Math.sin(Math.PI * progress);
      this.matrix.position.y +=
        Math.sin(param.phase + progress * 8) * envelope * param.jitter;
      this.matrix.position.x += param.jitter * envelope * 0.6;
      this.matrix.position.z += param.jitter * envelope * 0.72;
      const size = param.size * (0.35 + 0.65 * envelope);
      this.matrix.scale.setScalar(size);
      this.matrix.updateMatrix();
      this.mesh.setMatrixAt(count, this.matrix.matrix);
      this.color
        .copy(
          colors[
            stalled
              ? "failed"
              : redirected
                ? "rerouted"
                : (state.status ?? "active")
          ],
        )
        .multiplyScalar(param.brightness);
      this.mesh.setColorAt(count, this.color);
      this.bounds.expandByPoint(
        this.extent.copy(this.matrix.position).addScalar(size),
      );
      this.bounds.expandByPoint(
        this.extent.copy(this.matrix.position).addScalar(-size),
      );
      count++;
    }
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
