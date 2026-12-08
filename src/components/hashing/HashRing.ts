import { Vector3 } from "three";
import {
  hashToNormalizedPosition,
  normalizeDegrees,
} from "../../algorithms/hashSpace";
import type {
  DataKey,
  OwnershipInterval,
  RingToken,
} from "../../algorithms/types";
import { SIGNAL, VISUAL } from "../../config/visualTokens";
import { clamp01 } from "../../engine/Timeline";
import { enableBloom } from "../../engine/PostProcessing";
import { ThickLine } from "../../primitives/ThickLine";
import { Typography } from "../../primitives/Typography";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import type { VisualAssets } from "../core/VisualAssets";
import { pointBuffer, ringPoint } from "../core/paths";
import { DirectionalArrow } from "../connections/ConnectionLine";
import { statusPulse } from "../effects/feedback";

export interface HashRingState extends Placement {
  readonly radius: number;
  readonly reveal?: number;
  readonly pulse?: number;
  readonly detailOpacity?: number;
}

export interface HashRingOptions {
  readonly width?: number;
  readonly samples?: number;
  readonly guide?: boolean;
  readonly ticks?: boolean;
  readonly arrows?: boolean;
  readonly seamLabel?: string;
}

export class HashRing extends VisualComponent<HashRingState> {
  readonly outline: ThickLine;
  private readonly guide?: ThickLine;
  private readonly ticks: ThickLine[] = [];
  private readonly arrows: DirectionalArrow[] = [];
  private readonly seam?: Typography;
  private readonly points: Vector3[];
  private readonly inner: Vector3[];
  private readonly tickPoints = Array.from({ length: 4 }, () => pointBuffer(2));
  private radius = 0;

  constructor(assets: VisualAssets, options: HashRingOptions = {}) {
    super(assets);
    const samples = options.samples ?? VISUAL.ringSamples;
    if (!Number.isInteger(samples) || samples < 256)
      throw new RangeError("The ring requires at least 256 samples");
    this.points = pointBuffer(samples + 1);
    this.inner = pointBuffer(samples + 1);
    this.outline = this.resources.use(
      new ThickLine(this.points.length, {
        width: options.width ?? 4,
        color: SIGNAL.active,
      }),
    );
    enableBloom(this.outline);
    this.object.add(this.outline);
    if (options.guide) {
      this.guide = this.resources.use(
        new ThickLine(this.points.length, {
          width: 1.5,
          color: SIGNAL.neutral,
        }),
      );
      this.guide.position.z = -0.01;
      this.object.add(this.guide);
    }
    if (options.ticks ?? true) {
      this.tickPoints.forEach(() => {
        const tick = this.resources.use(
          new ThickLine(2, { width: 2.4, color: SIGNAL.neutral }),
        );
        this.ticks.push(tick);
        this.object.add(tick);
      });
    }
    if (options.arrows ?? true) {
      for (let i = 0; i < 3; i++) {
        const arrow = this.resources.use(new DirectionalArrow(assets));
        this.arrows.push(arrow);
        this.object.add(arrow.object);
      }
    }
    if (options.seamLabel) {
      this.seam = this.resources.use(
        new Typography({
          text: options.seamLabel,
          style: "technical",
          sizePx: 25,
          color: SIGNAL.neutral,
        }),
      );
      this.object.add(this.seam.object);
    }
  }

  anchorAtNormalized(normalized: number, out = new Vector3()): Vector3 {
    if (!Number.isFinite(normalized) || normalized < 0 || normalized > 1)
      throw new RangeError("Normalized ring position must be between 0 and 1");
    return this.object.localToWorld(ringPoint(normalized, this.radius, out));
  }
  anchorAtHash(hash: number, out?: Vector3): Vector3 {
    return this.anchorAtNormalized(hashToNormalizedPosition(hash), out);
  }
  anchorAtDegrees(degrees: number, out?: Vector3): Vector3 {
    return this.anchorAtNormalized(normalizeDegrees(degrees) / 360, out);
  }
  anchorFor(record: RingToken | DataKey, out?: Vector3): Vector3 {
    return this.anchorAtHash(record.hash, out);
  }
  intervalAnchors(interval: OwnershipInterval): {
    start: Vector3;
    end: Vector3;
  } {
    return {
      start: this.anchorAtHash(interval.startHashExclusive),
      end: this.anchorAtHash(interval.endHashInclusive),
    };
  }

  evaluate(state: HashRingState): Promise<void> | void {
    if (!Number.isFinite(state.radius) || state.radius <= 0)
      throw new RangeError("Ring radius must be positive");
    const alpha = this.place(state);
    const reveal = clamp01(state.reveal ?? 1);
    const details = alpha * clamp01(state.detailOpacity ?? 1);
    if (state.radius !== this.radius) {
      this.radius = state.radius;
      this.points.forEach((p, i) =>
        ringPoint(i / (this.points.length - 1), this.radius, p),
      );
      this.outline.setPoints(this.points);
      if (this.guide) {
        this.inner.forEach((p, i) =>
          ringPoint(i / (this.inner.length - 1), this.radius * 0.92, p),
        );
        this.guide.setPoints(this.inner);
      }
      for (const [i, tick] of this.ticks.entries()) {
        ringPoint(i / 4, this.radius * 0.96, this.tickPoints[i]![0]);
        ringPoint(i / 4, this.radius + 0.105, this.tickPoints[i]![1]);
        tick.setPoints(this.tickPoints[i]!);
      }
    }
    this.outline.material.opacity = alpha * 0.88;
    this.outline.material.color
      .set(SIGNAL.active)
      .multiplyScalar(1.25 * statusPulse(state.pulse ?? 0, 0.12));
    this.outline.setReveal(reveal);
    if (this.guide) {
      this.guide.visible = details > 0;
      this.guide.material.opacity = details * 0.28;
      this.guide.setReveal(reveal);
    }
    this.ticks.forEach((tick, i) => {
      tick.visible = details > 0 && reveal > i / 4;
      tick.material.opacity = details * 0.65;
    });
    this.arrows.forEach((arrow, i) => {
      const u = (i + 0.82) / 3;
      const from = ringPoint(u - 0.001, this.radius);
      const to = ringPoint(u, this.radius);
      const direction = from.subVectors(to, from);
      to.z = 0.035;
      arrow.evaluate({
        position: to,
        direction,
        signal: "active",
        scale: 0.17,
        opacity: details,
        visible: reveal >= u,
      });
    });
    if (this.seam) {
      this.seam.object.position.set(0, this.radius + 0.28, 0.15);
      this.seam.setOpacity(alpha);
      return this.seam.sync();
    }
  }
}
