import { Vector3 } from "three";
import type { Vector3Like } from "three";
import { ringCoordinates, FULL_TURN_RADIANS } from "../../algorithms/hashSpace";

export function ringPoint(
  normalized: number,
  radius: number,
  out = new Vector3(),
): Vector3 {
  const { x, y } = ringCoordinates(normalized * FULL_TURN_RADIANS, radius);
  return out.set(x, y, 0);
}

export function pointBuffer(length: number): Vector3[] {
  return Array.from({ length }, () => new Vector3());
}

export function roundedOutline(
  width: number,
  height: number,
  radius: number,
  z = 0,
): Vector3[] {
  const r = Math.min(radius, width / 2, height / 2);
  const points: Vector3[] = [];
  for (let corner = 0; corner < 4; corner++) {
    const x = (corner === 0 || corner === 3 ? 1 : -1) * (width / 2 - r);
    const y = (corner < 2 ? 1 : -1) * (height / 2 - r);
    for (let step = 0; step <= 6; step++) {
      const angle = ((corner + step / 6) * Math.PI) / 2;
      points.push(
        new Vector3(x + r * Math.cos(angle), y + r * Math.sin(angle), z),
      );
    }
  }
  points.push(points[0]!.clone());
  return points;
}

export function point(x: number, y: number, z = 0): Vector3Like {
  return { x, y, z };
}
