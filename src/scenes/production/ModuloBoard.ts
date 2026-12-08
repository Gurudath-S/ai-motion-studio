import { Vector3 } from "three";
import type { RoutingAssignment } from "../../algorithms/types";
import {
  ProcessorBox,
  RoutingBucket,
  interpolateRows,
  layoutRow,
} from "../../components";
import type {
  BucketCell,
  ProcessorState,
  RowPlacement,
} from "../../components";
import type { Signal } from "../../config/visualTokens";
import { point } from "../../components/core/paths";
import { scalePing } from "../../components/effects/feedback";
import { modulo, moduloMoves } from "./model";
import type { ProductionLayout, ProductionStage } from "./ProductionStage";

const BUCKET_WIDTH = 1.49;
const BUCKET_Y = -0.24;
const SLOTS = 6;
export const PROCESSOR_Y = 2.07;
export const FORMULA_DIVISOR_X = 1.18;

export const initialSlots = new Map(
  modulo.beforeLayout.buckets.flatMap((bucket) =>
    bucket.keyIds.map((id, index) => [id, index] as const),
  ),
);
const changes = new Map(moduloMoves.map((move) => [move.change.keyId, move]));
export const afterSlots = new Map(initialSlots);

// Keep every retained key in its old slot. An arriving key can use an empty
// slot or one already vacated by an outgoing request in this choreography.
const arrivals = new Map<string, Set<number>>();
for (const { change, cue } of moduloMoves) {
  const destination = change.after.serverId!;
  const occupied = new Set(arrivals.get(destination));
  const previous = modulo.beforeLayout.buckets.find(
    (bucket) => bucket.serverId === destination,
  )!;
  for (const id of previous.keyIds) {
    const departure = changes.get(id);
    if (!departure || departure.cue.start > cue.end - 1)
      occupied.add(initialSlots.get(id)!);
  }
  const slot = Array.from({ length: SLOTS }, (_, index) => index).find(
    (index) => !occupied.has(index),
  );
  if (slot === undefined)
    throw new Error(`No free slot for ${change.keyId} in ${destination}`);
  afterSlots.set(change.keyId, slot);
  let claimed = arrivals.get(destination);
  if (!claimed) {
    claimed = new Set();
    arrivals.set(destination, claimed);
  }
  claimed.add(slot);
}

export function moduloRows(layout: ProductionLayout) {
  const width = Math.min(layout.width, 5.55);
  return {
    before: layoutRow(
      modulo.beforeLayout.orderedServerIds,
      width,
      BUCKET_WIDTH,
      0.2,
    ),
    after: layoutRow(
      modulo.afterLayout.orderedServerIds,
      width,
      BUCKET_WIDTH,
      0.39,
    ),
  };
}

interface BoardState {
  readonly assignments: readonly RoutingAssignment[];
  readonly moved?: ReadonlySet<string>;
  readonly settled?: ReadonlySet<string>;
  readonly unchanged?: ReadonlySet<string>;
  readonly reindex?: number;
  readonly reindexed?: boolean;
  readonly failed?: boolean;
  readonly opacity?: number;
  readonly rowOpacity?: number;
  readonly bucketY?: number;
  readonly bucketScale?: number;
  readonly processorY?: number;
  readonly processor?: ProcessorState;
  readonly focus?: string;
  readonly pulse?: number;
}
export class ModuloBoard {
  readonly processor: ProcessorBox;
  private readonly buckets: ReadonlyMap<string, RoutingBucket>;
  private layoutWidth = -1;
  private rows?: ReturnType<typeof moduloRows>;

  constructor(stage: ProductionStage) {
    this.processor = stage.add(
      new ProcessorBox(stage.assets, {
        width: 4.18,
        height: 1.04,
        segments: [
          { text: "hash(key) %", width: 2.36 },
          { text: "N", width: 0.52 },
        ],
      }),
    );
    this.processor.object.name = "processor:modulo";
    this.buckets = new Map(
      modulo.beforeLayout.orderedServerIds.map((id) => [
        id,
        stage.add(
          new RoutingBucket(stage.assets, id, {
            width: BUCKET_WIDTH,
            height: 2.31,
            capacity: SLOTS,
          }),
        ),
      ]),
    );
  }

