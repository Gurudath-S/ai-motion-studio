import { Mesh, Vector3 } from "three";
import type { BufferGeometry, MeshBasicMaterial, Vector3Like } from "three";
import { SeededRandom, deriveSeed } from "../../animation/seededRandom";
import { clamp01 } from "../../engine/Timeline";
import { ThickLine } from "../../primitives/ThickLine";
import type { ThickLineOptions } from "../../primitives/ThickLine";
import { SIGNAL } from "../../config/visualTokens";
import type { Signal } from "../../config/visualTokens";
import { enableBloom } from "../../engine/PostProcessing";
import { pointBuffer } from "../core/paths";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import { diagramSurface, materialOpacity } from "../core/VisualAssets";
import type { VisualAssets } from "../core/VisualAssets";
import { straightTrajectory } from "./trajectories";
import type { Trajectory } from "./trajectories";

const up = new Vector3(0, 1, 0);

export class DirectionalArrow extends VisualComponent<
  Placement & { direction: Vector3Like; signal?: Signal }
> {
  private readonly material = this.resources.use(diagramSurface(SIGNAL.active));
  private readonly direction = new Vector3();

  constructor(assets: VisualAssets) {
    super(assets);
    this.object.add(
      new Mesh(assets.use(this.resources, "arrow"), this.material),
    );
  }

  evaluate(
    state: Placement & { direction: Vector3Like; signal?: Signal },
  ): void {
    const alpha = this.place(state);
    this.direction.copy(state.direction).normalize();
    this.object.visible &&= this.direction.lengthSq() > 0;
    this.object.quaternion.setFromUnitVectors(
      up,
      this.direction.lengthSq() ? this.direction : up,
    );
    this.material.color.set(SIGNAL[state.signal ?? "active"]);
    materialOpacity(this.material, alpha);
  }
}

export interface ConnectionState extends Placement {
  readonly trajectory?: Trajectory;
  readonly reveal?: number;
  readonly signal?: Signal;
  readonly highlight?: number;
  readonly showArrow?: boolean;
}

export interface ConnectionOptions extends ThickLineOptions {
  readonly samples?: number;
  readonly arrow?: boolean;
  readonly highlight?: boolean;
  readonly signal?: Signal;
}

export class ConnectionLine extends VisualComponent<ConnectionState> {
  readonly line: ThickLine;
  protected readonly points: Vector3[];
  private readonly arrow?: DirectionalArrow;
  private readonly packet?: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly end = new Vector3();
  private readonly direction = new Vector3();
  private readonly color: string;
  private current?: Trajectory;

  constructor(
    assets: VisualAssets,
    private readonly options: ConnectionOptions = {},
  ) {
    super(assets);
    this.color = options.color ?? SIGNAL[options.signal ?? "active"];
    this.points = pointBuffer(options.samples ?? 41);
    this.line = this.resources.use(new ThickLine(this.points.length, options));
    this.object.add(this.line);
    if (options.arrow) {
      this.arrow = this.resources.use(new DirectionalArrow(assets));
      this.object.add(this.arrow.object);
    }
    if (options.highlight) {
      this.packet = new Mesh(
        assets.use(this.resources, "sphere"),
        this.resources.use(diagramSurface(this.color)),
      );
      this.packet.scale.setScalar(0.062);
      enableBloom(this.packet);
      this.object.add(this.packet);
    }
  }

  setTrajectory(trajectory: Trajectory): void {
    if (trajectory === this.current) return;
    this.current = trajectory;
    this.points.forEach((p, i) =>
      trajectory.sample(i / (this.points.length - 1), p),
    );
    this.line.setPoints(this.points);
  }

  setAnchors(source: Vector3Like, destination: Vector3Like): void {
    this.setTrajectory(straightTrajectory(source, destination));
  }

  evaluate(state: ConnectionState): void {
    if (state.trajectory) this.setTrajectory(state.trajectory);
    const alpha = this.place(state);
    const reveal = clamp01(state.reveal ?? 1);
    const signal = state.signal ?? this.options.signal ?? "active";
    this.line.material.color.set(state.signal ? SIGNAL[signal] : this.color);
    this.line.material.opacity = alpha * (this.options.opacity ?? 1);
    this.line.setReveal(reveal);
    if (this.arrow) {
      this.arrow.object.visible = false;
      if (this.current && reveal > 0.02 && state.showArrow !== false) {
        this.current.sample(reveal, this.end);
        this.current.sample(Math.max(0, reveal - 0.012), this.direction);
        this.direction.subVectors(this.end, this.direction);
        this.arrow.evaluate({
          position: this.end,
          direction: this.direction,
          scale: 0.16,
          opacity: alpha,
          signal,
        });
      }
    }
    if (this.packet) {
      const material = this.packet.material;
      this.packet.visible =
        this.current !== undefined && state.highlight !== undefined;
      if (state.highlight !== undefined)
        this.current?.sample(state.highlight, this.packet.position);
      material.color.set(SIGNAL[signal]).multiplyScalar(1.55);
      materialOpacity(material, alpha);
    }
  }
}

export class AssociationLine extends ConnectionLine {
  constructor(assets: VisualAssets) {
    super(assets, {
      samples: 2,
      dashed: true,
      dashSize: 0.085,
      gapSize: 0.07,
      signal: "virtual",
      width: 2,
      opacity: 0.32,
    });
  }
}

/** Seeded offsets stay on the same cable samples as the endpoints and time change. */
export class ErrorTether extends ConnectionLine {
  private readonly offsets: Float32Array;
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly normal = new Vector3();

  constructor(assets: VisualAssets, seed: number, id: string) {
    super(assets, {
      samples: 19,
      color: SIGNAL.failure,
      signal: "failure",
      width: 3,
      opacity: 0.74,
      highlight: true,
    });
    const random = new SeededRandom(deriveSeed(seed, "error-tether", id));
    this.offsets = new Float32Array(this.points.length).map(() =>
      random.range(-0.082, 0.082),
    );
  }

  updateAnchors(
    source: Vector3Like,
    destination: Vector3Like,
    seconds: number,
  ): void {
    this.from.copy(source);
    this.to.copy(destination);
    this.normal
      .set(this.from.y - this.to.y, this.to.x - this.from.x, 0)
      .normalize();
    const offsets = this.offsets;
    const from = this.from,
      to = this.to,
      normal = this.normal;
    const last = this.points.length - 1;
    const trajectory: Trajectory = {
      sample(progress, out = new Vector3()) {
        const t = clamp01(progress);
        const index = t * last;
        const left = Math.floor(index);
        const right = Math.min(last, left + 1);
        const a = offsets[left]!,
          b = offsets[right]!;
        return out
          .lerpVectors(from, to, t)
          .addScaledVector(
            normal,
            (a + (b - a) * (index - left)) *
              Math.sin(Math.PI * t) *
              (0.88 + 0.12 * Math.sin(seconds * 5 + t * 8)),
          );
      },
    };
    this.setTrajectory(trajectory);
  }
}
