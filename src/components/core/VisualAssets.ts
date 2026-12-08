import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TetrahedronGeometry,
} from "three";
import type { BufferGeometry, ColorRepresentation, Material } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { VISUAL } from "../../config/visualTokens";
import { ResourceManager } from "../../engine/ResourceManager";
import type { ResourceScope } from "../../engine/ResourceManager";

const primitives = {
  box: () => new BoxGeometry(1, 1, 1),
  sphere: () => new SphereGeometry(1, 14, 10),
  packet: () => new IcosahedronGeometry(1, 0),
  cylinder: () => new CylinderGeometry(1, 1, 1, 48),
  tetrahedron: () => new TetrahedronGeometry(1),
  arrow: () => new ConeGeometry(0.45, 1, 4),
  plane: () => new PlaneGeometry(2, 2),
};

/** Immutable geometry lives for one composition. Mutable materials belong to a component scope. */
export class VisualAssets {
  private readonly manager = new ResourceManager();
  private readonly cache = this.manager.createScope();
  private readonly geometries = new Map<string, BufferGeometry>();

  createScope(): ResourceScope {
    return this.manager.createScope();
  }

  geometry(key: keyof typeof primitives): BufferGeometry {
    return this.acquire(key, primitives[key]);
  }

  rounded(
    width: number,
    height: number,
    depth: number,
    radius: number = VISUAL.cornerRadius,
  ): BufferGeometry {
    return this.acquire(
      `rounded:${width}:${height}:${depth}:${radius}`,
      () => new RoundedBoxGeometry(width, height, depth, 2, radius),
    );
  }

  private acquire(key: string, create: () => BufferGeometry): BufferGeometry {
    const existing = this.geometries.get(key);
    if (existing) return existing;
    const geometry = this.cache.use(create());
    this.geometries.set(key, geometry);
    return geometry;
  }

  /** Scope clients retain geometry if their lifetimes can outlast the asset library. */
  use(scope: ResourceScope, key: keyof typeof primitives): BufferGeometry {
    return scope.use(this.geometry(key));
  }

  dispose(): void {
    this.cache.dispose();
    this.geometries.clear();
  }
}

export function infrastructureSurface(
  color: ColorRepresentation = VISUAL.graphite,
): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color,
    metalness: VISUAL.metalness,
    roughness: VISUAL.roughness,
  });
}

export function diagramSurface(color: ColorRepresentation): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, toneMapped: false });
}

export function materialOpacity(
  material: Material,
  opacity: number,
  depthWrite = true,
): void {
  const transparent = opacity < 1 || !depthWrite;
  if (material.transparent !== transparent) {
    material.transparent = transparent;
    material.needsUpdate = true;
  }
  material.opacity = opacity;
  material.depthWrite = !transparent;
}
