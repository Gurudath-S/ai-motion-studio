import { Group, Mesh } from "three";
import { PALETTE } from "../../config/palette";
import { SIGNAL, VISUAL } from "../../config/visualTokens";
import type { Signal } from "../../config/visualTokens";
import { clamp01 } from "../../engine/Timeline";
import { Typography } from "../../primitives/Typography";
import type { TextOptions } from "../../primitives/Typography";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import { diagramSurface, materialOpacity } from "../core/VisualAssets";
import type { VisualAssets } from "../core/VisualAssets";

interface LabelState extends Placement {
  readonly text?: string;
  readonly signal?: Signal;
}

export class TechnicalLabel extends VisualComponent<LabelState> {
  readonly text: Typography;
  private readonly defaultColor: string;
  private readonly defaultText: string;

  constructor(assets: VisualAssets, options: TextOptions = {}) {
    super(assets);
    this.defaultColor = options.color ?? PALETTE.textPrimary;
    this.defaultText = options.text ?? "";
    this.text = this.resources.use(
      new Typography({ style: "technical", ...options }),
    );
    this.object.add(this.text.object);
  }

  override initialize(): Promise<void> {
    return this.text.sync();
  }

  evaluate(state: LabelState): Promise<void> {
    this.text.setOpacity(this.place(state));
    this.text.setColor(state.signal ? SIGNAL[state.signal] : this.defaultColor);
    return this.text.sync(state.text ?? this.defaultText);
  }
}

export interface HeadingState extends Placement {
  readonly heading: string;
  readonly eyebrow?: string;
  readonly subtitle?: string;
}

export class SectionHeading extends VisualComponent<HeadingState> {
  private readonly heading: Typography;
  private readonly eyebrow: Typography;
  private readonly subtitle: Typography;
  private readonly eyebrowY: number;
  private readonly subtitleY: number;

  constructor(
    assets: VisualAssets,
    options: {
      align?: TextOptions["align"];
      hero?: boolean;
      maxWidthPx?: number;
    } = {},
  ) {
    super(assets);
    const align = options.align ?? "center";
    this.heading = this.resources.use(
      new Typography({
        style: options.hero ? "hero" : "section",
        align,
        maxWidthPx: options.maxWidthPx ?? 710,
        letterSpacing: -0.01,
      }),
    );
    this.eyebrow = this.resources.use(
      new Typography({
        style: "technical",
        align,
        color: SIGNAL.active,
        letterSpacing: VISUAL.technicalTracking,
      }),
    );
    this.subtitle = this.resources.use(
      new Typography({
        style: "annotation",
        align,
        color: PALETTE.textSecondary,
        maxWidthPx: options.maxWidthPx ?? 710,
      }),
    );
    this.eyebrowY = options.hero ? 0.65 : 0.47;
    this.subtitleY = options.hero ? -0.57 : -0.42;
    this.object.add(
      this.heading.object,
      this.eyebrow.object,
      this.subtitle.object,
    );
  }

  async evaluate(state: HeadingState): Promise<void> {
    const alpha = this.place(state);
    this.heading.setOpacity(alpha);
    this.eyebrow.setOpacity(alpha);
    this.subtitle.setOpacity(alpha);
    this.eyebrow.object.visible = !!state.eyebrow;
    this.subtitle.object.visible = !!state.subtitle;
    await Promise.all([
      this.heading.sync(state.heading),
      state.eyebrow ? this.eyebrow.sync(state.eyebrow) : undefined,
      state.subtitle ? this.subtitle.sync(state.subtitle) : undefined,
    ]);
    const bounds = this.heading.object.geometry.boundingBox;
    this.eyebrow.object.position.y = bounds
      ? Math.max(this.eyebrowY, bounds.max.y + 0.23)
      : this.eyebrowY;
    this.subtitle.object.position.y = bounds
      ? Math.min(this.subtitleY, bounds.min.y - 0.24)
      : this.subtitleY;
  }
}

export interface FormulaSegment {
  readonly text: string;
  readonly width: number;
}
export interface FormulaState extends Placement {
  readonly segments?: readonly string[];
  readonly highlight?: number;
  readonly highlightSignal?: Signal;
}

export class FormulaDisplay extends VisualComponent<FormulaState> {
  readonly labels: readonly Typography[];

  constructor(
    assets: VisualAssets,
    private readonly segments: readonly FormulaSegment[],
    sizePx = 44,
  ) {
    super(assets);
    let cursor = -segments.reduce((sum, segment) => sum + segment.width, 0) / 2;
    this.labels = segments.map((segment) => {
      const label = this.resources.use(
        new Typography({ text: segment.text, style: "expression", sizePx }),
      );
      label.object.position.x = cursor + segment.width / 2;
      cursor += segment.width;
      this.object.add(label.object);
      return label;
    });
  }

  override async initialize(): Promise<void> {
    await Promise.all(this.labels.map((label) => label.sync()));
  }

  async evaluate(state: FormulaState): Promise<void> {
    const alpha = this.place(state);
    await Promise.all(
      this.labels.map((label, index) => {
        label.setOpacity(alpha);
        label.setColor(
          index === state.highlight
            ? SIGNAL[state.highlightSignal ?? "reroute"]
            : PALETTE.textPrimary,
        );
        return label.sync(
          state.segments?.[index] ?? this.segments[index]!.text,
        );
      }),
    );
  }
}

export interface FlapState extends Placement {
  readonly from: string;
  readonly to: string;
  readonly progress: number;
}

export class SplitFlapDigit extends VisualComponent<FlapState> {
  private readonly face = new Group();
  private readonly material = this.resources.use(diagramSurface(VISUAL.face));
  private readonly seamMaterial = this.resources.use(
    diagramSurface(VISUAL.metal),
  );
  private readonly digit = this.resources.use(
    new Typography({ style: "expression", sizePx: 67 }),
  );

