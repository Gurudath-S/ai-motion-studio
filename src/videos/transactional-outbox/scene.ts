import {
  Box3,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import type { MotionGraphicsEngine } from "../../engine/MotionGraphicsEngine";
import type { SceneState, MotionScene } from "../../scenes/Scene";
import {
  HEIGHT,
  loadOutboxFont,
  OutboxArt,
  paintBackground,
  WIDTH,
} from "./art";
import { outboxBeats } from "./beats";
import { outboxCues } from "./story";

function canvasContext(alpha: boolean) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha });
  if (!ctx) throw new Error("Could not create the outbox illustration layer");
  return ctx;
}

function createOutboxScene(id: keyof typeof outboxBeats): MotionScene {
  const foreground = canvasContext(true);
  const background = canvasContext(false);
  const art = new OutboxArt(foreground);
  const cue = outboxCues.find((item) => item.id === id)!;
  // Presentation bounds exclude the full-bleed grid and panel edges.
  const essentialBounds = new Box3(
    new Vector3(-2.7, -3.9, 0),
    new Vector3(2.57, 5.8, 0),
  );
  const canvases = [background.canvas, foreground.canvas];
  const textures: CanvasTexture[] = [];
  let scale = 1;
  let lastFrame: number | undefined;
  let sceneState: SceneState;

  return {
    async initialize(context) {
      await loadOutboxFont();
      const geometry = context.resources.use(new PlaneGeometry(9, 16));
      for (const canvas of canvases) {
        const transparent = canvas === foreground.canvas;
        const map = context.resources.use(new CanvasTexture(canvas));
        map.colorSpace = SRGBColorSpace;
        map.generateMipmaps = false;
        textures.push(map);
        const material = context.resources.use(
          new MeshBasicMaterial({
            map,
            transparent,
            depthWrite: !transparent,
            toneMapped: false,
          }),
        );
        const layer = new Mesh(geometry, material);
        layer.position.z = transparent ? 0.01 : 0;
        context.overlay.add(layer);
      }
    },
    onResize(viewport) {
      for (const [index, canvas] of canvases.entries()) {
        // WebGL allocates texture storage against the canvas's previous dimensions.
        textures[index]!.dispose();
        canvas.width = Math.round((viewport.height * WIDTH) / HEIGHT);
        canvas.height = viewport.height;
        textures[index]!.needsUpdate = true;
      }
      scale = viewport.height / HEIGHT;
      background.setTransform(scale, 0, 0, scale, 0, 0);
      paintBackground(background);
      lastFrame = undefined;
    },
    evaluate(frame) {
      if (lastFrame !== frame.frameIndex) {
        foreground.setTransform(scale, 0, 0, scale, 0, 0);
        foreground.clearRect(0, 0, WIDTH, HEIGHT);
        sceneState = outboxBeats[id](art, frame.localTimeSeconds);
        textures[1]!.needsUpdate = true;
        lastFrame = frame.frameIndex;
      }
      return { essentialBounds, state: { title: cue.label, ...sceneState } };
    },
  };
}

export function registerOutboxScenes(engine: MotionGraphicsEngine) {
  for (const { id } of outboxCues)
    engine.registerScene({ id, create: () => createOutboxScene(id) });
}
