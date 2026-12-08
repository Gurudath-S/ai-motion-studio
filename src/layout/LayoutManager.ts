import { Box3, Camera, Plane, Vector2, Vector3 } from "three";
import { createSafeArea } from "./SafeArea";
import type { Dimensions, Margins, PixelRect } from "./SafeArea";
import { projectBox, screenToWorld } from "./ProjectionUtils";

export class LayoutManager {
  readonly safeArea: PixelRect;

  constructor(
    readonly size: Dimensions,
    margins?: Margins,
  ) {
    this.safeArea = createSafeArea(size, margins);
  }

  get safeCenter(): Vector2 {
    const { x, y, width, height } = this.safeArea;
    return new Vector2(x + width / 2, y + height / 2);
  }

  safeCenterOnPlane(
    camera: Camera,
    plane = new Plane(new Vector3(0, 0, 1), 0),
  ): Vector3 {
    const { x, y } = this.safeCenter;
    const point = screenToWorld(x, y, this.size, camera, plane);
    if (!point)
      throw new RangeError("Camera ray does not intersect the layout plane");
    return point;
  }

  clips(bounds: Box3, camera: Camera): boolean {
    const projected = projectBox(bounds, this.size, camera);
    const safe = this.safeArea;
    return (
      !projected.insideDepthRange ||
      projected.x < safe.x ||
      projected.y < safe.y ||
      projected.x + projected.width > safe.x + safe.width ||
      projected.y + projected.height > safe.y + safe.height
    );
  }
}
