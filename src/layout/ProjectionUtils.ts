import { Box3, Camera, Plane, Ray, Vector2, Vector3 } from "three";
import type { Dimensions, PixelRect } from "./SafeArea";

export interface ProjectedBounds extends PixelRect {
  readonly insideDepthRange: boolean;
}

export function pixelToNormalized(
  x: number,
  y: number,
  size: Dimensions,
): Vector2 {
  return new Vector2(x / size.width, y / size.height);
}

export function normalizedToWorld(
  x: number,
  y: number,
  camera: Camera,
  plane: Plane,
): Vector3 | null {
  const near = new Vector3(x * 2 - 1, 1 - y * 2, -1).unproject(camera);
  const far = new Vector3(x * 2 - 1, 1 - y * 2, 1).unproject(camera);
  const ray = new Ray(near, far.sub(near).normalize());
  return ray.intersectPlane(plane, new Vector3());
}

export function screenToWorld(
  x: number,
  y: number,
  size: Dimensions,
  camera: Camera,
  plane: Plane,
): Vector3 | null {
  const point = pixelToNormalized(x, y, size);
  return normalizedToWorld(point.x, point.y, camera, plane);
}

export function worldToScreen(
  world: Vector3,
  size: Dimensions,
  camera: Camera,
  out = new Vector3(),
): Vector3 {
  out.copy(world).project(camera);
  out.x = ((out.x + 1) * size.width) / 2;
  out.y = ((1 - out.y) * size.height) / 2;
  return out;
}

/** Project every corner. Bounds crossing a clip plane are flagged as clipped. */
export function projectBox(
  bounds: Box3,
  size: Dimensions,
  camera: Camera,
): ProjectedBounds {
  if (bounds.isEmpty())
    throw new RangeError("Cannot project an empty bounding box");
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  let insideDepthRange = true;
  const corner = new Vector3();
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        worldToScreen(corner.set(x, y, z), size, camera, corner);
        left = Math.min(left, corner.x);
        right = Math.max(right, corner.x);
        top = Math.min(top, corner.y);
        bottom = Math.max(bottom, corner.y);
        insideDepthRange &&=
          Number.isFinite(corner.x) &&
          Number.isFinite(corner.y) &&
          corner.z >= -1 &&
          corner.z <= 1;
      }
    }
  }
  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
    insideDepthRange,
  };
}
