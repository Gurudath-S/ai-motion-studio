import { Color, Mesh, ShaderMaterial } from "three";
import { SIGNAL } from "../../config/visualTokens";
import type { Signal } from "../../config/visualTokens";
import { VisualComponent } from "../core/VisualComponent";
import type { Placement } from "../core/VisualComponent";
import type { VisualAssets } from "../core/VisualAssets";

export interface HaloState extends Placement {
  readonly signal?: Signal;
  readonly radius?: number;
  readonly intensity?: number;
}

export class GlowHalo extends VisualComponent<HaloState> {
  private readonly tint = new Color();
  private readonly alpha = { value: 0 };
  private readonly mesh: Mesh;

  constructor(assets: VisualAssets) {
    super(assets);
    const material = this.resources.use(
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: { tint: { value: this.tint }, alpha: this.alpha },
        vertexShader: `varying vec2 p; void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
        fragmentShader: `varying vec2 p; uniform vec3 tint; uniform float alpha;
      void main(){float d=length(p); float ring=1.0-smoothstep(0.01,0.24,abs(d-0.65));
        gl_FragColor=vec4(tint,alpha*(ring*0.50+(1.0-smoothstep(0.0,0.98,d))*0.22));
        #include <colorspace_fragment>
      }`,
      }),
    );
    this.mesh = new Mesh(assets.use(this.resources, "plane"), material);
    this.object.add(this.mesh);
  }

  evaluate(state: HaloState): void {
    this.alpha.value = this.place(state) * (state.intensity ?? 0.32);
    this.tint.set(SIGNAL[state.signal ?? "active"]);
    this.mesh.scale.setScalar(state.radius ?? 0.8);
  }
}
