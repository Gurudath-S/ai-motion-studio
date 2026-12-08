import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from "three";
import { PALETTE } from "./palette";
import type { RenderSettings } from "../engine/Renderer";

export function createLighting(
  shadows: RenderSettings["shadows"] = "off",
): Group {
  const group = new Group();
  const fill = new HemisphereLight(PALETTE.textPrimary, PALETTE.inactive, 1.55);
  const key = new DirectionalLight(PALETTE.textPrimary, 2.8);
  key.position.set(-4, 5, 5);
  key.castShadow = shadows !== "off";
  if (key.castShadow) {
    key.shadow.mapSize.setScalar(shadows === "high" ? 1024 : 512);
    key.shadow.normalBias = 0.02;
  }
  const rim = new DirectionalLight(PALETTE.cyan, 0.46);
  rim.position.set(5, 2, -2);
  group.add(fill, key, rim);
  return group;
}

export const litMaterial = (color: string) =>
  new MeshStandardMaterial({ color, roughness: 0.44, metalness: 0.24 });

export function diagramMaterial(color: string, opacity = 1): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color,
    opacity,
    transparent: opacity < 1,
    depthWrite: opacity === 1,
    toneMapped: false,
  });
}

export const emissiveMaterial = (color: string, intensity: number) =>
  new MeshBasicMaterial({
    color: new Color(color).multiplyScalar(intensity),
    toneMapped: false,
  });
