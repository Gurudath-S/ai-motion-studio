import { Box3, InstancedMesh, Mesh, Plane, Vector3 } from "three";
import type { Object3D } from "three";
import { clamp01 } from "../../engine/Timeline";
import { screenToWorld } from "../../layout/ProjectionUtils";
import type { ViewportContext } from "../../scenes/Scene";
import { VISUAL } from "../../config/visualTokens";

export interface WorldArea {
  readonly center: Vector3;
  readonly width: number;
  readonly height: number;
  readonly landscape: boolean;
}

export function safeWorldArea(
  viewport: ViewportContext,
  padding = 0.15,
): WorldArea {
  const { width, height, layout, camera } = viewport;
  const safe = layout.safeArea;
  const plane = new Plane(new Vector3(0, 0, 1), 0);
  const a = screenToWorld(
    safe.x,
    safe.y,
    { width, height },
    camera.camera,
    plane,
  );
  const b = screenToWorld(
    safe.x + safe.width,
    safe.y + safe.height,
    { width, height },
    camera.camera,
    plane,
  );
  if (!a || !b)
    throw new Error("Safe-area projection missed the composition plane");
  return {
    center: a.clone().lerp(b, 0.5),
    width: Math.max(0, Math.abs(b.x - a.x) - 2 * padding),
    height: Math.max(0, Math.abs(a.y - b.y) - 2 * padding),
    landscape: width > height,
  };
}

export interface RowPlacement {
  readonly id: string;
  readonly x: number;
  readonly scale: number;
  readonly opacity: number;
}

export function layoutRow(
  ids: readonly string[],
  width: number,
  itemWidth: number,
  gap = 0.23,
): readonly RowPlacement[] {
  if (!ids.length) return [];
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(itemWidth) ||
    !Number.isFinite(gap) ||
    width <= 0 ||
    itemWidth <= 0 ||
    gap < 0
  )
    throw new RangeError("Invalid row dimensions");
  if (new Set(ids).size !== ids.length)
    throw new RangeError("Row IDs must be unique");
  const total = ids.length * itemWidth + (ids.length - 1) * gap;
  const scale = Math.min(1, width / total);
  return ids.map((id, i) => ({
    id,
    x: (i - (ids.length - 1) / 2) * (itemWidth + gap) * scale,
    scale,
    opacity: 1,
  }));
}

export function interpolateRows(
  before: readonly RowPlacement[],
  after: readonly RowPlacement[],
  progress: number,
): readonly RowPlacement[] {
  const p = clamp01(progress);
  const a = new Map(before.map((item) => [item.id, item]));
  const b = new Map(after.map((item) => [item.id, item]));
  return [...new Set([...a.keys(), ...b.keys()])].map((id) => {
    const previous = a.get(id),
      next = b.get(id);
    const start = previous ?? { ...next!, opacity: 0 };
    const end = next ?? { ...previous!, opacity: 0 };
    return {
      id,
      x: start.x + (end.x - start.x) * p,
      scale: start.scale + (end.scale - start.scale) * p,
      opacity: start.opacity + (end.opacity - start.opacity) * p,
    };
  });
}

export function fitRingRadius(
  width: number,
  height: number,
  margin = 0.82,
  maximum = 3.05,
): number {
  if (
    ![width, height, margin, maximum].every(Number.isFinite) ||
    margin < 0 ||
    maximum <= 0
  )
    throw new RangeError("Invalid ring layout dimensions");
  const radius = Math.min(width / 2 - margin, height / 2 - margin, maximum);
  if (radius <= 0)
    throw new RangeError(
      "The available area cannot contain this ring and its margins",
    );
  return radius;
}

export function publishedBounds(
  root: Object3D,
  target = new Box3(),
  margin = VISUAL.boundsMargin,
): Box3 {
  const scratch = new Box3();
  target.makeEmpty();
  root.updateWorldMatrix(true, true);
  root.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    if (node instanceof InstancedMesh) {
      if (node.count === 0) return;
      if (node.boundingBox === null) node.computeBoundingBox();
      if (node.boundingBox && !node.boundingBox.isEmpty())
        target.union(
          scratch.copy(node.boundingBox).applyMatrix4(node.matrixWorld),
        );
      return;
    }
    if (node.geometry.boundingBox === null) node.geometry.computeBoundingBox();
    const box = node.geometry.boundingBox;
    if (box && !box.isEmpty())
      target.union(scratch.copy(box).applyMatrix4(node.matrixWorld));
  });
  return target.isEmpty() ? target : target.expandByScalar(margin);
}
