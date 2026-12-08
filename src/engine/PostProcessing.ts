import { Color, HalfFloatType, Vector2, WebGLRenderTarget } from "three";
import type { Camera, Object3D, Scene, WebGLRenderer } from "three";
import { MeshBasicMaterial } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { BLOOM, VIDEO } from "../config/video.config";
import type { RENDER_PRESETS } from "../config/renderPresets";

const BLOOM_LAYER = 1;
const OCCLUSION_LAYER = 2;
const bloomMask = 1 << BLOOM_LAYER;
const occluderMask = 1 << OCCLUSION_LAYER;

export function enableBloom(object: Object3D): void {
  object.layers.enable(BLOOM_LAYER);
}

export function enableBloomOcclusion(object: Object3D): void {
  object.layers.enable(OCCLUSION_LAYER);
}

export interface BloomSettings {
  readonly enabled: boolean;
  readonly threshold: number;
  readonly strength: number;
  readonly radius: number;
}

export class PostProcessing {
  private readonly main: EffectComposer;
  private readonly bloom: EffectComposer;
  private readonly background = new Color(VIDEO.backgroundColor);
  private readonly depthMaterial = new MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
  });
  private readonly depthPass: RenderPass;
  private readonly emitterPass: RenderPass;
  private readonly basePass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly outputPass = new OutputPass();
  private readonly composite: ShaderPass;
  bloomEnabled: boolean;

  constructor(
    private readonly renderer: WebGLRenderer,
    scene: Scene,
    camera: Camera,
    bloomOptions: BloomSettings = BLOOM,
  ) {
    this.bloomEnabled = bloomOptions.enabled;
    const hdrTarget = () =>
      new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    this.main = new EffectComposer(renderer, hdrTarget());
    this.bloom = new EffectComposer(renderer, hdrTarget());
    this.bloom.renderToScreen = false;
    this.depthPass = new RenderPass(
      scene,
      camera,
      this.depthMaterial,
      new Color(0),
      1,
    );
    this.emitterPass = new RenderPass(scene, camera);
    this.emitterPass.clear = false;
    this.bloomPass = new UnrealBloomPass(
      new Vector2(1, 1),
      bloomOptions.strength,
      bloomOptions.radius,
      bloomOptions.threshold,
    );
    this.bloom.addPass(this.bloomPass);
    this.basePass = new RenderPass(scene, camera);
    this.basePass.clear = false;
    const halo = this.bloomPass.renderTargetsHorizontal[0];
    if (!halo) throw new Error("Bloom pass did not allocate a halo target");
    this.composite = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        tHalo: { value: null },
        bloomAmount: { value: 0 },
        exposure: { value: renderer.toneMappingExposure },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D tDiffuse, tHalo;
        uniform float bloomAmount, exposure;

        void main() {
          vec3 rgb = texture2D(tDiffuse, vUv).rgb;
          if (bloomAmount > 0.0) {
            vec3 halo = texture2D(tHalo, vUv).rgb;
            float haloPeak = max(halo.r, max(halo.g, halo.b));
            // Suppress the faint wide-mip haze while preserving the emitter's local glow.
            rgb += halo * (bloomAmount * 0.76 * smoothstep(0.004, 0.024, haloPeak));
          }
          rgb *= exposure;
          // Preserve midtones and compress the HDR shoulder without shifting hue.
          float peak = max(rgb.r, max(rgb.g, rgb.b));
          const float knee = 0.78;
          if (peak > knee) {
            float excess = peak - knee;
            rgb *= (knee + excess / (1.0 + excess / (1.0 - knee))) / peak;
          }
          gl_FragColor = vec4(rgb, 1.0);
        }
      `,
    });
    // ShaderPass clones uniforms; assign the live half-float texture after construction.
    this.composite.uniforms.tHalo!.value = halo.texture;
    this.main.addPass(this.basePass);
    this.main.addPass(this.composite);
    this.main.addPass(this.outputPass);
  }

  resize(quality: (typeof RENDER_PRESETS)[keyof typeof RENDER_PRESETS]): void {
    const samples = Math.min(
      quality.samples,
      this.renderer.capabilities.maxSamples,
    );
    this.main.renderTarget1.samples = samples;
    this.main.renderTarget2.samples = samples;
    this.main.setSize(quality.width, quality.height);
    this.bloom.setSize(
      Math.round(quality.width * quality.bloomScale),
      Math.round(quality.height * quality.bloomScale),
    );
  }

  render(camera: Camera): void {
    this.basePass.camera = camera;
    if (this.bloomEnabled) this.renderBloom(camera);
    this.composite.uniforms.bloomAmount!.value = this.bloomEnabled ? 1 : 0;
    // A scene color clears after RenderPass binds the linear target.
    const scene = this.basePass.scene;
    const previousBackground = scene.background;
    scene.background = this.background;
    try {
      this.main.render(0);
    } finally {
      scene.background = previousBackground;
    }
  }

  private renderBloom(camera: Camera): void {
    const { renderer, bloom } = this;
    const originalMask = camera.layers.mask;
    const autoUpdate = renderer.shadowMap.autoUpdate;
    const previousTarget = renderer.getRenderTarget();
    renderer.shadowMap.autoUpdate = false;
    this.depthPass.camera = camera;
    this.emitterPass.camera = camera;
    try {
      camera.layers.mask = occluderMask;
      this.depthPass.render(
        renderer,
        bloom.writeBuffer,
        bloom.readBuffer,
        0,
        false,
      );
      camera.layers.mask = bloomMask;
      this.emitterPass.render(
        renderer,
        bloom.writeBuffer,
        bloom.readBuffer,
        0,
        false,
      );
      bloom.render(0);
    } finally {
      camera.layers.mask = originalMask;
      renderer.shadowMap.autoUpdate = autoUpdate;
      renderer.setRenderTarget(previousTarget);
    }
  }

  dispose(): void {
    this.depthMaterial.dispose();
    this.depthPass.dispose();
    this.emitterPass.dispose();
    this.basePass.dispose();
    // The Three.js r187 pass does not dispose its high-pass material.
    this.bloomPass.materialHighPassFilter.dispose();
    this.bloomPass.dispose();
    this.composite.dispose();
    this.outputPass.dispose();
    this.bloom.dispose();
    this.main.dispose();
  }
}
