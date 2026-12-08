import { Group, Mesh } from "three";
import { PALETTE } from "../../config/palette";
import { SIGNAL, VISUAL } from "../../config/visualTokens";
import { clamp01 } from "../../engine/Timeline";
import { enableBloom, enableBloomOcclusion } from "../../engine/PostProcessing";
import { ThickLine } from "../../primitives/ThickLine";
import { Typography } from "../../primitives/Typography";
import { scalePing, statusPulse } from "../effects/feedback";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import {
  diagramSurface,
  infrastructureSurface,
  materialOpacity,
} from "../core/VisualAssets";
import type { VisualAssets } from "../core/VisualAssets";
import { roundedOutline } from "../core/paths";

export type ServerStatus =
  "healthy" | "highlighted" | "failed" | "ghost" | "joining" | "inactive";
export interface ServerVisualState extends Placement {
  readonly status?: ServerStatus;
  readonly progress?: number;
  readonly pulse?: number;
  readonly emissiveIntensity?: number;
}
export interface ServerOptions {
  readonly id: string;
  readonly mode?: "infrastructure" | "ring";
  readonly width?: number;
  readonly height?: number;
  readonly depth?: number;
  readonly cornerRadius?: number;
  readonly statusText?: boolean;
}

const statusText: Record<ServerStatus, string> = {
  healthy: "ONLINE",
  highlighted: "ONLINE",
  failed: "OFFLINE",
  ghost: "OFFLINE",
  joining: "JOINING",
  inactive: "STANDBY",
};

export class ServerNode extends VisualComponent<ServerVisualState> {
  private readonly chassis = new Group();
  private readonly details = new Group();
  private readonly shellMat = this.resources.use(infrastructureSurface());
  private readonly faceMat = this.resources.use(
    infrastructureSurface(VISUAL.face),
  );
  private readonly slitMat = this.resources.use(diagramSurface(VISUAL.metal));
  private readonly ledMat = this.resources.use(diagramSurface(SIGNAL.healthy));
  private readonly edge: ThickLine;
  private readonly ghost: ThickLine;
  private readonly label: Typography;
  private readonly status?: Typography;
  private readonly indicator: Mesh;
  readonly dimensions: Readonly<{
    width: number;
    height: number;
    depth: number;
  }>;

  constructor(assets: VisualAssets, options: ServerOptions) {
    super(assets);
    const compact = options.mode === "ring";
    const width = options.width ?? (compact ? 0.49 : 1.25);
    const height = options.height ?? (compact ? 0.49 : 1.22);
    const depth = options.depth ?? (compact ? 0.15 : 0.31);
    const radius = options.cornerRadius ?? (compact ? 0.09 : 0.13);
    this.dimensions = Object.freeze({ width, height, depth });
    this.object.name = `server:${options.id}`;
    const shell = new Mesh(
      this.resources.use(assets.rounded(width, height, depth, radius)),
      this.shellMat,
    );
    const face = new Mesh(
      this.resources.use(
        assets.rounded(width * 0.88, height * 0.88, 0.06, radius * 0.7),
      ),
      this.faceMat,
    );
    face.position.z = depth / 2 - 0.013;
    enableBloomOcclusion(shell);
    this.chassis.add(shell, face, this.details);
    // A restrained tilt shows the metal flank. The identifier stays on the front-facing root.
    this.chassis.rotation.set(
      compact ? 0.13 : 0.18,
      compact ? -0.23 : -0.34,
      0,
    );
    const outline = roundedOutline(
      width * 0.94,
      height * 0.94,
      radius,
      depth / 2 + 0.038,
    );
    this.edge = this.resources.use(
      new ThickLine(outline.length, { width: VISUAL.outlineWidth }),
    );
    this.edge.setPoints(outline);
    this.chassis.add(this.edge);
    enableBloom(this.edge);
    this.ghost = this.resources.use(
      new ThickLine(outline.length, {
        width: 3.5,
        color: SIGNAL.failure,
        dashed: true,
        dashSize: width * 0.135,
        gapSize: width * 0.085,
      }),
    );
    this.ghost.setPoints(outline);
    this.indicator = new Mesh(
      assets.use(this.resources, "sphere"),
      this.ledMat,
    );
    this.indicator.scale.setScalar(compact ? 0.031 : 0.052);
    this.indicator.position.set(width * 0.28, height * 0.29, depth / 2 + 0.065);
    enableBloom(this.indicator);
    this.details.add(this.indicator);
    if (!compact) {
      const slotShape = assets.use(this.resources, "box");
      for (let index = 0; index < 4; index++) {
        const vent = new Mesh(slotShape, this.slitMat);
        vent.scale.set(width * 0.115, 0.022, 0.011);
        vent.position.set(
          width * (-0.24 + index * 0.16),
          -height * 0.29,
          depth / 2 + 0.024,
        );
        this.details.add(vent);
      }
    }
    this.label = this.resources.use(
      new Typography({
        text: options.id,
        style: "hero",
        sizePx: compact ? 37 : 80,
      }),
    );
    this.label.object.position.set(
      0,
      compact ? 0 : height * 0.075,
      depth / 2 + 0.29,
    );
    if (options.statusText ?? !compact) {
      this.status = this.resources.use(
        new Typography({ style: "technical", sizePx: 24, letterSpacing: 0.08 }),
      );
      this.status.object.position.set(0, -height / 2 - 0.25, depth / 2 + 0.05);
      this.object.add(this.status.object);
    }
    this.object.add(this.chassis, this.ghost, this.label.object);
  }

