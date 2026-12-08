declare module "troika-three-text" {
  import { BufferGeometry, Mesh, MeshBasicMaterial } from "three";

  export class Text extends Mesh<BufferGeometry, MeshBasicMaterial> {
    text: string;
    font: string;
    fontSize: number;
    letterSpacing: number;
    maxWidth: number;
    textAlign: "left" | "center" | "right";
    anchorX: "left" | "center" | "right";
    anchorY: "middle";
    fillOpacity: number;
    gpuAccelerateSDF: boolean;
    textRenderInfo: { readonly parameters: { readonly text: string } } | null;
    sync(callback?: (error?: Error) => void): void;
    override dispose(): void;
  }

  export function preloadFont(
    options: { font: string; characters: string },
    callback: (result: unknown, error?: Error) => void,
  ): void;
}
