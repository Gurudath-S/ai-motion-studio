import { Vector3 } from "three";
import type { LookupPathData } from "../../simulation/presentation/LookupPathData";
import type { Signal } from "../../config/visualTokens";
import { clamp01 } from "../../engine/Timeline";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import type { VisualAssets } from "../core/VisualAssets";
import { ConnectionLine } from "../connections/ConnectionLine";
import { clockwiseTrajectory } from "../connections/trajectories";
import type { Trajectory } from "../connections/trajectories";
import { KeyMarker, hashAnchor } from "./Markers";

export interface LookupArcState extends Placement {
  readonly path: LookupPathData;
  readonly radius: number;
  readonly lane?: number;
  /** Where the visible segment starts along the original clockwise path. */
  readonly startProgress?: number;
  readonly connectEnd?: boolean;
  readonly showArrow?: boolean;
  readonly revealProgress?: number;
  readonly requestProgress?: number;
  readonly status?: "lookup" | "confirmed" | "inactive";
}

export class LookupArc extends VisualComponent<LookupArcState> {
  readonly arc: ConnectionLine;
  private readonly startConnector: ConnectionLine;
  private readonly endConnector: ConnectionLine;
  private readonly hit: KeyMarker;
  private path?: LookupPathData;
  private radius = 0;
  private lane = 0;
  private segmentStart = 0;
  private trajectory?: Trajectory;

  constructor(
    assets: VisualAssets,
    options: {
      dashed?: boolean;
      arrow?: boolean;
      particle?: boolean;
      width?: number;
    } = {},
  ) {
    super(assets);
    this.arc = this.resources.use(
      new ConnectionLine(assets, {
        samples: 181,
        arrow: options.arrow ?? true,
        highlight: options.particle ?? true,
        width: options.width ?? 4.8,
        dashed: options.dashed,
        gapSize: 0.075,
        dashSize: 0.11,
        signal: "reroute",
      }),
    );
    this.startConnector = this.resources.use(
      new ConnectionLine(assets, { samples: 2, width: 2.6, opacity: 0.65 }),
    );
    this.endConnector = this.resources.use(
      new ConnectionLine(assets, { samples: 2, width: 2.6, opacity: 0.65 }),
    );
    this.hit = this.resources.use(
      new KeyMarker(
        assets,
        { id: "exact-hit", label: "", hash: 0 },
        { label: false, size: 0.083 },
      ),
    );
    this.object.add(
      this.arc.object,
      this.startConnector.object,
      this.endConnector.object,
      this.hit.object,
    );
  }

  sample(progress: number, out = new Vector3()): Vector3 {
    if (!this.trajectory) return out.set(0, 0, 0);
    return this.trajectory.sample(progress, out);
  }

  evaluate(state: LookupArcState): void {
    const alpha = this.place(state);
    const { path, radius } = state;
    const lane = state.lane ?? 0;
    const segmentStart = clamp01(state.startProgress ?? 0);
    if (!Number.isFinite(radius + lane) || radius + lane <= 0 || radius <= 0)
      throw new RangeError("Lookup radius must be positive");
    if (
      path !== this.path ||
      radius !== this.radius ||
      lane !== this.lane ||
      segmentStart !== this.segmentStart
    ) {
      this.path = path;
      this.radius = radius;
      this.lane = lane;
      this.segmentStart = segmentStart;
      const clockwise = clockwiseTrajectory(
        path,
        radius + lane,
        new Vector3(0, 0, 0.045),
      );
      this.trajectory =
        segmentStart === 0
          ? clockwise
          : {
              sample: (t, out) =>
                clockwise.sample(
                  segmentStart + clamp01(t) * (1 - segmentStart),
                  out,
                ),
            };
      this.arc.setTrajectory(this.trajectory);
      const start = hashAnchor(path.startHash, radius);
      start.z = 0.043;
      const end = hashAnchor(path.endHash, radius);
      end.z = 0.043;
      this.startConnector.setAnchors(start, this.sample(0));
      this.endConnector.setAnchors(this.sample(1), end);
    }
    const reveal = clamp01(state.revealProgress ?? 1);
    const exact = path.startHash === path.endHash;
    const signal: Signal =
      state.status === "confirmed"
        ? "healthy"
        : state.status === "inactive"
          ? "inactive"
          : "reroute";
    this.arc.evaluate({
      signal,
      opacity: alpha,
      visible: !exact,
      reveal,
      highlight: state.requestProgress,
      showArrow: state.showArrow,
    });
    this.startConnector.evaluate({
      signal,
      opacity: alpha,
      visible: !exact && lane !== 0 && segmentStart === 0 && reveal > 0,
    });
    this.endConnector.evaluate({
      signal,
      opacity: alpha,
      visible:
        !exact && lane !== 0 && reveal === 1 && state.connectEnd !== false,
    });
    void this.hit.evaluate({
      position: hashAnchor(path.startHash, radius),
      opacity: alpha,
      visible: exact && reveal > 0,
      status: state.status === "confirmed" ? "assigned" : "lookup",
    });
  }
}
