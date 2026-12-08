import { Box3, Vector3 } from "three";
import {
  FULL_TURN_RADIANS,
  hashToNormalizedPosition,
} from "../../algorithms/hashSpace";
import { SIGNAL } from "../../config/visualTokens";
import { clamp01 } from "../../engine/Timeline";
import { ThickLine } from "../../primitives/ThickLine";
import { Typography } from "../../primitives/Typography";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import type { VisualAssets } from "../core/VisualAssets";
import { pointBuffer, ringPoint } from "../core/paths";

export interface LineState extends Placement {
  readonly reveal?: number;
}

export class NumberLine extends VisualComponent<LineState> {
  readonly line: ThickLine;
  private readonly ticks: ThickLine[] = [];
  private readonly labels: Typography[] = [];

  constructor(
    assets: VisualAssets,
    readonly width = 4.8,
    subdivisions = 8,
  ) {
    super(assets);
    if (width <= 0 || !Number.isInteger(subdivisions) || subdivisions < 1)
      throw new RangeError("Invalid number line dimensions");
    this.line = this.resources.use(
      new ThickLine(2, { width: 4.6, color: SIGNAL.active }),
    );
    this.line.setPoints([
      new Vector3(-width / 2, 0, 0),
      new Vector3(width / 2, 0, 0),
    ]);
    this.object.add(this.line);
    for (let i = 0; i <= subdivisions; i++) {
      const x = width * (i / subdivisions - 0.5);
      const tick = this.resources.use(
        new ThickLine(2, { width: 2.3, color: SIGNAL.neutral }),
      );
      const size = i === 0 || i === subdivisions ? 0.18 : 0.105;
      tick.setPoints([
        new Vector3(x, -size, 0.012),
        new Vector3(x, size, 0.012),
      ]);
      this.ticks.push(tick);
      this.object.add(tick);
    }
    for (const [i, text] of ["0", "2³² − 1"].entries()) {
      const label = this.resources.use(
        new Typography({
          text,
          style: "expression",
          sizePx: 38,
          align: i === 0 ? "left" : "right",
        }),
      );
      label.object.position.set(width * (i - 0.5), -0.45, 0.08);
      this.labels.push(label);
      this.object.add(label.object);
    }
  }

  anchorAtHash(hash: number, out = new Vector3()): Vector3 {
    return this.object.localToWorld(
      out.set(this.width * (hashToNormalizedPosition(hash) - 0.5), 0, 0),
    );
  }

  async evaluate(state: LineState): Promise<void> {
    const alpha = this.place(state);
    const reveal = clamp01(state.reveal ?? 1);
    this.line.material.opacity = alpha;
    this.line.setReveal(reveal);
    this.ticks.forEach((mark, i) => {
      mark.visible = reveal >= i / (this.ticks.length - 1);
      mark.material.opacity = alpha * 0.8;
    });
    await Promise.all(
      this.labels.map((label, i) => {
        label.setOpacity(alpha);
        label.object.visible = i === 0 || reveal >= 0.995;
        return label.sync();
      }),
    );
  }
}

/** Bend one sampled line through a uniform arc, keeping vertex order continuous. */
export function writeMorphPoints(
  points: readonly Vector3[],
  progress: number,
  width: number,
  radius: number,
): void {
  const t = clamp01(progress);
  const last = points.length - 1;
  if (last < 1 || width <= 0 || radius <= 0)
    throw new RangeError(
      "A morph needs positive dimensions and at least two vertices",
    );
  if (t === 0) {
    points.forEach((p, i) => p.set(width * (i / last - 0.5), 0, 0));
    return;
  }
  if (t === 1) {
    points.forEach((p, i) => ringPoint(i / last, radius, p));
    return;
  }
  const bend = FULL_TURN_RADIANS * t;
  const length = width + (radius * FULL_TURN_RADIANS - width) * t;
  const rotation = Math.PI * t;
  const cos = Math.cos(rotation),
    sin = Math.sin(rotation);
  const bounds = new Box3();
  points.forEach((p, i) => {
    const u = i / last - 0.5;
    const angle = bend * u;
    const x = angle === 0 ? 0 : length * u * (Math.sin(angle) / angle);
    const half = Math.sin(angle * 0.5);
    const y = angle === 0 ? 0 : -2 * length * u * half * (half / angle);
    p.set(x * cos + y * sin, -x * sin + y * cos, 0);
    bounds.expandByPoint(p);
  });
  const center = bounds.getCenter(new Vector3());
  points.forEach((p) => p.sub(center));
}

