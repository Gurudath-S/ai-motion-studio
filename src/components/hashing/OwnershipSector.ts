import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  Vector3,
} from "three";
import { hashToNormalizedPosition } from "../../algorithms/hashSpace";
import type { OwnershipInterval } from "../../algorithms/types";
import { SIGNAL } from "../../config/visualTokens";
import type { Signal } from "../../config/visualTokens";
import { clamp01 } from "../../engine/Timeline";
import { ThickLine } from "../../primitives/ThickLine";
import { Typography } from "../../primitives/Typography";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import { diagramSurface, materialOpacity } from "../core/VisualAssets";
import type { VisualAssets } from "../core/VisualAssets";
import { pointBuffer, ringPoint } from "../core/paths";

export interface SectorState extends Placement {
  readonly interval: OwnershipInterval;
  readonly radius: number;
  readonly thickness?: number;
  readonly progress?: number;
  readonly signal?: Signal;
  readonly filled?: boolean;
  readonly label?: string;
}

export class OwnershipSector extends VisualComponent<SectorState> {
  readonly fill: Mesh<BufferGeometry, ReturnType<typeof diagramSurface>>;
  private readonly edge: ThickLine;
  private readonly positions: BufferAttribute;
  private readonly vertices: Vector3[];
  private readonly label?: Typography;
  private last?: {
    interval: OwnershipInterval;
    progress: number;
    radius: number;
    inner: number;
  };
  private readonly midpoint = new Vector3();

  constructor(
    assets: VisualAssets,
    options: { dashed?: boolean; label?: boolean; samples?: number } = {},
  ) {
    super(assets);
    const samples = options.samples ?? 192;
    if (!Number.isInteger(samples) || samples < 2)
      throw new RangeError("Sector sample count must be at least two");
    this.vertices = pointBuffer(samples + 1);
    this.positions = new BufferAttribute(
      new Float32Array((samples + 1) * 6),
      3,
    ).setUsage(DynamicDrawUsage);
    const index = [];
    for (let i = 0; i < samples; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geometry = this.resources.use(new BufferGeometry());
    geometry.setAttribute("position", this.positions);
    geometry.setIndex(index);
    const material = this.resources.use(diagramSurface(SIGNAL.reroute));
    material.side = DoubleSide;
    this.fill = new Mesh(geometry, material);
    this.fill.position.z = -0.045;
    this.edge = this.resources.use(
      new ThickLine(samples + 1, {
        width: 3,
        dashed: options.dashed,
        dashSize: 0.12,
        gapSize: 0.095,
      }),
    );
    this.edge.position.z = -0.02;
    this.object.add(this.fill, this.edge);
    if (options.label) {
      this.label = this.resources.use(
        new Typography({ style: "technical", sizePx: 24 }),
      );
      this.object.add(this.label.object);
    }
  }

  evaluate(state: SectorState): Promise<void> | void {
    const alpha = this.place(state);
    const progress = clamp01(state.progress ?? 1);
    const interval = state.interval;
    const radius = state.radius;
    if (!Number.isFinite(radius) || radius <= 0)
      throw new RangeError("Sector radius must be positive");
    const inner = state.filled
      ? 0
      : Math.max(0, radius - (state.thickness ?? 0.24));
    this.object.visible &&= progress > 0;
    const signal = SIGNAL[state.signal ?? "reroute"];
    this.fill.material.color.set(signal);
    materialOpacity(
      this.fill.material,
      alpha * (state.filled ? 0.12 : 0.23),
      false,
    );
    this.edge.material.color.set(signal);
    this.edge.material.opacity = alpha * 0.62;
    if (
      this.last?.interval !== interval ||
      this.last?.progress !== progress ||
      this.last?.radius !== radius ||
      this.last?.inner !== inner
    ) {
      const start = hashToNormalizedPosition(interval.startHashExclusive);
      const sweep = interval.fractionOfRing * progress;
      const innerPoint = new Vector3();
      this.vertices.forEach((vertex, i) => {
        const angle = start + (sweep * i) / (this.vertices.length - 1);
        ringPoint(angle, radius, vertex);
        ringPoint(angle, inner, innerPoint);
        this.positions.setXYZ(i * 2, innerPoint.x, innerPoint.y, 0);
        this.positions.setXYZ(i * 2 + 1, vertex.x, vertex.y, 0);
      });
      this.positions.needsUpdate = true;
      this.fill.geometry.computeBoundingBox();
      this.fill.geometry.computeBoundingSphere();
      this.edge.setPoints(this.vertices);
      ringPoint(start + sweep * 0.5, (radius + inner) / 2, this.midpoint);
      this.last = { interval, progress, radius, inner };
    }
    if (this.label) {
      this.label.object.visible = !!state.label;
      this.label.object.position.copy(this.midpoint);
      this.label.object.position.z = 0.21;
      this.label.setOpacity(alpha);
      this.label.setColor(signal);
      return this.label.sync(state.label);
    }
  }
}
