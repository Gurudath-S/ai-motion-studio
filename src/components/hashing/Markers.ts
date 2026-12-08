import { Mesh, Vector3 } from "three";
import { hashToRadians, ringCoordinates } from "../../algorithms/hashSpace";
import type { DataKey, RingToken } from "../../algorithms/types";
import { SIGNAL, VISUAL } from "../../config/visualTokens";
import type { Signal } from "../../config/visualTokens";
import { clamp01 } from "../../engine/Timeline";
import { enableBloom } from "../../engine/PostProcessing";
import { ThickLine } from "../../primitives/ThickLine";
import { Typography } from "../../primitives/Typography";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import { diagramSurface, materialOpacity } from "../core/VisualAssets";
import type { VisualAssets } from "../core/VisualAssets";
import { scalePing } from "../effects/feedback";
import { GlowHalo } from "../effects/GlowHalo";

export function hashAnchor(
  hash: number,
  radius: number,
  out = new Vector3(),
): Vector3 {
  const { x, y } = ringCoordinates(hashToRadians(hash), radius);
  return out.set(x, y, 0);
}

export type KeyStatus =
  | "unassigned"
  | "lookup"
  | "assigned"
  | "reassignment"
  | "unchanged"
  | "cache-miss"
  | "inactive";
const keySignal: Record<KeyStatus, Signal> = {
  unassigned: "neutral",
  lookup: "reroute",
  assigned: "healthy",
  reassignment: "reroute",
  unchanged: "healthy",
  "cache-miss": "failure",
  inactive: "inactive",
};
export interface MarkerState extends Placement {
  readonly radius?: number;
  readonly pulse?: number;
  readonly labelOffset?: { x: number; y: number };
}
export interface KeyVisualState extends MarkerState {
  readonly status?: KeyStatus;
}

export class KeyMarker extends VisualComponent<KeyVisualState> {
  private readonly color = this.resources.use(diagramSurface(SIGNAL.neutral));
  private readonly center: Mesh;
  private readonly halo: GlowHalo;
  private readonly label?: Typography;
  private readonly anchor = new Vector3();

  constructor(
    assets: VisualAssets,
    readonly key: DataKey,
    private readonly options: {
      size?: number;
      label?: boolean;
      halo?: boolean;
    } = {},
  ) {
    super(assets);
    this.object.name = `key:${key.id}`;
    this.center = new Mesh(assets.use(this.resources, "sphere"), this.color);
    this.center.position.z = 0.15;
    this.halo = this.resources.use(new GlowHalo(assets));
    enableBloom(this.center);
    this.object.add(this.halo.object, this.center);
    if (options.label !== false) {
      this.label = this.resources.use(
        new Typography({
          text: key.label,
          style: "technical",
          sizePx: VISUAL.ringLabelPx,
        }),
      );
      this.object.add(this.label.object);
    }
  }

  evaluate(state: KeyVisualState): Promise<void> | void {
    const signal = keySignal[state.status ?? "unassigned"];
    this.anchor.copy(state.position ?? { x: 0, y: 0, z: 0 });
    if (state.radius !== undefined)
      this.anchor.add(hashAnchor(this.key.hash, state.radius));
    const alpha = this.place({ ...state, position: this.anchor });
    const size = this.options.size ?? 0.058;
    this.center.scale.setScalar(size * scalePing(state.pulse ?? 0));
    this.color.color
      .set(SIGNAL[signal])
      .multiplyScalar(signal === "inactive" ? 1 : 1.28);
    materialOpacity(this.color, alpha);
    this.halo.evaluate({
      radius: size * 3.9,
      opacity: alpha,
      intensity: 0.23,
      signal,
      visible: this.options.halo !== false,
    });
    if (this.label) {
      this.label.object.position.set(
        state.labelOffset?.x ?? 0,
        state.labelOffset?.y ?? 0.27,
        0.32,
      );
      this.label.setOpacity(alpha);
      return this.label.sync();
    }
  }
}

export type VirtualNodeStatus =
  | "inactive"
  | "appearing"
  | "active"
  | "highlighted"
  | "newly-added"
  | "removed"
  | "destination";
export interface VirtualNodeState extends MarkerState {
  readonly status?: VirtualNodeStatus;
  readonly progress?: number;
}

export class VirtualNode extends VisualComponent<VirtualNodeState> {
  private readonly outline: ThickLine;
  private readonly panel: Mesh;
  private readonly fill = this.resources.use(diagramSurface(SIGNAL.virtual));
  private readonly label?: Typography;
  private readonly anchor = new Vector3();
  private readonly labelClearance: number;

  constructor(
    assets: VisualAssets,
    readonly token: RingToken,
    options: { label?: boolean; size?: number } = {},
  ) {
    super(assets);
    this.object.name = `token:${token.id}`;
    const r = options.size ?? 0.113;
    this.labelClearance = r + 0.17;
    const verts = Array.from(
      { length: 5 },
      (_, i) =>
        new Vector3(
          Math.sin((i * Math.PI) / 2) * r,
          Math.cos((i * Math.PI) / 2) * r,
          0.19,
        ),
    );
    this.outline = this.resources.use(
      new ThickLine(5, {
        width: 3.4,
        color: SIGNAL.virtual,
        dashed: true,
        dashSize: r * 0.66,
        gapSize: r * 0.28,
      }),
    );
    this.outline.setPoints(verts);
    this.panel = new Mesh(assets.use(this.resources, "plane"), this.fill);
    this.panel.rotateZ(Math.PI / 4);
    this.panel.position.z = 0.18;
    this.panel.scale.setScalar(r * 0.59);
    this.object.add(this.panel, this.outline);
    if (options.label !== false) {
      this.label = this.resources.use(
        new Typography({
          text: token.id,
          style: "technical",
          sizePx: VISUAL.ringLabelPx,
          color: SIGNAL.virtual,
        }),
      );
      this.object.add(this.label.object);
    }
  }

  evaluate(state: VirtualNodeState): Promise<void> | void {
    const status = state.status ?? "active";
    this.anchor.copy(state.position ?? { x: 0, y: 0, z: 0 });
    if (state.radius !== undefined)
      this.anchor.add(hashAnchor(this.token.hash, state.radius));
    const gain =
      status === "removed"
        ? 0.23
        : status === "inactive"
          ? 0.38
          : status === "appearing"
            ? clamp01(state.progress ?? 1)
            : 1;
    const alpha = this.place({
      ...state,
      position: this.anchor,
      opacity: (state.opacity ?? 1) * gain,
    });
    const accent =
      status === "newly-added" || status === "destination"
        ? SIGNAL.reroute
        : SIGNAL.virtual;
    this.outline.material.color.set(accent);
    this.outline.material.opacity = alpha;
    const ping = scalePing(
      state.pulse ?? 0,
      1,
      status === "highlighted" ? 1.27 : 1.13,
    );
    this.outline.scale.setScalar(ping);
    materialOpacity(this.fill, alpha * 0.2, false);
    if (this.label) {
      this.label.object.position.set(
        state.labelOffset?.x ?? 0,
        state.labelOffset?.y ?? this.labelClearance,
        0.32,
      );
      this.label.setColor(accent);
      this.label.setOpacity(alpha);
      return this.label.sync();
    }
  }
}
