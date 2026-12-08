import type { FrameContext } from "./FrameContext";

export interface SceneDefinition {
  readonly id: string;
  readonly startFrame: number;
  readonly endFrame: number;
}

export const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export function animationProgress(
  frame: number,
  start: number,
  end: number,
): number {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    end <= start
  ) {
    throw new RangeError(
      "Animation intervals must contain at least one whole frame",
    );
  }
  return end === start + 1
    ? Number(frame >= start)
    : clamp01((frame - start) / (end - start - 1));
}

export class Timeline {
  readonly fps: number;
  readonly durationSeconds: number;
  readonly totalFrames: number;
  readonly scenes: readonly SceneDefinition[];

  constructor(
    fps: number,
    durationSeconds: number,
    scenes: readonly SceneDefinition[],
  ) {
    this.fps = fps;
    this.durationSeconds = durationSeconds;
    this.totalFrames = fps * durationSeconds;
    if (
      !Number.isSafeInteger(fps) ||
      fps <= 0 ||
      !Number.isSafeInteger(this.totalFrames) ||
      this.totalFrames <= 0
    ) {
      throw new RangeError(
        "Timeline duration and FPS must describe a positive whole frame count",
      );
    }
    const ids = new Set<string>();
    let nextFrame = 0;
    this.scenes = Object.freeze(
      scenes.map((scene) => {
        const { id, startFrame, endFrame } = scene;
        if (!id.trim() || ids.has(id))
          throw new Error(`Empty or duplicate scene ID: ${id}`);
        if (
          !Number.isSafeInteger(startFrame) ||
          !Number.isSafeInteger(endFrame) ||
          startFrame < 0 ||
          endFrame <= startFrame
        ) {
          throw new RangeError(`Invalid boundaries for scene ${id}`);
        }
        if (startFrame < nextFrame)
          throw new RangeError(`Overlapping interval at scene ${id}`);
        if (startFrame > nextFrame)
          throw new RangeError(`Missing frames before scene ${id}`);
        ids.add(id);
        nextFrame = endFrame;
        return Object.freeze({ ...scene });
      }),
    );
    if (nextFrame !== this.totalFrames) {
      throw new RangeError(
        `Timeline ends at frame ${nextFrame}; expected ${this.totalFrames}`,
      );
    }
  }

  validateFrame(frame: number): void {
    if (
      !Number.isSafeInteger(frame) ||
      frame < 0 ||
      frame >= this.totalFrames
    ) {
      throw new RangeError(
        `Frame ${frame} is outside 0–${this.totalFrames - 1}`,
      );
    }
  }

  frameToTime(frame: number): number {
    this.validateFrame(frame);
    return frame / this.fps;
  }

  timeToFrame(seconds: number): number {
    if (
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      seconds >= this.durationSeconds
    ) {
      throw new RangeError(`Time ${seconds} is outside the timeline`);
    }
    const frame = seconds * this.fps;
    const nearest = Math.round(frame);
    // Snap exact frame timestamps that drifted by a floating-point ULP.
    return nearest < this.totalFrames && seconds === nearest / this.fps
      ? nearest
      : Math.min(this.totalFrames - 1, Math.floor(frame));
  }

  sceneAt(frame: number): SceneDefinition {
    this.validateFrame(frame);
    const scene = this.scenes.find(
      ({ startFrame, endFrame }) => frame >= startFrame && frame < endFrame,
    );
    if (!scene) throw new Error("Timeline coverage invariant violated");
    return scene;
  }

  context(frame: number, scene = this.sceneAt(frame)): FrameContext {
    const localFrame = frame - scene.startFrame;
    return {
      frameIndex: frame,
      timeSeconds: this.frameToTime(frame),
      fps: this.fps,
      sceneStartFrame: scene.startFrame,
      sceneEndFrame: scene.endFrame,
      localFrame,
      localTimeSeconds: localFrame / this.fps,
      sceneProgress: animationProgress(frame, scene.startFrame, scene.endFrame),
      elapsedProgress: clamp01(
        localFrame / (scene.endFrame - scene.startFrame),
      ),
    };
  }
}
