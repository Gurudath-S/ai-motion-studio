import { Vector3 } from "three";
import type { Vector3Like } from "three";
import type {
  DataKey,
  OwnershipInterval,
  RingToken,
} from "../../algorithms/types";
import { SIGNAL, VISUAL } from "../../config/visualTokens";
import type { Signal } from "../../config/visualTokens";
import type { SimulationSnapshot } from "../../simulation/SimulationSnapshot";
import type { RedistributionData } from "../../simulation/presentation/RedistributionData";
import { createRingLayout } from "../../simulation/presentation/RingLayoutData";
import type { RingLayoutData } from "../../simulation/presentation/RingLayoutData";
import type { LookupPathData } from "../../simulation/presentation/LookupPathData";
import { Typography } from "../../primitives/Typography";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import type { VisualAssets } from "../core/VisualAssets";
import { HashRing } from "../hashing/HashRing";
import { LookupArc } from "../hashing/LookupArc";
import type { LookupArcState } from "../hashing/LookupArc";
import { KeyMarker, VirtualNode, hashAnchor } from "../hashing/Markers";
import type { KeyStatus, VirtualNodeStatus } from "../hashing/Markers";
import { OwnershipSector } from "../hashing/OwnershipSector";
import { ServerNode } from "../infrastructure/ServerNode";
import type { ServerStatus } from "../infrastructure/ServerNode";
import { AssociationLine, ConnectionLine } from "../connections/ConnectionLine";
import { fitRingRadius } from "../layout/ResponsiveLayout";
import { placeRingLabels } from "../layout/RingLabelLayout";
import type {
  RingLabelPlacement,
  RingLabelRequest,
} from "../layout/RingLabelLayout";

export type RingPathStyle = Omit<
  LookupArcState,
  "path" | "radius" | "position" | "scale"
> & {
  readonly path?: LookupPathData;
};

export interface RingTokenStyle {
  readonly opacity?: number;
  readonly scale?: number;
  readonly pulse?: number;
  readonly progress?: number;
  readonly server?: ServerStatus;
  readonly virtual?: VirtualNodeStatus;
  readonly label?: boolean;
}

export interface RingKeyStyle {
  readonly opacity?: number;
  readonly status?: KeyStatus;
  readonly pulse?: number;
  readonly label?: boolean;
  readonly labelSignal?: Signal;
}

export interface RingSectorStyle {
  readonly interval: OwnershipInterval;
  readonly signal: Signal;
  readonly opacity?: number;
  readonly progress?: number;
}

export interface RingCompositionState extends Placement {
  readonly snapshotId: string;
  readonly width: number;
  readonly height: number;
  readonly maxRadius?: number;
  readonly radius?: number;
  readonly ringOpacity?: number;
  readonly ringReveal?: number;
  readonly labels?: boolean;
  /** Keep label slots from a reference snapshot while a topology change is shown. */
  readonly labelReferenceId?: string;
  readonly tokenStyles?: ReadonlyMap<string, RingTokenStyle>;
  readonly keyStyles?: ReadonlyMap<string, RingKeyStyle>;
  readonly paths?: ReadonlyMap<string, RingPathStyle>;
  readonly supplementalPaths?: ReadonlyMap<string, RingPathStyle>;
  readonly sectors?: readonly RingSectorStyle[];
  readonly reveal?: number;
  readonly focusKey?: string;
  readonly showPaths?: boolean;
  readonly showIntervals?: "all" | "changes";
  readonly redistribution?: RedistributionData;
  readonly previousSnapshotId?: string;
  readonly selectedServer?: string;
  /** Parent-server positions in the composition's local coordinates. */
  readonly serverAnchors?: Readonly<Record<string, Vector3Like>>;
}

interface Label {
  readonly text: Typography;
  readonly leader: ConnectionLine;
  readonly title: string;
}
interface TokenView {
  readonly component: VirtualNode | ServerNode;
  readonly association?: AssociationLine;
  readonly label?: Label;
  readonly initial: RingToken;
}
interface KeyView {
  readonly component: KeyMarker;
  readonly label: Label;
  readonly arc: LookupArc;
  readonly previousArc: LookupArc;
}

export class RingComposition extends VisualComponent<RingCompositionState> {
  readonly ring: HashRing;
  private readonly layouts = new Map<string, RingLayoutData>();
  private readonly tokens = new Map<string, TokenView>();
  private readonly keys = new Map<string, KeyView>();
  private readonly sectors = new Map<string, OwnershipSector>();
  private labelConfig?: {
    layout: RingLayoutData;
    width: number;
    height: number;
    radius: number;
    focus?: string;
    redistribution?: RedistributionData;
  };
  private placed = new Map<string, RingLabelPlacement>();
  private current?: RingLayoutData;
  private radius = 0;

