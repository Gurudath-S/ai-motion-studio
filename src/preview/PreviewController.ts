export const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

interface PreviewOptions {
  readonly fps: number;
  readonly totalFrames: number;
  readonly currentFrame: () => number;
  readonly present: (frame: number, isCurrent: () => boolean) => Promise<void>;
  readonly onChange: () => void;
  readonly onError: (error: unknown) => void;
}

/** Wall time selects a frame to present. Frame evaluation never receives this clock. */
export class PreviewController {
  private request = 0;
  private generation = 0;
  private active = false;
  private speed: PlaybackSpeed = 1;
  private loop = false;

  constructor(private readonly options: PreviewOptions) {}

  get playing(): boolean {
    return this.active;
  }

  setSpeed(speed: PlaybackSpeed): void {
    if (!PLAYBACK_SPEEDS.includes(speed))
      throw new RangeError("Unsupported playback speed");
    const resume = this.active;
    if (resume) this.pause();
    this.speed = speed;
    if (resume) this.play();
  }

  setLoop(enabled: boolean): void {
    this.loop = enabled;
  }

  play(): void {
    if (this.active) return;
    const { fps, totalFrames, currentFrame, present, onChange, onError } =
      this.options;
    const from = currentFrame();
    if (!this.loop && from >= totalFrames - 1) return;
    const start = performance.now();
    const generation = ++this.generation;
    this.active = true;
    const isCurrent = () => this.active && this.generation === generation;
    const tick = async (now: number) => {
      if (!isCurrent()) return;
      const desired =
        from +
        Math.max(0, Math.floor(((now - start) * fps * this.speed) / 1000));
      const frame = this.loop
        ? desired % totalFrames
        : Math.min(desired, totalFrames - 1);
      try {
        if (frame !== currentFrame()) await present(frame, isCurrent);
      } catch (error) {
        if (isCurrent()) {
          this.pause();
          onError(error);
        }
        return;
      }
      if (!isCurrent()) return;
      if (!this.loop && frame === totalFrames - 1) this.pause();
      else this.request = requestAnimationFrame(tick);
    };
    this.request = requestAnimationFrame(tick);
    onChange();
  }

  pause(): void {
    if (!this.active) return;
    this.active = false;
    this.generation++;
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.options.onChange();
  }
}
