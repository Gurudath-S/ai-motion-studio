import {
  Box3,
  BoxGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  Object3D,
  OctahedronGeometry,
  SphereGeometry,
  Vector3,
} from "three";
import { createNumberTrack } from "../animation/animationTrack";
import { easing } from "../animation/easing";
import {
  cubicBezier,
  lerpOpacity,
  oscillate,
  TAU,
} from "../animation/interpolation";
import { deriveSeed, SeededRandom } from "../animation/seededRandom";
import { emissiveMaterial, litMaterial } from "../config/materials";
import { PALETTE } from "../config/palette";
import { defaultCameraPose } from "../engine/CameraRig";
import type { FrameContext } from "../engine/FrameContext";
import { enableBloom, enableBloomOcclusion } from "../engine/PostProcessing";
import { animationProgress } from "../engine/Timeline";
import { ThickLine } from "../primitives/ThickLine";
import { Typography } from "../primitives/Typography";
import type {
  MotionScene,
  SceneEvaluation,
  SceneInitContext,
  ViewportContext,
} from "./Scene";

const intro = createNumberTrack([
  { frame: 0, value: 0.45 },
  { frame: 96, value: 1.015, easing: "backOut" },
  { frame: 119, value: 1, easing: "cubicInOut" },
]);
const zoom = createNumberTrack([
  { frame: 240, value: 1 },
  { frame: 359, value: 1.13, easing: "sineInOut" },
  { frame: 479, value: 1, easing: "cubicInOut" },
]);
const PATH = [
  new Vector3(-2.42, 0.65, 0.45),
  new Vector3(-1.65, 2.15, 0.45),
  new Vector3(1.45, 2.75, 0.45),
  new Vector3(2.04, 0.62, 0.45),
] as const;
const particleCount = 16;

function createParticles(seed: number) {
  return Array.from({ length: particleCount }, (_, index) => {
    const random = new SeededRandom(
      deriveSeed(seed, "diagnostic-particle", index),
    );
    return {
      phase: random.range(0, TAU),
      radius: random.range(0.4, 1.65),
      speed: random.range(0.22, 0.56),
      vertical: random.range(0.64, 0.95),
      z: random.range(0.2, 1.1),
      scale: random.range(0.025, 0.075),
      axis: random.vector3().normalize(),
    };
  });
}

export class DiagnosticScene implements MotionScene {
  private readonly art = new Group();
  private readonly labels = new Group();
  private readonly anchor = new Vector3();
  private readonly scratch = new Object3D();
  private readonly pose = defaultCameraPose();
  private readonly essential = new Box3();
  private cube!: Mesh<BoxGeometry, ReturnType<typeof litMaterial>>;
  private accent!: Mesh<OctahedronGeometry, ReturnType<typeof litMaterial>>;
  private sphere!: Mesh<SphereGeometry, ReturnType<typeof emissiveMaterial>>;
  private particles!: InstancedMesh;
  private particleParams!: ReturnType<typeof createParticles>;
  private baseline!: ThickLine;
  private curve!: ThickLine;
  private title!: Typography;
  private status!: Typography;
  private counter!: Typography;

  async initialize({
    resources,
    world,
    overlay,
    seed,
  }: SceneInitContext): Promise<void> {
    world.add(this.art);
    overlay.add(this.labels);
    this.cube = new Mesh(
      resources.use(new BoxGeometry(1.62, 1.62, 1.62)),
      resources.use(litMaterial(PALETTE.inactive)),
    );
    this.cube.position.set(-0.96, -0.13, 0);
    this.cube.castShadow = true;
    this.cube.receiveShadow = true;
    this.accent = new Mesh(
      resources.use(new OctahedronGeometry(0.69)),
      resources.use(litMaterial(PALETTE.virtualNode)),
    );
    this.accent.position.set(1.16, -0.9, 0.1);
    this.accent.rotation.set(0.23, 0.43, Math.PI / 12);
    this.accent.castShadow = true;
    this.accent.receiveShadow = true;
    enableBloomOcclusion(this.cube);
    enableBloomOcclusion(this.accent);
    this.sphere = new Mesh(
      resources.use(new SphereGeometry(0.38, 24, 16)),
      resources.use(emissiveMaterial(PALETTE.cyan, 1.85)),
    );
    enableBloom(this.sphere);
    this.particleParams = createParticles(seed);
    this.particles = resources.use(
      new InstancedMesh(
        resources.use(new IcosahedronGeometry(1, 0)),
        resources.use(emissiveMaterial(PALETTE.cyan, 2.05)),
        particleCount,
      ),
    );
    this.particles.frustumCulled = false;
    enableBloom(this.particles);
    this.baseline = resources.use(
      new ThickLine(2, { width: 4, color: PALETTE.inactive }),
    );
    this.baseline.setPoints([
      new Vector3(-2.55, -2.48),
      new Vector3(2.55, -2.48),
    ]);
    this.curve = resources.use(
      new ThickLine(65, {
        width: 4,
        color: PALETTE.textSecondary,
        dashed: true,
        dashSize: 0.13,
        gapSize: 0.105,
      }),
    );
    this.curve.setPoints(
      Array.from({ length: 65 }, (_, index) =>
        cubicBezier(...PATH, index / 64),
      ),
    );
    this.art.add(
      this.cube,
      this.accent,
      this.sphere,
      this.particles,
      this.baseline,
      this.curve,
    );

    this.title = resources.use(
      new Typography({
        text: "MOTION GRAPHICS ENGINE",
        style: "section",
        letterSpacing: 0.065,
        maxWidthPx: 620,
      }),
    );
    this.status = resources.use(
      new Typography({
        text: "INITIALIZING",
        style: "technical",
        color: PALETTE.cyan,
        letterSpacing: 0.12,
      }),
    );
    this.counter = resources.use(
      new Typography({ text: "000", style: "hero", font: "mono" }),
    );
    this.title.object.position.set(0, 3.87, 0);
    this.status.object.position.set(0, -3.71, 0);
    this.counter.object.position.set(0, -3.16, 0);
    this.labels.add(this.title.object, this.status.object, this.counter.object);
    await Promise.all([
      this.title.sync(),
      this.status.sync(),
      this.counter.sync(),
    ]);
  }