  constructor(assets: VisualAssets, width = 0.57, height = 0.76) {
    super(assets);
    const plate = new Mesh(
      this.resources.use(assets.rounded(width, height, 0.1, 0.05)),
      this.material,
    );
    const seam = new Mesh(assets.use(this.resources, "box"), this.seamMaterial);
    seam.scale.set(width * 0.95, 0.012, 0.008);
    seam.position.z = 0.068;
    this.digit.object.position.z = 0.061;
    this.face.add(plate, this.digit.object, seam);
    this.object.add(this.face);
  }

  evaluate(state: FlapState): Promise<void> {
    const alpha = this.place(state);
    const t = clamp01(state.progress);
    const firstHalf = t < 0.5;
    this.face.rotation.x = -Math.sin(t * Math.PI) * 0.74;
    const shade = 0.66 + 0.34 * Math.cos(this.face.rotation.x);
    materialOpacity(this.material, alpha);
    materialOpacity(this.seamMaterial, alpha * 0.6);
    this.digit.setOpacity(alpha * shade);
    return this.digit.sync(firstHalf ? state.from : state.to);
  }
}

export type CounterFormat = "integer" | "fraction" | "percent";
export interface CounterState extends Placement {
  readonly value: number;
  readonly from?: number;
  readonly progress?: number;
  readonly format?: CounterFormat;
  readonly total?: number;
  readonly caption?: string;
  readonly signal?: Signal;
  readonly reveal?: number;
}

export function counterValue(state: CounterState): string {
  const t = clamp01(state.progress ?? 1);
  const from = state.from ?? state.value;
  const value = from + (state.value - from) * t;
  if (state.format === "percent") return `${Math.round(value)}%`;
  if (state.format === "fraction")
    return `${Math.floor(value)} / ${state.total ?? 0}`;
  return String(Math.floor(value));
}

export class AnimatedCounter extends VisualComponent<CounterState> {
  readonly value: Typography;
  readonly caption: Typography;
  constructor(assets: VisualAssets, sizePx = 86) {
    super(assets);
    this.value = this.resources.use(
      new Typography({ style: "hero", font: "mono", sizePx }),
    );
    this.caption = this.resources.use(
      new Typography({
        style: "technical",
        color: PALETTE.textSecondary,
        letterSpacing: VISUAL.technicalTracking,
      }),
    );
    this.caption.object.position.y = (-sizePx / 120) * 0.68;
    this.object.add(this.value.object, this.caption.object);
  }

  async evaluate(state: CounterState): Promise<void> {
    const alpha = this.place(state) * clamp01(state.reveal ?? 1);
    this.value.setOpacity(alpha);
    this.value.setColor(
      state.signal ? SIGNAL[state.signal] : PALETTE.textPrimary,
    );
    this.caption.setOpacity(alpha);
    this.caption.object.visible = !!state.caption;
    await Promise.all([
      this.value.sync(counterValue(state)),
      state.caption ? this.caption.sync(state.caption) : undefined,
    ]);
  }
}

export interface MetricState extends Placement {
  readonly value: string;
  readonly caption: string;
  readonly signal?: Signal;
}

export class MetricCard extends VisualComponent<MetricState> {
  private readonly value: Typography;
  private readonly caption: Typography;
  private readonly markMaterial = this.resources.use(
    diagramSurface(SIGNAL.active),
  );

  constructor(assets: VisualAssets, sizePx = 65) {
    super(assets);
    const mark = new Mesh(assets.use(this.resources, "box"), this.markMaterial);
    mark.scale.set(0.32, 0.022, 0.008);
    mark.position.y = 0.46;
    this.value = this.resources.use(
      new Typography({ style: "hero", font: "mono", sizePx }),
    );
    this.caption = this.resources.use(
      new Typography({
        style: "technical",
        sizePx: 25,
        color: PALETTE.textSecondary,
        letterSpacing: 0.05,
        maxWidthPx: 360,
      }),
    );
    this.caption.object.position.y = -Math.max(0.35, (sizePx / 120) * 0.7);
    this.object.add(mark, this.value.object, this.caption.object);
  }

  async evaluate(state: MetricState): Promise<void> {
    const alpha = this.place(state);
    this.value.setOpacity(alpha);
    this.caption.setOpacity(alpha);
    this.markMaterial.color.set(SIGNAL[state.signal ?? "active"]);
    materialOpacity(this.markMaterial, alpha);
    await Promise.all([
      this.value.sync(state.value),
      this.caption.sync(state.caption),
    ]);
  }
}

export interface StatusLabelState extends Placement {
  readonly text: string;
  readonly signal: Signal;
}

export class StatusLabel extends VisualComponent<StatusLabelState> {
  private readonly label: Typography;
  private readonly material = this.resources.use(diagramSurface(SIGNAL.active));
  constructor(assets: VisualAssets, sizePx = 30) {
    super(assets);
    const dot = new Mesh(assets.use(this.resources, "sphere"), this.material);
    dot.scale.setScalar(0.035);
    dot.position.x = -0.14;
    this.label = this.resources.use(
      new Typography({
        style: "technical",
        sizePx,
        align: "left",
        letterSpacing: 0.06,
      }),
    );
    this.object.add(dot, this.label.object);
  }

  evaluate(state: StatusLabelState): Promise<void> {
    const alpha = this.place(state);
    this.material.color.set(SIGNAL[state.signal]);
    materialOpacity(this.material, alpha);
    this.label.setColor(SIGNAL[state.signal]);
    this.label.setOpacity(alpha);
    return this.label.sync(state.text);
  }
}