  constructor(
    assets: VisualAssets,
    snapshots: readonly SimulationSnapshot<"consistent-hashing">[],
    options: { readonly animatedPaths?: boolean } = {},
  ) {
    super(assets);
    if (!snapshots.length)
      throw new RangeError("A ring composition needs at least one snapshot");
    this.ring = this.resources.use(new HashRing(assets, { guide: true }));
    this.object.add(this.ring.object);
    const label = (title: string, color: string): Label => {
      const text = this.resources.use(
        new Typography({
          text: title,
          style: "technical",
          sizePx: VISUAL.ringLabelPx,
          color,
        }),
      );
      const leader = this.resources.use(
        new ConnectionLine(assets, { samples: 2, width: 1.7, opacity: 0.44 }),
      );
      this.object.add(text.object, leader.object);
      return { text, leader, title };
    };
    for (const snapshot of snapshots) {
      if (this.layouts.has(snapshot.id))
        throw new Error(`Duplicate snapshot ${snapshot.id}`);
      this.layouts.set(snapshot.id, createRingLayout(snapshot));
      for (const token of snapshot.ringTokens) {
        if (this.tokens.has(token.id)) continue;
        const component = this.resources.use(
          token.isVirtual
            ? new VirtualNode(assets, token, { label: false, size: 0.085 })
            : new ServerNode(assets, { id: token.serverId, mode: "ring" }),
        );
        const tokenLabel = token.isVirtual
          ? label(token.id, SIGNAL.virtual)
          : undefined;
        const association = token.isVirtual
          ? this.resources.use(new AssociationLine(assets))
          : undefined;
        this.object.add(component.object);
        if (association) this.object.add(association.object);
        this.tokens.set(token.id, {
          component,
          initial: token,
          label: tokenLabel,
          association,
        });
        const sector = this.resources.use(new OwnershipSector(assets));
        sector.object.position.z = -0.07;
        this.sectors.set(token.id, sector);
        this.object.add(sector.object);
      }
      for (const data of snapshot.keys) {
        if (this.keys.has(data.id)) continue;
        const component = this.resources.use(
          new KeyMarker(assets, data, { label: false, size: 0.049 }),
        );
        const keyLabel = label(data.label, SIGNAL.neutral);
        const arc = this.resources.use(
          new LookupArc(assets, { width: 3.8, dashed: options.animatedPaths }),
        );
        const previousArc = this.resources.use(
          new LookupArc(assets, {
            width: options.animatedPaths ? 4.4 : 2.4,
            dashed: !options.animatedPaths,
            particle: !!options.animatedPaths,
            arrow: !!options.animatedPaths,
          }),
        );
        this.keys.set(data.id, {
          component,
          label: keyLabel,
          arc,
          previousArc,
        });
        this.object.add(component.object, arc.object, previousArc.object);
      }
    }
  }

  componentFor(
    id: `key:${string}` | `token:${string}`,
  ): VisualComponent<Placement> | undefined {
    const [kind, ...parts] = id.split(":");
    const key = parts.join(":");
    return kind === "key"
      ? this.keys.get(key)?.component
      : this.tokens.get(key)?.component;
  }

  get labelCount(): number {
    return this.placed.size;
  }

  anchorFor(record: DataKey | RingToken, out = new Vector3()): Vector3 {
    return this.object.localToWorld(hashAnchor(record.hash, this.radius, out));
  }

  get snapshotLayout(): RingLayoutData | undefined {
    return this.current;
  }

  private positionLabel(
    label: Label,
    id: string,
    signal: Signal,
    opacity: number,
  ): Promise<void> | undefined {
    const placed = this.placed.get(id);
    label.text.object.visible = !!placed && opacity > 0;
    if (!placed || opacity <= 0) {
      label.leader.object.visible = false;
      return;
    }
    const { center } = placed;
    label.text.object.position.set(center.x, center.y, 0.24);
    label.text.setOpacity(opacity);
    label.text.setColor(SIGNAL[signal]);
    label.leader.evaluate({ signal, opacity });
    return label.text.sync();
  }