  private getRows(layout: ProductionLayout) {
    if (!this.rows || layout.width !== this.layoutWidth) {
      this.layoutWidth = layout.width;
      this.rows = moduloRows(layout);
    }
    return this.rows;
  }

  localCell(
    layout: ProductionLayout,
    serverId: string,
    keyId: string,
    phase: "initial" | "reindexed" | "settled",
    out = new Vector3(),
  ): Vector3 {
    const { before, after: afterRows } = this.getRows(layout);
    const row = (phase === "initial" ? before : afterRows).find(
      (item) => item.id === serverId,
    )!;
    const index = (phase === "settled" ? afterSlots : initialSlots).get(keyId)!;
    return this.buckets
      .get(serverId)!
      .cellPosition(index, out)
      .multiplyScalar(row.scale)
      .add(new Vector3(row.x, BUCKET_Y, 0.16));
  }

  rowPositions(layout: ProductionLayout, reindex = 0): readonly RowPlacement[] {
    const rows = this.getRows(layout);
    return reindex <= 0
      ? rows.before
      : reindex >= 1
        ? rows.after
        : interpolateRows(rows.before, rows.after, reindex);
  }

  async evaluate(layout: ProductionLayout, state: BoardState): Promise<void> {
    const opacity = state.opacity ?? 1;
    const reindex = state.reindex ?? 0;
    const rows = this.rowPositions(layout, reindex);
    const positions = new Map(rows.map((row) => [row.id, row]));
    const after = state.reindexed ?? false;
    const serverIndices = after
      ? modulo.afterLayout.orderedServerIds
      : modulo.beforeLayout.orderedServerIds;
    const cells = new Map<string, BucketCell[]>();
    for (const assignment of state.assignments) {
      if (!assignment.serverId) continue;
      const current = cells.get(assignment.serverId) ?? [];
      const slot = (
        state.settled?.has(assignment.keyId) ? afterSlots : initialSlots
      ).get(assignment.keyId);
      const signal: Signal | undefined = state.moved?.has(assignment.keyId)
        ? "reroute"
        : state.unchanged?.has(assignment.keyId)
          ? "healthy"
          : undefined;
      current.push({
        id: assignment.keyId,
        label: String(assignment.keyHash),
        slot,
        signal,
      });
      cells.set(assignment.serverId, current);
    }
    await Promise.all([
      this.processor.evaluate({
        position: point(0, state.processorY ?? PROCESSOR_Y),
        opacity,
        ...state.processor,
      }),
      ...[...this.buckets].map(([id, bucket]) => {
        const row = positions.get(id);
        if (!row) {
          bucket.object.visible = false;
          return undefined;
        }
        const warning = state.failed && id === "B";
        const visibility = warning ? Math.max(0, 1 - reindex * 1.9) : 1;
        const normalScale =
          (state.bucketScale ?? 1) *
          (state.focus === id ? scalePing(state.pulse ?? 0, 1, 1.075) : 1);
        return bucket.evaluate({
          index: serverIndices.includes(id)
            ? serverIndices.indexOf(id)
            : modulo.beforeLayout.orderedServerIds.indexOf(id),
          position: point(row.x, state.bucketY ?? BUCKET_Y),
          scale: row.scale * normalScale,
          opacity: opacity * row.opacity * visibility * (state.rowOpacity ?? 1),
          keys: cells.get(id) ?? [],
          status: warning
            ? "warning"
            : state.focus === id
              ? "highlighted"
              : undefined,
        });
      }),
    ]);
  }

  debugTransforms() {
    return {
      processor: this.processor.object.position.toArray(),
      buckets: [...this.buckets]
        .filter(([, bucket]) => bucket.object.visible)
        .map(([id, bucket]) => ({
          id,
          position: bucket.object.position.toArray(),
        })),
    };
  }
}
