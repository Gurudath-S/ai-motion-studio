interface Point2 {
  readonly x: number;
  readonly y: number;
}
export interface LabelBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface RingLabelRequest {
  readonly id: string;
  readonly anchor: Point2;
  readonly width: number;
  readonly height: number;
  readonly priority?: number;
  readonly inner?: boolean;
}
export interface RingLabelPlacement {
  readonly id: string;
  readonly anchor: Point2;
  readonly center: Point2;
  readonly box: LabelBox;
}

const intersects = (a: LabelBox, b: LabelBox) =>
  a.x < b.x + b.width &&
  a.x + a.width > b.x &&
  a.y < b.y + b.height &&
  a.y + a.height > b.y;
const inside = (a: LabelBox, b: LabelBox) =>
  a.x >= b.x &&
  a.y >= b.y &&
  a.x + a.width <= b.x + b.width &&
  a.y + a.height <= b.y + b.height;

export function placeRingLabels(
  requests: readonly RingLabelRequest[],
  allowed: LabelBox,
  obstacles: readonly LabelBox[] = [],
): readonly RingLabelPlacement[] {
  const ordered = [...requests].sort(
    (a, b) =>
      (b.priority ?? 0) - (a.priority ?? 0) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const placed: RingLabelPlacement[] = [];
  const occupied = [...obstacles];
  for (const request of ordered) {
    const { anchor, width, height } = request;
    const length = Math.hypot(anchor.x, anchor.y) || 1;
    const ux = anchor.x / length,
      uy = anchor.y / length;
    const lanes = request.inner
      ? [-0.37, -0.61, -0.86, 0.42, 0.68, 0.94]
      : [0.36, 0.56, 0.78, 1.0, -0.43, -0.68];
    const shifts = [0, 0.25, -0.25, 0.5, -0.5, 0.72, -0.72];
    let result: RingLabelPlacement | undefined;
    for (const radial of lanes) {
      for (const tangent of shifts) {
        const x = anchor.x + ux * radial - uy * tangent;
        const y = anchor.y + uy * radial + ux * tangent;
        const box = { x: x - width / 2, y: y - height / 2, width, height };
        if (
          inside(box, allowed) &&
          !occupied.some((other) => intersects(box, other))
        ) {
          result = { id: request.id, anchor, center: { x, y }, box };
          break;
        }
      }
      if (result) break;
    }
    if (result) {
      placed.push(result);
      occupied.push(result.box);
    }
  }
  return placed;
}
