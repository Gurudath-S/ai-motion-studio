import { Group, Mesh, Vector3 } from "three";
import { SIGNAL, VISUAL } from "../../config/visualTokens";
import { enableBloom, enableBloomOcclusion } from "../../engine/PostProcessing";
import type { FrameContext } from "../../engine/FrameContext";
import { ThickLine } from "../../primitives/ThickLine";
import { Typography } from "../../primitives/Typography";
import { deterministicShake, statusPulse } from "../effects/feedback";
import type { ShakeOptions } from "../effects/feedback";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import {
  diagramSurface,
  infrastructureSurface,
  materialOpacity,
} from "../core/VisualAssets";
import type { VisualAssets } from "../core/VisualAssets";
import { pointBuffer, ringPoint } from "../core/paths";

export interface DatabaseVisualState extends Placement {
  readonly status?: "normal" | "pressure" | "warning";
  readonly pulse?: number;
  readonly shakeProgress?: number;
  readonly activity?: number;
}

export class DatabaseNode extends VisualComponent<DatabaseVisualState> {
  private readonly stack = new Group();
  private readonly shell = this.resources.use(infrastructureSurface());
  private readonly cap = this.resources.use(
    infrastructureSurface(VISUAL.metal),
  );
  private readonly light = this.resources.use(diagramSurface(SIGNAL.active));
  private readonly rings: ThickLine[] = [];
  private readonly label?: Typography;
  private readonly offset = new Vector3();

  constructor(
    assets: VisualAssets,
    private readonly options: {
      radius?: number;
      tierHeight?: number;
      label?: string | false;
      shake?: ShakeOptions;
    } = {},
  ) {
    super(assets);
    const radius = options.radius ?? 0.67;
    const height = options.tierHeight ?? 0.29;
    const cylinder = assets.use(this.resources, "cylinder");
    const dot = assets.use(this.resources, "sphere");
    const plate = assets.use(this.resources, "box");
    for (let index = 0; index < 3; index++) {
      const y = (index - 1) * (height + 0.105);
      const base = new Mesh(cylinder, this.shell);
      base.scale.set(radius, height, radius);
      base.position.y = y;
      const lip = new Mesh(cylinder, this.cap);
      lip.scale.set(radius * 1.015, 0.048, radius * 1.015);
      lip.position.y = y + height / 2;
      enableBloomOcclusion(base);
      const light = new Mesh(dot, this.light);
      light.scale.setScalar(0.046);
      light.position.set(radius * 0.49, y + 0.02, radius * 0.91);
      enableBloom(light);
      const port = new Mesh(plate, this.cap);
      port.scale.set(radius * 0.35, 0.028, 0.02);
      port.position.set(-radius * 0.13, y + 0.015, radius * 0.97);
      const halo = this.resources.use(new ThickLine(49, { width: 2.6 }));
      const points = pointBuffer(49);
      points.forEach((point, i) => {
        ringPoint(i / 48, radius * 1.022, point);
        point.set(point.x, y + height / 2 + 0.027, point.y);
      });
      halo.setPoints(points);
      this.rings.push(halo);
      this.stack.add(base, lip, light, port, halo);
    }
    this.stack.rotation.set(0.43, -0.18, -0.07);
    this.object.add(this.stack);
    if (options.label !== false) {
      this.label = this.resources.use(
        new Typography({ style: "technical", sizePx: 27, letterSpacing: 0.08 }),
      );
      this.label.object.position.set(0, -radius * 1.44, radius);
      this.object.add(this.label.object);
    }
  }

  evaluate(
    state: DatabaseVisualState,
    frame: FrameContext,
  ): Promise<void> | void {
    const alpha = this.place(state);
    const status = state.status ?? "normal";
    const signal =
      status === "warning"
        ? SIGNAL.failure
        : status === "pressure"
          ? SIGNAL.reroute
          : SIGNAL.active;
    this.stack.position.copy(
      deterministicShake(
        frame.timeSeconds,
        status === "warning" ? (state.shakeProgress ?? 0) : 1,
        this.options.shake,
        this.offset,
      ),
    );
    this.light.color
      .set(signal)
      .multiplyScalar(
        (1.07 + (state.activity ?? 0) * 0.36) * statusPulse(state.pulse ?? 0),
      );
    materialOpacity(this.shell, alpha);
    materialOpacity(this.cap, alpha);
    materialOpacity(this.light, alpha);
    for (const ring of this.rings) {
      ring.material.color.set(signal);
      ring.material.opacity = alpha * (status === "normal" ? 0.47 : 0.76);
    }
    this.label?.setOpacity(alpha);
    this.label?.setColor(signal);
    return this.label?.sync(
      status === "warning"
        ? "HIGH TRAFFIC"
        : status === "pressure"
          ? "CACHE MISSES"
          : this.options.label || "DATABASE",
    );
  }
}
