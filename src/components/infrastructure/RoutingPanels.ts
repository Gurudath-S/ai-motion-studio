import { Group, Mesh, Vector3 } from "three";
import { PALETTE } from "../../config/palette";
import { SIGNAL, VISUAL } from "../../config/visualTokens";
import type { Signal } from "../../config/visualTokens";
import { ThickLine } from "../../primitives/ThickLine";
import { Typography } from "../../primitives/Typography";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import {
  diagramSurface,
  infrastructureSurface,
  materialOpacity,
} from "../core/VisualAssets";
import type { VisualAssets } from "../core/VisualAssets";
import { roundedOutline } from "../core/paths";
import { scalePing } from "../effects/feedback";
import { FormulaDisplay } from "../typography/TextDisplays";
import type { FormulaSegment } from "../typography/TextDisplays";

class Panel extends VisualComponent<Placement & { signal?: Signal }> {
  private readonly shell = this.resources.use(infrastructureSurface());
  private readonly fill = this.resources.use(diagramSurface(VISUAL.face));
  private readonly outline: ThickLine;

  constructor(assets: VisualAssets, width: number, height: number) {
    super(assets);
    const shell = new Mesh(
      this.resources.use(assets.rounded(width, height, 0.15)),
      this.shell,
    );
    const face = new Mesh(
      this.resources.use(
        assets.rounded(width - 0.06, height - 0.06, 0.05, 0.07),
      ),
      this.fill,
    );
    face.position.z = 0.066;
    const points = roundedOutline(width - 0.05, height - 0.05, 0.08, 0.1);
    this.outline = this.resources.use(
      new ThickLine(points.length, { width: 3 }),
    );
    this.outline.setPoints(points);
    this.object.add(shell, face, this.outline);
  }
  evaluate(state: Placement & { signal?: Signal }): void {
    const alpha = this.place(state);
    this.outline.material.color.set(SIGNAL[state.signal ?? "active"]);
    this.outline.material.opacity = alpha * 0.7;
    materialOpacity(this.shell, alpha);
    materialOpacity(this.fill, alpha);
  }
}

export type ProcessorStatus =
  | "idle"
  | "receiving"
  | "processing"
  | "confirmed"
  | "reconfiguring"
  | "warning";
export interface ProcessorState extends Placement {
  readonly status?: ProcessorStatus;
  readonly expression?: string;
  readonly segments?: readonly string[];
  readonly highlight?: number;
  readonly pulse?: number;
}

const processorSignals: Record<ProcessorStatus, Signal> = {
  idle: "active",
  receiving: "active",
  processing: "active",
  confirmed: "healthy",
  reconfiguring: "reroute",
  warning: "failure",
};

export class ProcessorBox extends VisualComponent<ProcessorState> {
  private readonly panel: Panel;
  private readonly status: Typography;
  private readonly formula: FormulaDisplay;
  private readonly ports = new Group();
  private readonly led = this.resources.use(diagramSurface(SIGNAL.active));
  private readonly input: Vector3;
  private readonly output: Vector3;

  constructor(
    assets: VisualAssets,
    options: {
      width?: number;
      height?: number;
      input?: Vector3;
      output?: Vector3;
      segments?: readonly FormulaSegment[];
    } = {},
  ) {
    super(assets);
    const width = options.width ?? 4.4;
    const height = options.height ?? 1.2;
    this.input = options.input?.clone() ?? new Vector3(-width / 2, 0, 0.15);
    this.output = options.output?.clone() ?? new Vector3(width / 2, 0, 0.15);
    this.panel = this.resources.use(new Panel(assets, width, height));
    this.formula = this.resources.use(
      new FormulaDisplay(
        assets,
        options.segments ?? [{ text: "hash(key) % N", width: width * 0.88 }],
      ),
    );
    this.status = this.resources.use(
      new Typography({
        style: "technical",
        sizePx: 24,
        letterSpacing: 0.16,
        color: PALETTE.textSecondary,
      }),
    );
    this.status.object.position.set(0, -height * 0.31, 0.16);
    for (const anchor of [this.input, this.output]) {
      const port = new Mesh(assets.use(this.resources, "box"), this.led);
      port.position.copy(anchor);
      port.scale.set(0.09, 0.18, 0.1);
      this.ports.add(port);
    }
    this.object.add(
      this.panel.object,
      this.formula.object,
      this.status.object,
      this.ports,
    );
  }

  anchor(side: "input" | "output", out = new Vector3()): Vector3 {
    return this.object.localToWorld(
      out.copy(side === "input" ? this.input : this.output),
    );
  }

  async evaluate(state: ProcessorState): Promise<void> {
    const status = state.status ?? "idle";
    const alpha = this.place({
      ...state,
      scale: (state.scale ?? 1) * scalePing(state.pulse ?? 0, 1, 1.08),
    });
    const signal = processorSignals[status];
    this.panel.evaluate({ opacity: alpha, signal });
    this.led.color.set(SIGNAL[signal]);
    materialOpacity(this.led, alpha);
    this.status.setOpacity(alpha);
    this.status.setColor(SIGNAL[signal]);
    await Promise.all([
      this.formula.evaluate({
        position: { x: 0, y: 0.035, z: 0.16 },
        opacity: alpha,
        segments:
          state.segments ??
          (state.expression === undefined ? undefined : [state.expression]),
        highlight: state.highlight,
        highlightSignal: signal,
      }),
      this.status.sync(
        status === "idle" ? "ROUTING PROCESSOR" : status.toUpperCase(),
      ),
    ]);
  }
}