  private placeLabels(
    layout: RingLayoutData,
    state: RingCompositionState,
  ): void {
    const prior = this.labelConfig;
    if (
      prior?.layout === layout &&
      prior.width === state.width &&
      prior.height === state.height &&
      prior.radius === this.radius &&
      prior.focus === state.focusKey &&
      prior.redistribution === state.redistribution
    )
      return;
    this.labelConfig = {
      layout,
      width: state.width,
      height: state.height,
      radius: this.radius,
      focus: state.focusKey,
      redistribution: state.redistribution,
    };
    const added = new Set(
      state.redistribution?.addedTokens.map((token) => token.id),
    );
    const requests: RingLabelRequest[] = [];
    const obstacles = [];
    for (const key of layout.keys) {
      const anchor = hashAnchor(key.hash, this.radius);
      requests.push({
        id: `key:${key.id}`,
        anchor,
        width: 0.15 * key.label.length + 0.13,
        height: 0.25,
        inner: true,
        priority: key.id === state.focusKey ? 5 : 4,
      });
      obstacles.push({
        x: anchor.x - 0.09,
        y: anchor.y - 0.09,
        width: 0.18,
        height: 0.18,
      });
    }
    for (const token of layout.tokens) {
      const anchor = hashAnchor(token.hash, this.radius);
      if (token.isVirtual)
        requests.push({
          id: `token:${token.id}`,
          anchor,
          width: 0.15 * token.id.length + 0.13,
          height: 0.25,
          priority: added.has(token.id) ? 3 : 2,
        });
      const r = token.isVirtual ? 0.105 : 0.26;
      obstacles.push({
        x: anchor.x - r,
        y: anchor.y - r,
        width: r * 2,
        height: r * 2,
      });
    }
    this.placed = new Map(
      placeRingLabels(
        requests,
        {
          x: -state.width / 2,
          y: -state.height / 2,
          width: state.width,
          height: state.height,
        },
        obstacles,
      ).map((label) => [label.id, label]),
    );
    for (const [id, placement] of this.placed) {
      const name = id.slice(id.indexOf(":") + 1);
      const label = id.startsWith("key:")
        ? this.keys.get(name)?.label
        : this.tokens.get(name)?.label;
      if (!label) continue;
      const from = new Vector3(placement.anchor.x, placement.anchor.y, 0.06);
      const to = new Vector3(placement.center.x, placement.center.y, 0.07);
      const delta = to.clone().sub(from).normalize();
      const clearance = Math.min(
        placement.box.width / 2 / Math.max(Math.abs(delta.x), 0.001),
        placement.box.height / 2 / Math.max(Math.abs(delta.y), 0.001),
      );
      label.leader.setAnchors(
        from.addScaledVector(delta, 0.067),
        to.addScaledVector(delta, -clearance),
      );
    }
  }