export interface MorphState extends LineState {
  readonly progress: number;
  readonly width: number;
  readonly radius: number;
  readonly labelHalfWidth?: number;
}

export class LineToRingMorph extends VisualComponent<MorphState> {
  readonly samples: readonly Vector3[];
  readonly line: ThickLine;
  private readonly endpoints: readonly [Typography, Typography];
  private readonly seam: Typography;
  private previous?: { progress: number; width: number; radius: number };

  constructor(assets: VisualAssets, sampleCount = 321) {
    super(assets);
    this.samples = pointBuffer(sampleCount);
    this.line = this.resources.use(
      new ThickLine(sampleCount, { width: 4.6, color: SIGNAL.active }),
    );
    const label = (text: string) =>
      this.resources.use(
        new Typography({ text, style: "technical", sizePx: 31 }),
      );
    this.endpoints = [label("0"), label("2³² − 1")];
    this.seam = label("2³² − 1 → 0");
    this.object.add(
      this.line,
      this.seam.object,
      ...this.endpoints.map((item) => item.object),
    );
  }

  anchorAtHash(hash: number, out = new Vector3()): Vector3 {
    const normalized = hashToNormalizedPosition(hash);
    if (this.previous?.progress === 1)
      return this.object.localToWorld(
        ringPoint(normalized, this.previous.radius, out),
      );
    const index = normalized * (this.samples.length - 1);
    const from = Math.floor(index);
    return this.object.localToWorld(
      out.lerpVectors(
        this.samples[from]!,
        this.samples[from + 1]!,
        index - from,
      ),
    );
  }

  async evaluate(state: MorphState): Promise<void> {
    const alpha = this.place(state);
    const t = clamp01(state.progress);
    if (
      t !== this.previous?.progress ||
      state.width !== this.previous.width ||
      state.radius !== this.previous.radius
    ) {
      writeMorphPoints(this.samples, t, state.width, state.radius);
      this.line.setPoints(this.samples);
      this.previous = { progress: t, width: state.width, radius: state.radius };
    }
    this.line.material.opacity = alpha;
    this.line.setReveal(state.reveal ?? 1);
    const ends = [
      this.samples[0]!,
      this.samples[this.samples.length - 1]!,
    ] as const;
    const seamOpacity = clamp01((1.62 - ends[0].distanceTo(ends[1])) / 0.72);
    await Promise.all([
      this.seam.sync(),
      ...this.endpoints.map((label) => label.sync()),
    ]);
    this.endpoints.forEach((label, i) => {
      label.object.visible = seamOpacity < 1;
      label.object.position.copy(ends[i]!);
      label.object.position.y += -0.43 + 0.74 * clamp01((t - 0.1) / 0.45);
      const bounds = label.object.geometry.boundingBox;
      if (bounds) {
        label.object.position.x -= i === 0 ? bounds.min.x : bounds.max.x;
        if (state.labelHalfWidth !== undefined) {
          label.object.position.x = Math.max(
            -state.labelHalfWidth - bounds.min.x,
            Math.min(
              state.labelHalfWidth - bounds.max.x,
              label.object.position.x,
            ),
          );
        }
      }
      label.object.position.z = 0.13;
      label.setOpacity(alpha * (1 - seamOpacity));
    });
    this.seam.object.visible = seamOpacity > 0;
    this.seam.object.position.copy(ends[0]).lerp(ends[1], 0.5);
    this.seam.object.position.y += 0.38;
    this.seam.object.position.z = 0.13;
    this.seam.setOpacity(alpha * seamOpacity);
  }
}
