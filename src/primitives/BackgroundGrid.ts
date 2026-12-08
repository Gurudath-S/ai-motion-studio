import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from "three";
import { PALETTE } from "../config/palette";
import type { Dimensions } from "../layout/SafeArea";

export interface GridOptions {
  spacing?: number;
  opacity?: number;
  fadeRadius?: number;
  depth?: number;
  color?: string;
  visible?: boolean;
}

/** Screen-aligned static grid, with square cells independent of camera movement. */
export class BackgroundGrid extends Mesh<PlaneGeometry, ShaderMaterial> {
  constructor(options: GridOptions = {}) {
    const material = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uGrid: { value: new Color(options.color ?? PALETTE.grid) },
        uOpacity: { value: options.opacity ?? 0.64 },
        uRadius: { value: options.fadeRadius ?? 0.98 },
        uDepth: { value: options.depth ?? 0 },
        uSpacing: { value: options.spacing ?? 0.5 },
        uWorldSize: { value: new Vector2(9, 16) },
        uBackground: { value: new Color(PALETTE.background) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.999, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform vec3 uGrid;
        uniform vec3 uBackground;
        uniform float uOpacity;
        uniform float uRadius;
        uniform float uDepth;
        uniform float uSpacing;
        uniform vec2 uWorldSize;

        void main() {
          vec2 centered = vUv * 2.0 - 1.0;
          vec2 world = (vUv - 0.5) * uWorldSize;
          vec2 distanceToLine = abs(fract(world / uSpacing + 0.5) - 0.5) * uSpacing;
          vec2 aa = max(fwidth(world), vec2(0.0001));
          vec2 grid = 1.0 - smoothstep(vec2(0.0), aa * 0.6 + 0.004, distanceToLine);
          float falloff = 1.0 - smoothstep(uRadius * 0.18, uRadius, length(centered));
          float alpha = max(grid.x, grid.y) * falloff * uOpacity;
          float wash = (1.0 - smoothstep(0.0, 0.95, length(centered))) * uDepth;
          gl_FragColor = vec4(mix(uBackground, uGrid, max(alpha, wash)), 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    super(new PlaneGeometry(2, 2), material);
    this.frustumCulled = false;
    this.renderOrder = -1000;
    this.configure(options);
  }

  configure(options: GridOptions): void {
    const uniforms = this.material.uniforms;
    if (options.depth !== undefined) uniforms.uDepth!.value = options.depth;
    if (options.spacing !== undefined) {
      if (!Number.isFinite(options.spacing) || options.spacing <= 0)
        throw new RangeError("Grid spacing must be positive");
      uniforms.uSpacing!.value = options.spacing;
    }
    if (options.opacity !== undefined)
      uniforms.uOpacity!.value = options.opacity;
    if (options.fadeRadius !== undefined) {
      if (
        !Number.isFinite(options.fadeRadius) ||
        options.fadeRadius <= 0 ||
        options.fadeRadius > 1
      ) {
        throw new RangeError("Grid fade radius must be in (0, 1]");
      }
      uniforms.uRadius!.value = options.fadeRadius;
    }
    if (options.color !== undefined)
      uniforms.uGrid!.value = new Color(options.color);
    if (options.visible !== undefined) this.visible = options.visible;
  }

  resize({ width, height }: Dimensions): void {
    this.material.uniforms.uWorldSize!.value = new Vector2(
      (16 * width) / height,
      16,
    );
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