  onResize(viewport: ViewportContext): void {
    this.anchor.copy(viewport.layout.safeCenterOnPlane(viewport.camera.camera));
    this.art.position.copy(this.anchor);
    this.labels.position.copy(this.anchor);
    this.baseline.resize(viewport);
    this.curve.resize(viewport);
  }

  async evaluate(context: FrameContext): Promise<SceneEvaluation> {
    // Convert the ten-second loop to a 60 FPS reference for choreography.
    const frame =
      ((context.frameIndex % (context.fps * 10)) * 60) / context.fps;
    const fade = easing.cubicOut(animationProgress(frame, 0, 120));
    this.title.setOpacity(fade);
    this.baseline.material.opacity = fade;
    for (const mesh of [this.cube, this.accent, this.sphere]) {
      mesh.visible = fade > 0;
      mesh.scale.setScalar(intro.evaluate(frame));
      mesh.material.opacity = lerpOpacity(0, 1, fade);
      mesh.material.transparent = fade < 1;
    }

    const sphereProgress = easing.cubicInOut(
      animationProgress(frame, 120, 240),
    );
    cubicBezier(...PATH, sphereProgress, this.sphere.position);
    this.curve.setReveal(sphereProgress);
    this.curve.material.opacity = 0.75;

    const rotationProgress = easing.sineInOut(
      animationProgress(frame, 240, 360),
    );
    this.cube.rotation.set(
      0.43 + 0.56 * rotationProgress,
      -0.58 + 4.5 * rotationProgress,
      0.12,
    );
    const cameraZoom = zoom.evaluate(frame);
    const shift = 1 - 1 / cameraZoom;
    this.pose.position.set(this.anchor.x * shift, this.anchor.y * shift, 20);
    this.pose.target.set(this.pose.position.x, this.pose.position.y, 0);
    const camera = { ...this.pose, zoom: cameraZoom };

    const particleProgress = animationProgress(frame, 360, 480);
    const envelope = Math.sin(Math.PI * particleProgress);
    this.particles.visible = frame > 360 && frame < 479;
    if (this.particles.visible) {
      const seconds = particleProgress * 2;
      this.particleParams.forEach(
        ({ phase, speed, vertical, radius, z, scale, axis }, index) => {
          const angle = phase + seconds * speed * TAU;
          const r = radius * (0.25 + 0.72 * particleProgress);
          this.scratch.position.set(
            0.8 + Math.cos(angle) * r,
            0.5 +
              Math.sin(angle) * r * vertical +
              oscillate(seconds, 1, 0.07, phase),
            z,
          );
          this.scratch.scale.setScalar(scale * envelope);
          this.scratch.quaternion.setFromAxisAngle(axis, angle);
          this.scratch.updateMatrix();
          this.particles.setMatrixAt(index, this.scratch.matrix);
        },
      );
      this.particles.instanceMatrix.needsUpdate = true;
    }

    const count = Math.floor(
      100 * easing.cubicInOut(animationProgress(frame, 480, 600)),
    );
    const label = frame >= 540 ? "ENGINE READY" : "INITIALIZING";
    await Promise.all([
      this.status.sync(label),
      this.counter.sync(String(count).padStart(3, "0")),
    ]);

    this.art.updateWorldMatrix(true, true);
    this.labels.updateWorldMatrix(true, true);
    this.essential.makeEmpty();
    for (const object of [
      this.title.object,
      this.status.object,
      this.counter.object,
      this.cube,
      this.accent,
      this.sphere,
      this.baseline,
      this.curve,
    ]) {
      this.essential.expandByObject(object);
    }

    return {
      camera,
      essentialBounds: this.essential,
      state: {
        diagnosticFrame: frame,
        counter: count,
        renderedCounter: this.counter.renderedText,
        label: this.status.renderedText,
        title: this.title.renderedText,
        spherePosition: this.sphere.position.toArray(),
        cubeRotation: [
          this.cube.rotation.x,
          this.cube.rotation.y,
          this.cube.rotation.z,
        ],
        pathReveal: sphereProgress,
        zoom: cameraZoom,
        particlesVisible: this.particles.visible,
        particles: this.particles.visible
          ? Array.from(this.particles.instanceMatrix.array)
          : [],
      },
    };
  }
}

export const diagnosticRegistration = {
  id: "diagnostic",
  create: () => new DiagnosticScene(),
};
