import {
  Box3,
  DynamicDrawUsage,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Sphere,
  Vector3,
  Vector4,
} from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { PALETTE } from "../config/palette";
import type { Dimensions } from "../layout/SafeArea";
import { clamp01 } from "../engine/Timeline";

export interface ThickLineOptions {
  width?: number;
  color?: string;
  opacity?: number;
  dashed?: boolean;
  dashSize?: number;
  gapSize?: number;
}

/** The allocated segment capacity remains fixed; points and partial reveals reuse the same buffers. */
export class ThickLine extends Line2 {
  private readonly positions: InstancedInterleavedBuffer;
  private readonly distances: InstancedInterleavedBuffer;
  private readonly referenceWidth: number;
  private readonly currentViewport = new Vector4();
  private readonly bounds = new Box3();
  private readonly sphere = new Sphere();
  private readonly partial = new Vector3();
  private readonly lengths: Float64Array;
  private points: readonly Vector3[] = [];
  private reveal = 1;
  private widthScale = 1;
  private viewportWidth = 1080;

  constructor(
    private readonly capacity: number,
    options: ThickLineOptions = {},
  ) {
    if (!Number.isSafeInteger(capacity) || capacity < 2)
      throw new RangeError("Line capacity must be at least two points");
    const geometry = new LineGeometry();
    geometry.setPositions(new Float32Array(capacity * 3));
    const opacity = options.opacity ?? 1;
    const material = new LineMaterial({
      color: options.color ?? PALETTE.textSecondary,
      linewidth: options.width ?? 4,
      opacity,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      dashed: options.dashed ?? false,
      dashSize: options.dashSize ?? 0.13,
      gapSize: options.gapSize ?? 0.11,
      alphaToCoverage: false,
    });
    super(geometry, material);
    this.referenceWidth = options.width ?? 4;
    this.computeLineDistances();
    const position = geometry.getAttribute("instanceStart");
    const distance = geometry.getAttribute("instanceDistanceStart");
    if (
      !(position instanceof InterleavedBufferAttribute) ||
      !(distance instanceof InterleavedBufferAttribute) ||
      !(position.data instanceof InstancedInterleavedBuffer) ||
      !(distance.data instanceof InstancedInterleavedBuffer)
    ) {
      throw new Error("Unexpected Three.js line buffer layout");
    }
    this.positions = position.data;
    this.distances = distance.data;
    this.positions.setUsage(DynamicDrawUsage);
    this.distances.setUsage(DynamicDrawUsage);
    this.lengths = new Float64Array(capacity);
    geometry.boundingBox = this.bounds;
    geometry.boundingSphere = this.sphere;
    geometry.instanceCount = 0;
    this.frustumCulled = false; // Pixel-width caps can extend beyond the world-space bounds.
  }

  setPoints(points: readonly Vector3[]): void {
    if (points.length < 2 || points.length > this.capacity)
      throw new RangeError("Point count exceeds line capacity or is below two");
    this.points = points;
    this.bounds.makeEmpty();
    let distance = 0;
    points.forEach((point, index) => {
      if (index > 0) distance += point.distanceTo(points[index - 1]!);
      this.lengths[index] = distance;
      this.bounds.expandByPoint(point);
    });
    this.bounds.getBoundingSphere(this.sphere);
    this.writeReveal();
  }

  setReveal(amount: number): void {
    const progress = clamp01(amount);
    if (this.reveal === progress) return;
    this.reveal = progress;
    this.writeReveal();
  }

  private writeReveal(): void {
    const total = this.lengths[this.points.length - 1] ?? 0;
    const endDistance = total * this.reveal;
    let count = 0;
    for (
      let i = 1;
      i < this.points.length && this.lengths[i - 1]! < endDistance;
      i++
    ) {
      const start = this.points[i - 1]!;
      const end = this.points[i]!;
      const begin = this.lengths[i - 1]!;
      const finish = this.lengths[i]!;
      if (finish === begin) continue;
      const distance = Math.min(finish, endDistance);
      this.partial.lerpVectors(
        start,
        end,
        (distance - begin) / (finish - begin),
      );
      const startOffset = count * 6;
      this.positions.array[startOffset] = start.x;
      this.positions.array[startOffset + 1] = start.y;
      this.positions.array[startOffset + 2] = start.z;
      const offset = count * 6 + 3;
      this.positions.array[offset] = this.partial.x;
      this.positions.array[offset + 1] = this.partial.y;
      this.positions.array[offset + 2] = this.partial.z;
      this.distances.array[count * 2] = begin;
      this.distances.array[count * 2 + 1] = distance;
      count++;
    }
    this.geometry.instanceCount = count;
    this.positions.needsUpdate = true;
    this.distances.needsUpdate = true;
  }

  resize({ width, height }: Dimensions): void {
    this.viewportWidth = width;
    this.widthScale = height / 1920;
    this.material.resolution.set(width, height);
    this.material.linewidth = this.referenceWidth * this.widthScale;
  }

  override onBeforeRender(
    renderer: Parameters<Line2["onBeforeRender"]>[0],
  ): void {
    renderer.getCurrentViewport(this.currentViewport);
    const { z: width, w: height } = this.currentViewport;
    this.material.resolution.set(width, height);
    this.material.linewidth =
      (this.referenceWidth * this.widthScale * width) / this.viewportWidth;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
