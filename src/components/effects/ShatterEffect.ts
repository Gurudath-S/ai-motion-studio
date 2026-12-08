import { Euler, Mesh, Vector3 } from "three";
import { SeededRandom, deriveSeed } from "../../animation/seededRandom";
import { easing } from "../../animation/easing";
import { SIGNAL } from "../../config/visualTokens";
import { clamp01 } from "../../engine/Timeline";
import { enableBloom } from "../../engine/PostProcessing";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import { diagramSurface, materialOpacity } from "../core/VisualAssets";
import type { VisualAssets } from "../core/VisualAssets";

export interface ShatterState extends Placement {
  readonly progress: number;
  readonly distance?: number;
}

export function shatterVisibility(progress: number): {
  intact: number;
  fragments: number;
} {
  const t = clamp01(progress);
  return {
    intact: 1 - easing.quadOut(clamp01(t / 0.18)),
    fragments:
      t === 0 || t === 1
        ? 0
        : easing.quadOut(clamp01(t / 0.12)) * (1 - easing.cubicIn(t)),
  };
}

export class ShatterEffect extends VisualComponent<ShatterState> {
  private readonly material = this.resources.use(
    diagramSurface(SIGNAL.failure),
  );
  private readonly pieces: {
    mesh: Mesh;
    direction: Vector3;
    origin: Vector3;
    turn: Euler;
    spin: Vector3;
  }[];

  constructor(assets: VisualAssets, seed: number, id: string, count = 6) {
    super(assets);
    if (!Number.isSafeInteger(count) || count < 1)
      throw new RangeError("Fragment count must be positive");
    const shape = assets.use(this.resources, "tetrahedron");
    this.pieces = Array.from({ length: count }, (_, index) => {
      const random = new SeededRandom(deriveSeed(seed, "shatter", id, index));
      const phase = ((index + random.range(0.05, 0.75)) * Math.PI * 2) / count;
      const direction = new Vector3(
        Math.cos(phase),
        Math.sin(phase) * 0.83,
        random.range(-0.2, 0.35),
      );
      direction.multiplyScalar(random.range(0.76, 1.06));
      const mesh = new Mesh(shape, this.material);
      mesh.scale.setScalar(random.range(0.15, 0.25));
      this.object.add(mesh);
      enableBloom(mesh);
      return {
        mesh,
        direction,
        origin: random.vector3(-0.16, 0.16),
        turn: new Euler(random.float(), random.float(), random.float()),
        spin: random.vector3(-4, 4),
      };
    });
    this.material.color.multiplyScalar(1.35);
  }

  evaluate(state: ShatterState): void {
    const t = clamp01(state.progress);
    const alpha = this.place(state) * shatterVisibility(t).fragments;
    this.object.visible &&= alpha > 0;
    materialOpacity(this.material, alpha, false);
    const travel = easing.expoOut(t) * (state.distance ?? 1.2);
    for (const { mesh, origin, direction, turn, spin } of this.pieces) {
      mesh.position.copy(origin).addScaledVector(direction, travel);
      mesh.rotation.set(
        turn.x + spin.x * t,
        turn.y + spin.y * t,
        turn.z + spin.z * t,
      );
    }
  }
}