  override async initialize(): Promise<void> {
    await this.label.sync();
  }

  async evaluate(state: ServerVisualState): Promise<void> {
    const status = state.status ?? "healthy";
    const joining = status === "joining" ? clamp01(state.progress ?? 1) : 1;
    const alpha = this.place({
      ...state,
      scale:
        (state.scale ?? 1) *
        (0.77 + 0.23 * joining) *
        scalePing(state.pulse ?? 0),
      opacity: (state.opacity ?? 1) * (0.22 + 0.78 * joining),
    });
    const failed = status === "failed" || status === "ghost";
    const ghost = status === "ghost";
    const inactive = status === "inactive";
    const signal = failed
      ? SIGNAL.failure
      : inactive
        ? SIGNAL.inactive
        : SIGNAL.active;
    this.chassis.visible = !ghost;
    this.ghost.visible = ghost;
    this.ghost.material.opacity = alpha * 0.68;
    this.ledMat.color
      .set(
        failed
          ? SIGNAL.failure
          : inactive
            ? SIGNAL.inactive
            : joining < 1
              ? SIGNAL.reroute
              : SIGNAL.healthy,
      )
      .multiplyScalar(1.13 * statusPulse(state.pulse ?? 0));
    this.edge.material.color
      .set(signal)
      .multiplyScalar(
        state.emissiveIntensity ?? (status === "highlighted" ? 1.36 : 1.06),
      );
    this.edge.material.opacity =
      alpha * (failed || status === "highlighted" ? 0.94 : 0.74);
    materialOpacity(
      this.shellMat,
      alpha * (inactive ? 0.58 : failed ? 0.7 : 1),
    );
    materialOpacity(this.faceMat, alpha * (failed ? 0.7 : 1));
    materialOpacity(this.slitMat, alpha * 0.86);
    materialOpacity(this.ledMat, alpha);
    this.label.setOpacity(alpha * (ghost ? 0.63 : 1));
    this.label.setColor(ghost ? SIGNAL.failure : PALETTE.textPrimary);
    this.status?.setOpacity(alpha);
    this.status?.setColor(
      failed
        ? SIGNAL.failure
        : inactive
          ? SIGNAL.neutral
          : joining < 1
            ? SIGNAL.reroute
            : SIGNAL.healthy,
    );
    await Promise.all([
      this.label.sync(),
      this.status?.sync(
        statusText[status === "joining" && joining === 1 ? "healthy" : status],
      ),
    ]);
  }
}
