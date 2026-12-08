import { Box3, OrthographicCamera, PerspectiveCamera, Vector3 } from "three";
import { lerp, lerpVector3 } from "../animation/interpolation";

const PORTRAIT_ASPECT = 9 / 16;
const BASE_WIDTH = 9;
const NEAR = 0.1;
const FAR = 100;

export type CameraSettings =
  { kind: "orthographic" } | { kind: "perspective"; fov?: number };

export interface CameraPose {
  readonly position: Vector3;
  readonly target: Vector3;
  readonly zoom: number;
}

export const defaultCameraPose = (): CameraPose => ({
  position: new Vector3(0, 0, 20),
  target: new Vector3(),
  zoom: 1,
});

export function interpolateCameraPose(
  from: CameraPose,
  to: CameraPose,
  amount: number,
): CameraPose {
  return {
    position: lerpVector3(from.position, to.position, amount),
    target: lerpVector3(from.target, to.target, amount),
    zoom: lerp(from.zoom, to.zoom, amount),
  };
}

export class CameraRig {
  readonly camera: OrthographicCamera | PerspectiveCamera;
  private width = BASE_WIDTH;
  private height = BASE_WIDTH / PORTRAIT_ASPECT;

  constructor(settings: CameraSettings = { kind: "orthographic" }) {
    this.camera =
      settings.kind === "orthographic"
        ? new OrthographicCamera(-4.5, 4.5, 8, -8, NEAR, FAR)
        : new PerspectiveCamera(settings.fov ?? 40, PORTRAIT_ASPECT, NEAR, FAR);
    this.reset();
  }

  resize(aspect: number): void {
    if (!Number.isFinite(aspect) || aspect <= 0)
      throw new RangeError("Camera aspect must be positive");
    this.width = BASE_WIDTH * Math.max(1, aspect / PORTRAIT_ASPECT);
    this.height = this.width / aspect;
    if (this.camera instanceof OrthographicCamera) {
      this.camera.left = -this.width / 2;
      this.camera.right = this.width / 2;
      this.camera.top = this.height / 2;
      this.camera.bottom = -this.height / 2;
    } else {
      this.camera.aspect = aspect;
    }
    this.camera.updateProjectionMatrix();
  }

  apply(pose: CameraPose): void {
    this.camera.position.copy(pose.position);
    this.camera.lookAt(pose.target);
    this.camera.zoom = pose.zoom;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  reset(): void {
    this.apply(defaultCameraPose());
  }

  /** Compute a front-facing pose for world-aligned bounds with a proportional margin. */
  frameBox(bounds: Box3, padding = 1.15): CameraPose {
    if (bounds.isEmpty() || !Number.isFinite(padding) || padding < 1)
      throw new RangeError("Invalid camera framing bounds or padding");
    const target = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const maxDepth = Math.max(20, size.z / 2 + NEAR * 2);
    let distance = maxDepth;
    let zoom = 1;
    if (this.camera instanceof OrthographicCamera) {
      zoom = Math.min(
        this.width / Math.max(0.01, size.x * padding),
        this.height / Math.max(0.01, size.y * padding),
      );
    } else {
      const tanHalfFov = Math.tan((this.camera.fov * Math.PI) / 360);
      distance =
        size.z / 2 +
        Math.max(
          NEAR * 2,
          (Math.max(size.y, size.x / this.camera.aspect) * padding) /
            (2 * tanHalfFov),
        );
    }
    if (distance + size.z / 2 >= FAR)
      throw new RangeError("Bounds exceed the camera far plane");
    return {
      target,
      position: target.clone().add(new Vector3(0, 0, distance)),
      zoom,
    };
  }
}