export interface BucketCell {
  readonly id: string;
  readonly label: string;
  readonly signal?: Signal;
  readonly slot?: number;
}

export interface BucketVisualState extends Placement {
  readonly index: number;
  readonly keys: readonly BucketCell[];
  readonly status?: "active" | "inactive" | "warning" | "highlighted";
}

export class RoutingBucket extends VisualComponent<BucketVisualState> {
  private readonly panel: Panel;
  private readonly index: Typography;
  private readonly server: Typography;
  private readonly cells: readonly {
    plate: Mesh;
    label: Typography;
    material: ReturnType<typeof diagramSurface>;
  }[];
  readonly width: number;
  readonly height: number;

  constructor(
    assets: VisualAssets,
    readonly serverId: string,
    options: { width?: number; height?: number; capacity?: number } = {},
  ) {
    super(assets);
    this.width = options.width ?? 1.85;
    this.height = options.height ?? 2.55;
    const capacity = options.capacity ?? 6;
    if (!Number.isInteger(capacity) || capacity < 1)
      throw new RangeError("Bucket capacity must be positive");
    this.panel = this.resources.use(new Panel(assets, this.width, this.height));
    this.index = this.resources.use(
      new Typography({ style: "technical", sizePx: 27, letterSpacing: 0.08 }),
    );
    this.server = this.resources.use(
      new Typography({
        text: `SERVER ${serverId}`,
        style: "label",
        sizePx: 35,
      }),
    );
    this.index.object.position.set(0, this.height * 0.34, 0.15);
    this.server.object.position.set(0, this.height * 0.18, 0.15);
    this.object.name = `bucket:${serverId}`;
    this.object.add(this.panel.object, this.index.object, this.server.object);
    const columns = 2;
    const rows = Math.ceil(capacity / columns);
    this.cells = Array.from({ length: capacity }, (_, i) => {
      const x = ((i % columns) - 0.5) * this.width * 0.4;
      const y =
        -this.height * 0.4 +
        ((rows - Math.floor(i / columns) - 0.5) * this.height * 0.48) / rows;
      const material = this.resources.use(diagramSurface(VISUAL.metal));
      const plate = new Mesh(assets.use(this.resources, "box"), material);
      plate.scale.set(this.width * 0.34, (this.height * 0.39) / rows, 0.017);
      plate.position.set(x, y, 0.115);
      const label = this.resources.use(
        new Typography({ style: "technical", sizePx: 32 }),
      );
      label.object.position.set(x, y, 0.148);
      this.object.add(plate, label.object);
      return { plate, label, material };
    });
  }

  anchor(side: "entry" | "exit", out = new Vector3()): Vector3 {
    return this.object.localToWorld(
      out.set(0, this.height * (side === "entry" ? 0.5 : -0.5), 0.1),
    );
  }

  /** Position of a numbered key slot in the bucket's local coordinates. */
  cellPosition(slot: number, out = new Vector3()): Vector3 {
    const cell = this.cells[slot];
    if (!cell) throw new RangeError(`Unknown bucket slot ${slot}`);
    return out.copy(cell.label.object.position);
  }

  async evaluate(state: BucketVisualState): Promise<void> {
    if (state.keys.length > this.cells.length)
      throw new RangeError("Bucket key count exceeds capacity");
    const active = state.status !== "inactive";
    const alpha = this.place({
      ...state,
      opacity: (state.opacity ?? 1) * (active ? 1 : 0.33),
    });
    const signal =
      state.status === "warning"
        ? "failure"
        : state.status === "highlighted"
          ? "active"
          : active
            ? "healthy"
            : "inactive";
    this.panel.evaluate({ opacity: alpha, signal });
    this.index.setColor(SIGNAL[signal]);
    this.index.setOpacity(alpha);
    this.server.setOpacity(alpha);
    const keys = new Map<number, BucketCell>();
    state.keys.forEach((key, index) => {
      const slot = key.slot ?? index;
      if (
        !Number.isInteger(slot) ||
        slot < 0 ||
        slot >= this.cells.length ||
        keys.has(slot)
      )
        throw new RangeError(`Invalid or duplicate bucket slot ${slot}`);
      keys.set(slot, key);
    });
    await Promise.all([
      this.server.sync(),
      this.index.sync(`INDEX ${state.index}`),
      ...this.cells.map(({ plate, label, material }, i) => {
        const key = keys.get(i);
        plate.visible = label.object.visible = !!key;
        if (!key) return undefined;
        plate.name = `key:${key.id}`;
        material.color.set(key.signal ? SIGNAL[key.signal] : VISUAL.metal);
        materialOpacity(material, alpha * (key.signal ? 0.24 : 0.67));
        label.setColor(key.signal ? SIGNAL[key.signal] : PALETTE.textPrimary);
        label.setOpacity(alpha);
        return label.sync(key.label);
      }),
    ]);
  }
}