  async evaluate(state: RingCompositionState): Promise<void> {
    const alpha = this.place(state);
    const layout = this.layouts.get(state.snapshotId);
    if (!layout)
      throw new RangeError(`Unknown ring snapshot ${state.snapshotId}`);
    this.current = layout;
    this.radius =
      state.radius ??
      fitRingRadius(state.width, state.height, 0.79, state.maxRadius ?? 2.8);
    this.placeLabels(
      (state.labelReferenceId && this.layouts.get(state.labelReferenceId)) ||
        layout,
      state,
    );
    const waits: (void | Promise<void>)[] = [
      this.ring.evaluate({
        radius: this.radius,
        opacity: alpha * (state.ringOpacity ?? 1),
        reveal: state.ringReveal,
      }),
    ];
    const activeTokens = new Map(
      layout.tokens.map((token) => [token.id, token]),
    );
    const removed = new Set(
      state.redistribution?.removedTokens.map((token) => token.id),
    );
    const added = new Set(
      state.redistribution?.addedTokens.map((token) => token.id),
    );
    const changed = new Set(state.redistribution?.affectedKeyIds);
    const focused = layout.lookupPaths.find(
      (path) => path.keyId === state.focusKey,
    );
    for (const [id, view] of this.tokens) {
      const token = activeTokens.get(id);
      const style = state.tokenStyles?.get(id);
      const anchor = hashAnchor(token?.hash ?? view.initial.hash, this.radius);
      const selected = state.selectedServer === view.initial.serverId;
      const brightness = state.selectedServer && !selected ? 0.48 : 1;
      const tokenAlpha = alpha * (style?.opacity ?? 1);
      if (view.component instanceof VirtualNode) {
        waits.push(
          view.component.evaluate({
            position: anchor,
            visible: !!token,
            opacity: tokenAlpha * brightness,
            scale: style?.scale,
            pulse: style?.pulse,
            progress: style?.progress,
            status:
              style?.virtual ??
              (added.has(id)
                ? "newly-added"
                : selected
                  ? "highlighted"
                  : focused?.destinationTokenId === id
                    ? "destination"
                    : "active"),
          }),
        );
      } else {
        waits.push(
          view.component.evaluate({
            position: anchor,
            visible: !!token || removed.has(id),
            opacity: tokenAlpha,
            scale: style?.scale,
            pulse: style?.pulse,
            progress: style?.progress,
            status:
              style?.server ??
              (removed.has(id)
                ? "ghost"
                : focused?.destinationTokenId === id
                  ? "highlighted"
                  : "healthy"),
          }),
        );
      }
      if (view.label)
        waits.push(
          this.positionLabel(
            view.label,
            `token:${id}`,
            added.has(id) ? "reroute" : "virtual",
            state.labels === false || style?.label === false
              ? 0
              : tokenAlpha * brightness,
          ),
        );
      if (view.association) {
        const parent = state.serverAnchors?.[view.initial.serverId];
        if (parent && selected && token && tokenAlpha > 0) {
          view.association.setAnchors(anchor, parent);
          view.association.evaluate({
            opacity: tokenAlpha,
            reveal: state.reveal ?? 1,
          });
        } else view.association.object.visible = false;
      }
    }
    const activeKeys = new Map(layout.keys.map((key) => [key.id, key]));
    const paths = new Map(layout.lookupPaths.map((path) => [path.keyId, path]));
    const previous = state.previousSnapshotId
      ? this.layouts.get(state.previousSnapshotId)
      : undefined;
    const oldPaths = new Map(
      previous?.lookupPaths.map((path) => [path.keyId, path]),
    );
    const laneStart = Math.min(0.22, this.radius * 0.12);
    const laneStep = Math.min(0.095, (this.radius * 0.46) / this.keys.size);
    for (const [index, [id, view]] of [...this.keys].entries()) {
      const key = activeKeys.get(id);
      const path = paths.get(id);
      const look = state.keyStyles?.get(id);
      const keyAlpha = alpha * (look?.opacity ?? 1);
      const selected = id === state.focusKey;
      const position = key ? hashAnchor(key.hash, this.radius) : undefined;
      waits.push(
        view.component.evaluate({
          position,
          visible: !!key,
          opacity: keyAlpha,
          status:
            look?.status ??
            (changed.has(id)
              ? "reassignment"
              : path
                ? "assigned"
                : "unassigned"),
          pulse: look?.pulse ?? (selected ? state.reveal : 0),
        }),
      );
      waits.push(
        this.positionLabel(
          view.label,
          `key:${id}`,
          look?.labelSignal ??
            (changed.has(id) ? "reroute" : selected ? "healthy" : "neutral"),
          state.labels === false || look?.label === false ? 0 : keyAlpha,
        ),
      );
      const primaryStyle = state.paths?.get(id);
      const primaryPath = primaryStyle?.path ?? path;
      if (primaryStyle && primaryPath) {
        view.arc.evaluate({
          lane: -laneStart - index * laneStep,
          ...primaryStyle,
          path: primaryPath,
          radius: this.radius,
          opacity: alpha * (primaryStyle.opacity ?? 1),
        });
      } else if (!state.paths && path && state.showPaths) {
        view.arc.evaluate({
          path,
          radius: this.radius,
          lane: -laneStart - index * laneStep,
          opacity: alpha * (state.focusKey && !selected ? 0.36 : 0.95),
          revealProgress: selected ? (state.reveal ?? 1) : 1,
          requestProgress: selected ? (state.reveal ?? 1) : undefined,
          status: changed.has(id) || selected ? "lookup" : "confirmed",
        });
      } else view.arc.object.visible = false;
      const former = oldPaths.get(id);
      const supplemental = state.supplementalPaths?.get(id);
      const supplementalPath = supplemental?.path ?? path;
      if (supplemental && supplementalPath) {
        view.previousArc.evaluate({
          lane: -laneStart - index * laneStep,
          ...supplemental,
          path: supplementalPath,
          radius: this.radius,
          opacity: alpha * (supplemental.opacity ?? 1),
        });
      } else if (
        !state.supplementalPaths &&
        former &&
        state.showPaths &&
        changed.has(id)
      ) {
        view.previousArc.evaluate({
          path: former,
          radius: this.radius,
          lane: -Math.min(0.12, this.radius * 0.06),
          opacity: alpha * 0.6,
          status: "inactive",
        });
      } else view.previousArc.object.visible = false;
    }
    const intervals = new Map<string, RingSectorStyle>();
    if (state.showIntervals === "all")
      for (const interval of layout.ownershipIntervals)
        intervals.set(interval.tokenId, { interval, signal: "active" });
    if (state.showIntervals === "changes") {
      for (const interval of state.redistribution?.formerOwnershipIntervals ??
        [])
        intervals.set(interval.tokenId, { interval, signal: "failure" });
      for (const interval of state.redistribution
        ?.newlyCapturedOwnershipIntervals ?? [])
        intervals.set(interval.tokenId, { interval, signal: "reroute" });
    }
    if (state.sectors) {
      intervals.clear();
      for (const item of state.sectors)
        intervals.set(item.interval.tokenId, item);
    }
    for (const [id, sector] of this.sectors) {
      const interval = intervals.get(id);
      if (interval)
        waits.push(
          sector.evaluate({
            ...interval,
            radius: this.radius,
            opacity:
              alpha *
              (interval.opacity ??
                (state.showIntervals === "all" ? 0.3 : 0.88)),
            progress: interval.progress ?? state.reveal ?? 1,
          }),
        );
      else sector.object.visible = false;
    }
    await Promise.all(waits);
  }
}
